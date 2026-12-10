import type { Timestamp } from 'firebase/firestore';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CustomerOrder,
  GroupOrder,
  Product,
  Society,
  TransactionRecord,
  UserProfile,
} from '../types/models';

export type PdfPeriodMode = 'day' | 'month' | 'year' | 'all';

export interface PdfPeriodFilter {
  mode: PdfPeriodMode;
  date: string; // YYYY-MM-DD (used when mode === 'day')
  month: number; // 1..12 (used when mode === 'month')
  year: number; // e.g. 2026 (used when mode === 'month' | 'year')
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function getDefaultPdfFilter(): PdfPeriodFilter {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = String(now.getDate()).padStart(2, '0');
  return {
    mode: 'month',
    date: `${y}-${String(m).padStart(2, '0')}-${d}`,
    month: m,
    year: y,
  };
}

function toDateObj(ts: Timestamp | null | undefined): Date | null {
  if (!ts) return null;
  try {
    if (typeof ts.toDate === 'function') {
      return ts.toDate();
    }
  } catch {
    return null;
  }
  return null;
}

export function matchesPdfPeriod(
  ts: Timestamp | null | undefined,
  filter: PdfPeriodFilter
): boolean {
  if (filter.mode === 'all') return true;
  const dt = toDateObj(ts);
  if (!dt) return false;

  const y = dt.getFullYear();
  const m = dt.getMonth() + 1;
  const d = dt.getDate();

  if (filter.mode === 'year') {
    return y === filter.year;
  }
  if (filter.mode === 'month') {
    return y === filter.year && m === filter.month;
  }
  // mode === 'day'
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return iso === filter.date;
}

export function getPeriodLabel(filter: PdfPeriodFilter): string {
  if (filter.mode === 'all') return 'All Time';
  if (filter.mode === 'year') return `Yearly: ${filter.year}`;
  if (filter.mode === 'month') {
    const mName = MONTH_NAMES[Math.max(0, Math.min(11, filter.month - 1))];
    return `Monthly: ${mName} ${filter.year}`;
  }
  return `Day-wise: ${filter.date}`;
}

export function getPeriodFilenameSlug(filter: PdfPeriodFilter): string {
  if (filter.mode === 'all') return 'all-time';
  if (filter.mode === 'year') return `yearly-${filter.year}`;
  if (filter.mode === 'month') {
    return `monthly-${filter.year}-${String(filter.month).padStart(2, '0')}`;
  }
  return `daily-${filter.date}`;
}

function fmtDate(ts: Timestamp | null | undefined): string {
  const dt = toDateObj(ts);
  if (!dt) return '-';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtRs(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-IN')}`;
}

function createBrandedPdf(
  reportTitle: string,
  periodLabel: string,
  summaryItems: { label: string; value: string }[],
  head: string[],
  body: (string | number)[][],
  filename: string
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top Brand Header Band
  doc.setFillColor(6, 78, 59); // emerald-900
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Happiiz Bulk', 32, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208); // emerald-200
  doc.text('Buy Together. Save Together.  |  Admin Operations Report', 32, 48);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(reportTitle, pageWidth - 32, 28, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(209, 250, 229);
  doc.text(`Period: ${periodLabel}   |   Generated: ${generatedStr}`, pageWidth - 32, 46, {
    align: 'right',
  });

  // Summary Strip
  let startY = 86;
  if (summaryItems.length > 0) {
    const gap = 10;
    const totalW = pageWidth - 64;
    const cardW = (totalW - gap * (summaryItems.length - 1)) / summaryItems.length;

    summaryItems.forEach((item, idx) => {
      const x = 32 + idx * (cardW + gap);
      doc.setFillColor(244, 244, 245); // zinc-100
      doc.setDrawColor(228, 228, 231); // zinc-200
      doc.roundedRect(x, startY, cardW, 42, 6, 6, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(113, 113, 122);
      doc.text(item.label, x + 10, startY + 15);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(24, 24, 27);
      doc.text(item.value, x + 10, startY + 32);
    });
    startY += 56;
  }

  // Table
  autoTable(doc, {
    startY,
    head: [head],
    body:
      body.length > 0
        ? body
        : [[`No records found for selected period (${periodLabel}).`]],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [4, 120, 87], // emerald-700
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250],
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(113, 113, 122);
      doc.text(
        `Happiiz Bulk Admin Portal  |  ${reportTitle} (${periodLabel})`,
        32,
        pageHeight - 16
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 32,
        pageHeight - 16,
        { align: 'right' }
      );
    },
  });

  doc.save(filename);
}

export function exportSocietiesPdf(
  societies: Society[],
  orders: CustomerOrder[],
  filter: PdfPeriodFilter
): number {
  const matched = societies.filter((s) => matchesPdfPeriod(s.createdAt, filter));
  const activeCount = matched.filter((s) => s.active).length;
  const hiddenCount = matched.length - activeCount;
  const totalFlats = matched.reduce((sum, s) => sum + (s.totalUnits || 0), 0);

  const periodOrders = orders.filter(
    (o) => o.orderStatus !== 'CANCELLED' && matchesPdfPeriod(o.createdAt, filter)
  );

  const rows = matched.map((soc, idx) => {
    const socOrders = periodOrders.filter((o) => o.societyId === soc.societyId);
    const rev = socOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const address = [soc.area, soc.city, soc.district, soc.state]
      .filter(Boolean)
      .join(', ');
    return [
      idx + 1,
      soc.societyCode || '-',
      soc.name,
      `${address} (${soc.pincode})`,
      `${soc.totalTowers || '-'} / ${soc.totalUnits.toLocaleString('en-IN')}`,
      socOrders.length,
      fmtRs(rev),
      soc.active ? 'Active' : 'Hidden',
      fmtDate(soc.createdAt),
    ];
  });

  createBrandedPdf(
    'Societies & Sites Report',
    getPeriodLabel(filter),
    [
      { label: 'Total Societies', value: String(matched.length) },
      { label: 'Active Societies', value: String(activeCount) },
      { label: 'Hidden Societies', value: String(hiddenCount) },
      { label: 'Total Enrolled Flats', value: totalFlats.toLocaleString('en-IN') },
    ],
    [
      '#',
      'Code',
      'Society Name',
      'Location & Pincode',
      'Towers / Flats',
      'Orders',
      'Revenue',
      'Status',
      'Added On',
    ],
    rows,
    `happiiz-societies-${getPeriodFilenameSlug(filter)}.pdf`
  );

  return matched.length;
}

export function exportCustomersPdf(
  customers: UserProfile[],
  orders: CustomerOrder[],
  filter: PdfPeriodFilter
): number {
  const matched = customers.filter((c) => matchesPdfPeriod(c.createdAt, filter));
  const activeCount = matched.filter(
    (c) => (c.accountStatus || 'ACTIVE') === 'ACTIVE'
  ).length;
  const blockedCount = matched.filter((c) => c.accountStatus === 'BLOCKED').length;
  const hiddenCount = matched.filter((c) => c.accountStatus === 'HIDDEN').length;

  const rows = matched.map((c, idx) => {
    const userOrders = orders.filter(
      (o) => o.userId === c.uid && o.orderStatus !== 'CANCELLED'
    );
    const spend = userOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    return [
      idx + 1,
      c.displayName || 'Resident',
      c.email || '-',
      c.phone || '-',
      c.societyName || 'Unassigned',
      c.flatNumber || '-',
      userOrders.length,
      fmtRs(spend),
      c.accountStatus || 'ACTIVE',
      fmtDate(c.createdAt),
    ];
  });

  createBrandedPdf(
    'Customers Directory Report',
    getPeriodLabel(filter),
    [
      { label: 'Total Customers', value: String(matched.length) },
      { label: 'Active', value: String(activeCount) },
      { label: 'Hidden', value: String(hiddenCount) },
      { label: 'Blocked', value: String(blockedCount) },
    ],
    [
      '#',
      'Customer Name',
      'Email ID',
      'Phone',
      'Society',
      'Flat',
      'Orders',
      'Total Spend',
      'Status',
      'Joined On',
    ],
    rows,
    `happiiz-customers-${getPeriodFilenameSlug(filter)}.pdf`
  );

  return matched.length;
}

export function exportProductsPdf(
  products: Product[],
  filter: PdfPeriodFilter
): number {
  const matched = products.filter((p) => matchesPdfPeriod(p.createdAt, filter));
  const activeCount = matched.filter((p) => p.active).length;
  const hiddenCount = matched.length - activeCount;
  const totalStock = matched.reduce((sum, p) => sum + (p.availableStock || 0), 0);

  const rows = matched.map((p, idx) => {
    const savePct =
      p.mrp > 0 ? Math.round(((p.mrp - p.bulkPrice) / p.mrp) * 100) : 0;
    return [
      idx + 1,
      p.name,
      p.category,
      p.unit,
      p.barcode || '-',
      p.dietaryType === 'NON_VEG' ? 'Non-Veg' : 'Veg',
      fmtRs(p.mrp),
      `${fmtRs(p.bulkPrice)} (${savePct}% off)`,
      p.availableStock.toLocaleString('en-IN'),
      p.minGroupTarget,
      p.active ? 'Active' : 'Hidden',
      fmtDate(p.createdAt),
    ];
  });

  createBrandedPdf(
    'Products & Bulk Pricing Report',
    getPeriodLabel(filter),
    [
      { label: 'Total Products', value: String(matched.length) },
      { label: 'Active SKUs', value: String(activeCount) },
      { label: 'Hidden SKUs', value: String(hiddenCount) },
      { label: 'Total Bulk Stock', value: totalStock.toLocaleString('en-IN') },
    ],
    [
      '#',
      'Product Name',
      'Category',
      'Pack Size',
      'Barcode',
      'Type',
      'MRP',
      'Bulk Price',
      'Stock',
      'Target',
      'Status',
      'Added On',
    ],
    rows,
    `happiiz-products-${getPeriodFilenameSlug(filter)}.pdf`
  );

  return matched.length;
}

export function exportPaymentsPdf(
  orders: CustomerOrder[],
  transactions: TransactionRecord[],
  filter: PdfPeriodFilter
): number {
  const matched = orders.filter((o) => matchesPdfPeriod(o.createdAt, filter));
  const txnByOrder = new Map<string, TransactionRecord>();
  for (const t of transactions) txnByOrder.set(t.orderId, t);

  const collected = matched
    .filter((o) => o.paymentStatus === 'COLLECTED')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const pending = matched
    .filter((o) => o.paymentStatus === 'PENDING' && o.orderStatus !== 'CANCELLED')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const totalSavings = matched
    .filter((o) => o.orderStatus !== 'CANCELLED')
    .reduce((sum, o) => sum + o.savingsAmount, 0);

  const rows = matched.map((o, idx) => {
    const txn = txnByOrder.get(o.orderId);
    return [
      idx + 1,
      o.orderId,
      fmtDate(o.createdAt),
      o.societyName,
      `${o.customerName} (${o.flatNumber})`,
      `${o.quantity} x ${o.productName} (${o.unit})`,
      o.couponCode ? `${o.couponCode} (-${fmtRs(o.discountAmount || 0)})` : '-',
      fmtRs(o.totalAmount),
      o.paymentStatus,
      o.orderStatus,
      txn?.collectedBy || '-',
    ];
  });

  createBrandedPdf(
    'Payments & COD Earnings Report',
    getPeriodLabel(filter),
    [
      { label: 'Total Orders', value: String(matched.length) },
      { label: 'Collected COD', value: fmtRs(collected) },
      { label: 'Pending COD', value: fmtRs(pending) },
      { label: 'Customer Savings', value: fmtRs(totalSavings) },
    ],
    [
      '#',
      'Order ID',
      'Date',
      'Society',
      'Customer & Flat',
      'Product & Qty',
      'Coupon',
      'Amount',
      'Payment',
      'Order Status',
      'Collected By',
    ],
    rows,
    `happiiz-payments-${getPeriodFilenameSlug(filter)}.pdf`
  );

  return matched.length;
}

/**
 * Generates a print-ready Society-wise & Product-wise Delivery Dispatch Sheet PDF
 * containing both a Packing Summary (Society x Product totals) and a Flat-by-Flat
 * Doorstep Delivery Checklist with COD collection amounts.
 */
export function exportDeliveryDispatchPdf(
  orders: CustomerOrder[],
  scopeLabel = 'All Societies & Products'
): number {
  const activeOrders = orders
    .filter((o) => o.orderStatus !== 'CANCELLED')
    .sort((a, b) => {
      const socCmp = a.societyName.localeCompare(b.societyName);
      if (socCmp !== 0) return socCmp;
      const prodCmp = a.productName.localeCompare(b.productName);
      if (prodCmp !== 0) return prodCmp;
      return a.flatNumber.localeCompare(b.flatNumber);
    });

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const totalUnits = activeOrders.reduce((s, o) => s + o.quantity, 0);
  const pendingCod = activeOrders
    .filter((o) => o.paymentStatus === 'PENDING')
    .reduce((s, o) => s + o.totalAmount, 0);
  const collectedCod = activeOrders
    .filter((o) => o.paymentStatus === 'COLLECTED')
    .reduce((s, o) => s + o.totalAmount, 0);
  const totalEarnings = pendingCod + collectedCod;

  // Header Band
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Happiiz Bulk', 32, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text('Society-Wise & Product-Wise Delivery Dispatch Sheet', 32, 48);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('DELIVERY & DISPATCH SHEET', pageWidth - 32, 28, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(209, 250, 229);
  doc.text(`${scopeLabel}   |   Generated: ${generatedStr}`, pageWidth - 32, 46, {
    align: 'right',
  });

  // KPI Strip
  const summaryItems = [
    { label: 'Active Delivery Orders', value: String(activeOrders.length) },
    { label: 'Total Packs / Qty', value: totalUnits.toLocaleString('en-IN') },
    { label: 'Pending COD to Collect', value: fmtRs(pendingCod) },
    { label: 'Total Order Value', value: fmtRs(totalEarnings) },
  ];

  let startY = 84;
  const gap = 10;
  const totalW = pageWidth - 64;
  const cardW = (totalW - gap * (summaryItems.length - 1)) / summaryItems.length;

  summaryItems.forEach((item, idx) => {
    const x = 32 + idx * (cardW + gap);
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(228, 228, 231);
    doc.roundedRect(x, startY, cardW, 40, 6, 6, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(113, 113, 122);
    doc.text(item.label, x + 10, startY + 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(24, 24, 27);
    doc.text(item.value, x + 10, startY + 30);
  });

  startY += 56;

  // Section 1: Society x Product Packing Summary
  const packingMap = new Map<
    string,
    {
      societyName: string;
      productName: string;
      unit: string;
      ordersCount: number;
      totalQty: number;
      pendingCod: number;
      collectedCod: number;
    }
  >();

  for (const o of activeOrders) {
    const key = `${o.societyId}::${o.productId}`;
    const existing = packingMap.get(key);
    if (existing) {
      existing.ordersCount += 1;
      existing.totalQty += o.quantity;
      if (o.paymentStatus === 'COLLECTED') existing.collectedCod += o.totalAmount;
      else existing.pendingCod += o.totalAmount;
    } else {
      packingMap.set(key, {
        societyName: o.societyName,
        productName: o.productName,
        unit: o.unit,
        ordersCount: 1,
        totalQty: o.quantity,
        pendingCod: o.paymentStatus === 'COLLECTED' ? 0 : o.totalAmount,
        collectedCod: o.paymentStatus === 'COLLECTED' ? o.totalAmount : 0,
      });
    }
  }

  const packingRows = Array.from(packingMap.values()).map((row, idx) => [
    idx + 1,
    row.societyName,
    row.productName,
    row.unit,
    row.ordersCount,
    row.totalQty,
    fmtRs(row.pendingCod),
    fmtRs(row.collectedCod),
    fmtRs(row.pendingCod + row.collectedCod),
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text('1. Packing Summary (Society-Wise & Product-Wise Totals)', 32, startY);

  autoTable(doc, {
    startY: startY + 8,
    head: [
      [
        '#',
        'Society',
        'Product',
        'Pack Size',
        'Orders',
        'Total Qty',
        'Pending COD',
        'Collected',
        'Total Earnings',
      ],
    ],
    body:
      packingRows.length > 0
        ? packingRows
        : [['-', 'No active orders available for dispatch.', '', '', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 5.5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
  });

  const afterSummaryY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || startY + 60) + 20;

  // Section 2: Flat-by-Flat Doorstep Delivery Checklist
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text('2. Flat-by-Flat Delivery & COD Collection List', 32, afterSummaryY);

  const flatRows = activeOrders.map((o, idx) => [
    idx + 1,
    o.societyName,
    o.flatNumber,
    `${o.customerName}\n${o.customerPhone}`,
    `${o.productName} (${o.unit})`,
    o.quantity,
    fmtRs(o.totalAmount),
    o.paymentStatus === 'COLLECTED' ? 'PAID' : 'COLLECT COD',
    o.orderStatus,
    '[   ]',
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [
      [
        '#',
        'Society',
        'Tower / Flat',
        'Customer & Mobile',
        'Product & Pack',
        'Qty',
        'Amount',
        'Payment',
        'Status',
        'Delivered',
      ],
    ],
    body:
      flatRows.length > 0
        ? flatRows
        : [['-', 'No active orders to deliver.', '', '', '', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 5.5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(113, 113, 122);
      doc.text(
        `Happiiz Bulk Admin Portal  |  Delivery Dispatch Sheet (${scopeLabel})`,
        32,
        pageHeight - 16
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 32,
        pageHeight - 16,
        { align: 'right' }
      );
    },
  });

  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  doc.save(`happiiz-delivery-dispatch-${slug || 'all'}.pdf`);
  return activeOrders.length;
}

/**
 * Generates a Product-Wise Orders & Earnings PDF report for Admin.
 */
export function exportProductEarningsPdf(
  orders: CustomerOrder[],
  scopeLabel = 'All Societies'
): number {
  const activeOrders = orders.filter((o) => o.orderStatus !== 'CANCELLED');
  const byProduct = new Map<
    string,
    {
      productName: string;
      unit: string;
      societies: Set<string>;
      ordersCount: number;
      totalQty: number;
      collected: number;
      pending: number;
      savings: number;
    }
  >();

  for (const o of activeOrders) {
    const cur = byProduct.get(o.productId);
    if (cur) {
      cur.societies.add(o.societyName);
      cur.ordersCount += 1;
      cur.totalQty += o.quantity;
      cur.savings += o.savingsAmount;
      if (o.paymentStatus === 'COLLECTED') cur.collected += o.totalAmount;
      else cur.pending += o.totalAmount;
    } else {
      byProduct.set(o.productId, {
        productName: o.productName,
        unit: o.unit,
        societies: new Set([o.societyName]),
        ordersCount: 1,
        totalQty: o.quantity,
        collected: o.paymentStatus === 'COLLECTED' ? o.totalAmount : 0,
        pending: o.paymentStatus === 'COLLECTED' ? 0 : o.totalAmount,
        savings: o.savingsAmount,
      });
    }
  }

  const list = Array.from(byProduct.values()).sort(
    (a, b) => b.collected + b.pending - (a.collected + a.pending)
  );
  const totalCollected = list.reduce((s, r) => s + r.collected, 0);
  const totalPending = list.reduce((s, r) => s + r.pending, 0);
  const totalUnits = list.reduce((s, r) => s + r.totalQty, 0);

  const rows = list.map((r, idx) => [
    idx + 1,
    r.productName,
    r.unit,
    r.societies.size,
    r.ordersCount,
    r.totalQty,
    fmtRs(r.collected),
    fmtRs(r.pending),
    fmtRs(r.collected + r.pending),
    fmtRs(r.savings),
  ]);

  createBrandedPdf(
    'Product-Wise Orders & Earnings Report',
    scopeLabel,
    [
      { label: 'Products Ordered', value: String(list.length) },
      { label: 'Total Packs Sold', value: totalUnits.toLocaleString('en-IN') },
      { label: 'Collected Earnings', value: fmtRs(totalCollected) },
      { label: 'Pending COD', value: fmtRs(totalPending) },
    ],
    [
      '#',
      'Product Name',
      'Pack Size',
      'Societies',
      'Orders',
      'Total Qty',
      'Collected (Rs.)',
      'Pending COD (Rs.)',
      'Total Earnings',
      'Customer Savings',
    ],
    rows,
    `happiiz-product-earnings-${new Date().toISOString().slice(0, 10)}.pdf`
  );

  return list.length;
}

export interface ResolvedDeliveryInfo {
  deliveryDate: Date;
  deliveryDateIso: string;
  deliveryDateLabel: string;
  orderDateLabel: string;
  scheduleLabel: string;
  timeSlotLabel: string;
}

const WEEKDAY_PATTERNS: { dayIndex: number; regex: RegExp }[] = [
  { dayIndex: 0, regex: /\b(sunday|sun)\b/i },
  { dayIndex: 1, regex: /\b(monday|mon)\b/i },
  { dayIndex: 2, regex: /\b(tuesday|tues|tue)\b/i },
  { dayIndex: 3, regex: /\b(wednesday|wed)\b/i },
  { dayIndex: 4, regex: /\b(thursday|thur|thurs|thu)\b/i },
  { dayIndex: 5, regex: /\b(friday|fri)\b/i },
  { dayIndex: 6, regex: /\b(saturday|sat)\b/i },
];

function extractTimeSlot(scheduleText: string): string {
  const match = scheduleText.match(
    /\d{1,2}(?::\d{2})?\s*(?:AM|PM)(?:\s*[–\-to]+\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM))?/i
  );
  return match ? match[0].trim() : '';
}

function toLocalIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveOrderDeliverySchedule(
  order: CustomerOrder,
  societyMap: Map<string, Society>,
  campaignMap: Map<string, GroupOrder>
): ResolvedDeliveryInfo {
  const society = societyMap.get(order.societyId);
  const campaign = campaignMap.get(order.groupOrderId);
  const scheduleLabel =
    society?.deliverySchedule?.trim() ||
    campaign?.deliveryDateLabel?.trim() ||
    'Scheduled Society Delivery';

  const orderDate = toDateObj(order.createdAt) || new Date();
  const base = new Date(
    orderDate.getFullYear(),
    orderDate.getMonth(),
    orderDate.getDate()
  );

  // Check if schedule text specifies explicit calendar date (YYYY-MM-DD or DD Mon YYYY)
  let resolved: Date | null = null;
  const isoMatch = scheduleLabel.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const parsed = new Date(`${isoMatch[1]}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      resolved = parsed;
    }
  }

  if (!resolved) {
    const weekdays = WEEKDAY_PATTERNS.filter((w) =>
      w.regex.test(scheduleLabel)
    ).map((w) => w.dayIndex);

    if (weekdays.length > 0) {
      for (let offset = 1; offset <= 7; offset += 1) {
        const candidate = new Date(base);
        candidate.setDate(base.getDate() + offset);
        if (weekdays.includes(candidate.getDay())) {
          resolved = candidate;
          break;
        }
      }
    } else if (/\b(daily|every\s*day|tomorrow)\b/i.test(scheduleLabel)) {
      const candidate = new Date(base);
      candidate.setDate(base.getDate() + 1);
      resolved = candidate;
    }
  }

  if (!resolved) {
    const fallback = new Date(base);
    fallback.setDate(base.getDate() + 2);
    resolved = fallback;
  }

  const deliveryDateLabel = resolved.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const orderDateLabel = orderDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    deliveryDate: resolved,
    deliveryDateIso: toLocalIsoDate(resolved),
    deliveryDateLabel,
    orderDateLabel,
    scheduleLabel,
    timeSlotLabel: extractTimeSlot(scheduleLabel),
  };
}

/**
 * Generates a Society-Wise Pending Orders Delivery Plan PDF (with Delivery Dates).
 */
export function exportPendingOrdersSocietyWisePdf(
  orders: CustomerOrder[],
  societies: Society[],
  campaigns: GroupOrder[],
  scopeLabel = 'All Societies'
): number {
  const societyMap = new Map(societies.map((s) => [s.societyId, s]));
  const campaignMap = new Map(campaigns.map((c) => [c.groupOrderId, c]));

  const pendingOrders = orders
    .filter(
      (o) => o.orderStatus !== 'DELIVERED' && o.orderStatus !== 'CANCELLED'
    )
    .map((o) => ({
      order: o,
      delivery: resolveOrderDeliverySchedule(o, societyMap, campaignMap),
    }))
    .sort((a, b) => {
      const socCmp = a.order.societyName.localeCompare(b.order.societyName);
      if (socCmp !== 0) return socCmp;
      const dtCmp = a.delivery.deliveryDateIso.localeCompare(
        b.delivery.deliveryDateIso
      );
      if (dtCmp !== 0) return dtCmp;
      return a.order.flatNumber.localeCompare(b.order.flatNumber);
    });

  const totalPacks = pendingOrders.reduce((s, r) => s + r.order.quantity, 0);
  const totalCod = pendingOrders.reduce((s, r) => s + r.order.totalAmount, 0);
  const uniqueSocieties = new Set(pendingOrders.map((r) => r.order.societyId))
    .size;

  // Group packing summary by Society + Delivery Date + Product
  const packingMap = new Map<
    string,
    {
      societyName: string;
      deliveryDateLabel: string;
      deliveryDateIso: string;
      timeSlotLabel: string;
      productName: string;
      unit: string;
      ordersCount: number;
      totalQty: number;
      codAmount: number;
    }
  >();

  for (const item of pendingOrders) {
    const key = `${item.order.societyId}__${item.delivery.deliveryDateIso}__${item.order.productId}`;
    const existing = packingMap.get(key);
    if (existing) {
      existing.ordersCount += 1;
      existing.totalQty += item.order.quantity;
      existing.codAmount += item.order.totalAmount;
    } else {
      packingMap.set(key, {
        societyName: item.order.societyName,
        deliveryDateLabel: item.delivery.deliveryDateLabel,
        deliveryDateIso: item.delivery.deliveryDateIso,
        timeSlotLabel: item.delivery.timeSlotLabel || item.delivery.scheduleLabel,
        productName: item.order.productName,
        unit: item.order.unit,
        ordersCount: 1,
        totalQty: item.order.quantity,
        codAmount: item.order.totalAmount,
      });
    }
  }

  const packingRows = Array.from(packingMap.values())
    .sort(
      (a, b) =>
        a.societyName.localeCompare(b.societyName) ||
        a.deliveryDateIso.localeCompare(b.deliveryDateIso) ||
        a.productName.localeCompare(b.productName)
    )
    .map((p, idx) => [
      idx + 1,
      p.societyName,
      `${p.deliveryDateLabel}${p.timeSlotLabel ? `\n${p.timeSlotLabel}` : ''}`,
      `${p.productName} (${p.unit})`,
      p.ordersCount,
      p.totalQty,
      fmtRs(p.codAmount),
    ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedOn = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Branded Header
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Happiiz Bulk — Pending Orders (Society-Wise)', 32, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Scope: ${scopeLabel}  |  Generated: ${generatedOn}`,
    32,
    50
  );

  // KPI Strip
  const summaryItems = [
    { label: 'Pending Orders', value: String(pendingOrders.length) },
    { label: 'Societies to Deliver', value: String(uniqueSocieties) },
    { label: 'Total Packs to Load', value: totalPacks.toLocaleString('en-IN') },
    { label: 'Pending COD Value', value: fmtRs(totalCod) },
  ];
  const boxTop = 82;
  const boxHeight = 46;
  const gap = 10;
  const usableWidth = pageWidth - 64;
  const boxWidth = (usableWidth - gap * (summaryItems.length - 1)) / summaryItems.length;

  summaryItems.forEach((item, idx) => {
    const x = 32 + idx * (boxWidth + gap);
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(228, 228, 231);
    doc.roundedRect(x, boxTop, boxWidth, boxHeight, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(113, 113, 122);
    doc.text(item.label, x + 10, boxTop + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(9, 9, 11);
    doc.text(item.value, x + 10, boxTop + 34);
  });

  // Section 1: Society & Delivery Date Packing Summary
  const startY = boxTop + boxHeight + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text(
    '1. Society-Wise Packing & Scheduled Delivery Dates',
    32,
    startY
  );

  autoTable(doc, {
    startY: startY + 8,
    head: [
      [
        '#',
        'Society Name',
        'Deliver On Date & Slot',
        'Product & Pack',
        'Orders',
        'Total Qty',
        'COD Payable',
      ],
    ],
    body:
      packingRows.length > 0
        ? packingRows
        : [['-', 'No pending orders right now.', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 5.5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
  });

  const afterSummaryY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || startY + 60) + 20;

  // Section 2: Flat-by-Flat Customer Delivery Checklist
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text(
    '2. Flat-by-Flat Pending Delivery Checklist (Society-Wise)',
    32,
    afterSummaryY
  );

  const flatRows = pendingOrders.map(({ order, delivery }, idx) => [
    idx + 1,
    order.societyName,
    delivery.deliveryDateLabel,
    delivery.orderDateLabel,
    order.flatNumber,
    `${order.customerName}\n${order.customerPhone}`,
    `${order.productName} (${order.unit})`,
    order.quantity,
    order.couponCode ? `${order.couponCode} (-${fmtRs(order.discountAmount || 0)})` : '-',
    fmtRs(order.totalAmount),
    '[   ]',
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [
      [
        '#',
        'Society',
        'Deliver On',
        'Booked On',
        'Tower / Flat',
        'Customer & Mobile',
        'Product & Pack',
        'Qty',
        'Coupon',
        'COD Payable',
        'Done',
      ],
    ],
    body:
      flatRows.length > 0
        ? flatRows
        : [['-', 'No pending orders to deliver.', '', '', '', '', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(113, 113, 122);
      doc.text(
        `Happiiz Bulk Admin  |  Pending Orders Society-Wise (${scopeLabel})`,
        32,
        pageHeight - 16
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 32,
        pageHeight - 16,
        { align: 'right' }
      );
    },
  });

  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  doc.save(
    `happiiz-pending-orders-society-wise-${slug || 'all'}-${new Date().toISOString().slice(0, 10)}.pdf`
  );
  return pendingOrders.length;
}

/**
 * Generates a Product-Wise Pending Orders Delivery Plan PDF (with Society & Delivery Dates).
 */
export function exportPendingOrdersProductWisePdf(
  orders: CustomerOrder[],
  societies: Society[],
  campaigns: GroupOrder[],
  scopeLabel = 'All Products'
): number {
  const societyMap = new Map(societies.map((s) => [s.societyId, s]));
  const campaignMap = new Map(campaigns.map((c) => [c.groupOrderId, c]));

  const pendingOrders = orders
    .filter(
      (o) => o.orderStatus !== 'DELIVERED' && o.orderStatus !== 'CANCELLED'
    )
    .map((o) => ({
      order: o,
      delivery: resolveOrderDeliverySchedule(o, societyMap, campaignMap),
    }))
    .sort((a, b) => {
      const prodCmp = a.order.productName.localeCompare(b.order.productName);
      if (prodCmp !== 0) return prodCmp;
      const dtCmp = a.delivery.deliveryDateIso.localeCompare(
        b.delivery.deliveryDateIso
      );
      if (dtCmp !== 0) return dtCmp;
      return a.order.societyName.localeCompare(b.order.societyName);
    });

  const totalPacks = pendingOrders.reduce((s, r) => s + r.order.quantity, 0);
  const totalCod = pendingOrders.reduce((s, r) => s + r.order.totalAmount, 0);
  const uniqueProducts = new Set(pendingOrders.map((r) => r.order.productId))
    .size;

  // Group procurement summary by Product + Society + Delivery Date
  const prodSummaryMap = new Map<
    string,
    {
      productName: string;
      unit: string;
      societyName: string;
      deliveryDateLabel: string;
      deliveryDateIso: string;
      timeSlotLabel: string;
      ordersCount: number;
      totalQty: number;
      codAmount: number;
    }
  >();

  for (const item of pendingOrders) {
    const key = `${item.order.productId}__${item.order.societyId}__${item.delivery.deliveryDateIso}`;
    const existing = prodSummaryMap.get(key);
    if (existing) {
      existing.ordersCount += 1;
      existing.totalQty += item.order.quantity;
      existing.codAmount += item.order.totalAmount;
    } else {
      prodSummaryMap.set(key, {
        productName: item.order.productName,
        unit: item.order.unit,
        societyName: item.order.societyName,
        deliveryDateLabel: item.delivery.deliveryDateLabel,
        deliveryDateIso: item.delivery.deliveryDateIso,
        timeSlotLabel: item.delivery.timeSlotLabel || item.delivery.scheduleLabel,
        ordersCount: 1,
        totalQty: item.order.quantity,
        codAmount: item.order.totalAmount,
      });
    }
  }

  const summaryRows = Array.from(prodSummaryMap.values())
    .sort(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        a.deliveryDateIso.localeCompare(b.deliveryDateIso) ||
        a.societyName.localeCompare(b.societyName)
    )
    .map((p, idx) => [
      idx + 1,
      `${p.productName} (${p.unit})`,
      p.societyName,
      `${p.deliveryDateLabel}${p.timeSlotLabel ? `\n${p.timeSlotLabel}` : ''}`,
      p.ordersCount,
      p.totalQty,
      fmtRs(p.codAmount),
    ]);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedOn = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Branded Header
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Happiiz Bulk — Pending Orders (Product-Wise)', 32, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Scope: ${scopeLabel}  |  Generated: ${generatedOn}`,
    32,
    50
  );

  // KPI Strip
  const summaryItems = [
    { label: 'Pending Products', value: String(uniqueProducts) },
    { label: 'Pending Orders', value: String(pendingOrders.length) },
    { label: 'Total Packs Needed', value: totalPacks.toLocaleString('en-IN') },
    { label: 'Pending COD Value', value: fmtRs(totalCod) },
  ];
  const boxTop = 82;
  const boxHeight = 46;
  const gap = 10;
  const usableWidth = pageWidth - 64;
  const boxWidth = (usableWidth - gap * (summaryItems.length - 1)) / summaryItems.length;

  summaryItems.forEach((item, idx) => {
    const x = 32 + idx * (boxWidth + gap);
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(228, 228, 231);
    doc.roundedRect(x, boxTop, boxWidth, boxHeight, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(113, 113, 122);
    doc.text(item.label, x + 10, boxTop + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(9, 9, 11);
    doc.text(item.value, x + 10, boxTop + 34);
  });

  // Section 1: Product-Wise Society Delivery Schedule
  const startY = boxTop + boxHeight + 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text(
    '1. Product-Wise Society Delivery Dates & Quantities',
    32,
    startY
  );

  autoTable(doc, {
    startY: startY + 8,
    head: [
      [
        '#',
        'Product & Pack',
        'Society Name',
        'Deliver On Date & Slot',
        'Orders',
        'Total Qty',
        'COD Payable',
      ],
    ],
    body:
      summaryRows.length > 0
        ? summaryRows
        : [['-', 'No pending orders right now.', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 5.5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
  });

  const afterSummaryY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || startY + 60) + 20;

  // Section 2: Detailed Customer Delivery Checklist (Product-Wise)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 24, 27);
  doc.text(
    '2. Detailed Customer Delivery List (Sorted by Product & Delivery Date)',
    32,
    afterSummaryY
  );

  const customerRows = pendingOrders.map(({ order, delivery }, idx) => [
    idx + 1,
    `${order.productName} (${order.unit})`,
    delivery.deliveryDateLabel,
    order.societyName,
    order.flatNumber,
    `${order.customerName}\n${order.customerPhone}`,
    delivery.orderDateLabel,
    order.quantity,
    order.couponCode ? `${order.couponCode} (-${fmtRs(order.discountAmount || 0)})` : '-',
    fmtRs(order.totalAmount),
    '[   ]',
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [
      [
        '#',
        'Product & Pack',
        'Deliver On',
        'Society',
        'Tower / Flat',
        'Customer & Mobile',
        'Booked On',
        'Qty',
        'Coupon',
        'COD Payable',
        'Done',
      ],
    ],
    body:
      customerRows.length > 0
        ? customerRows
        : [['-', 'No pending orders to deliver.', '', '', '', '', '', '', '', '', '']],
    margin: { left: 32, right: 32, bottom: 36 },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(113, 113, 122);
      doc.text(
        `Happiiz Bulk Admin  |  Pending Orders Product-Wise (${scopeLabel})`,
        32,
        pageHeight - 16
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 32,
        pageHeight - 16,
        { align: 'right' }
      );
    },
  });

  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  doc.save(
    `happiiz-pending-orders-product-wise-${slug || 'all'}-${new Date().toISOString().slice(0, 10)}.pdf`
  );
  return pendingOrders.length;
}

export interface OrderStatusPdfOptions {
  scopeLabel?: string;
  groupBy?: 'society' | 'product' | 'all';
}

/**
 * Generates an Order Status & Delivery Tracking PDF report (Society-Wise, Product-Wise, or All).
 */
export function exportOrderStatusPdf(
  orders: CustomerOrder[],
  options: OrderStatusPdfOptions = {}
): number {
  const scopeLabel = options.scopeLabel || 'All Societies & Products';
  const groupBy = options.groupBy || 'all';

  const sorted = [...orders].sort((a, b) => {
    if (groupBy === 'society') {
      return (
        a.societyName.localeCompare(b.societyName) ||
        a.flatNumber.localeCompare(b.flatNumber) ||
        a.productName.localeCompare(b.productName)
      );
    }
    if (groupBy === 'product') {
      return (
        a.productName.localeCompare(b.productName) ||
        a.societyName.localeCompare(b.societyName) ||
        a.flatNumber.localeCompare(b.flatNumber)
      );
    }
    return a.orderId.localeCompare(b.orderId);
  });

  const active = sorted.filter((o) => o.orderStatus !== 'CANCELLED');
  const deliveredCount = active.filter((o) => o.orderStatus === 'DELIVERED').length;
  const pendingCount = active.length - deliveredCount;
  const totalValue = active.reduce((sum, o) => sum + o.totalAmount, 0);

  const rows = sorted.map((o, idx) => [
    idx + 1,
    o.orderId,
    fmtDate(o.createdAt),
    o.societyName,
    `${o.customerName}\n${o.flatNumber} · ${o.customerPhone}`,
    `${o.productName} (${o.unit})`,
    o.quantity,
    o.deliveryCharge && o.deliveryCharge > 0 ? fmtRs(o.deliveryCharge) : 'Free',
    fmtRs(o.totalAmount),
    o.paymentStatus,
    o.orderStatus,
  ]);

  const slug = scopeLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  createBrandedPdf(
    `Order Status Report (${groupBy === 'society' ? 'Society-Wise' : groupBy === 'product' ? 'Product-Wise' : 'All Orders'})`,
    scopeLabel,
    [
      { label: 'Total Orders', value: String(sorted.length) },
      { label: 'Pending Delivery', value: String(pendingCount) },
      { label: 'Delivered', value: String(deliveredCount) },
      { label: 'Active Order Value', value: fmtRs(totalValue) },
    ],
    [
      '#',
      'Order ID',
      'Date',
      'Society',
      'Customer & Flat',
      'Product & Pack',
      'Qty',
      'Delivery Fee',
      'Payable',
      'Payment',
      'Status',
    ],
    rows,
    `happiiz-order-status-${slug || 'all'}-${new Date().toISOString().slice(0, 10)}.pdf`
  );

  return sorted.length;
}
