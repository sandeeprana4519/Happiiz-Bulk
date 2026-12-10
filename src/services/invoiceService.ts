import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ResolvedSiteSettings } from '../lib/defaultSiteSettings';

export interface CustomerInvoiceData {
  orderId: string;
  transactionId: string;
  orderDate: Date;
  customerName: string;
  customerPhone: string;
  societyName: string;
  tower?: string;
  flatNumber: string;
  productName: string;
  unit: string;
  quantity: number;
  mrp: number;
  unitPrice: number;
  discountAmount: number;
  deliveryCharge?: number;
  couponCode?: string;
  totalAmount: number;
  savingsAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  deliverySchedule: string;
  siteSettings: ResolvedSiteSettings;
}

export function splitResidenceParts(
  tower?: string,
  flatNumber?: string
): { tower: string; flat: string; combined: string } {
  const cleanTower = (tower || '').trim();
  const cleanFlat = (flatNumber || '').trim();

  if (cleanTower) {
    return {
      tower: cleanTower,
      flat: cleanFlat || '-',
      combined: cleanFlat ? `${cleanTower}, ${cleanFlat}` : cleanTower,
    };
  }

  if (cleanFlat.includes(',')) {
    const parts = cleanFlat
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return {
        tower: parts[0],
        flat: parts.slice(1).join(', '),
        combined: cleanFlat,
      };
    }
  }

  return {
    tower: '-',
    flat: cleanFlat || '-',
    combined: cleanFlat || '-',
  };
}

function fmtRs(amount: number): string {
  return `Rs. ${Math.round(amount).toLocaleString('en-IN')}`;
}

function fmtDateTime(dt: Date): string {
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function downloadCustomerOrderInvoicePdf(data: CustomerInvoiceData): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentW = pageWidth - marginX * 2;
  const { siteSettings } = data;
  const brandName = siteSettings.brandName || 'Happiiz Bulk';
  const residence = splitResidenceParts(data.tower, data.flatNumber);

  // 1. Top Emerald Header Banner
  doc.setFillColor(6, 78, 59); // emerald-900
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(brandName, marginX, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(167, 243, 208); // emerald-200
  doc.text(siteSettings.tagline || 'Buy Together. Save Together.', marginX, 56);
  doc.text('Community Group-Buying Order Receipt', marginX, 71);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('ORDER INVOICE', pageWidth - marginX, 36, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(209, 250, 229);
  doc.text(`Invoice / Order No: ${data.orderId}`, pageWidth - marginX, 54, {
    align: 'right',
  });
  doc.text(`Date: ${fmtDateTime(data.orderDate)}`, pageWidth - marginX, 69, {
    align: 'right',
  });

  // 2. Two-Column Details: Delivery Address & Schedule/Payment
  let cursorY = 108;
  const colGap = 14;
  const colW = (contentW - colGap) / 2;
  const cardH = 114;

  // Left Card: Customer & Delivery Address
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(marginX, cursorY, colW, cardH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(4, 120, 87); // emerald-700
  doc.text('DELIVERY DETAILS (CUSTOMER)', marginX + 12, cursorY + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(24, 24, 27);
  doc.text(data.customerName || 'Resident', marginX + 12, cursorY + 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text(`Mobile: ${data.customerPhone || '-'}`, marginX + 12, cursorY + 52);
  doc.text(
    `Society: ${data.societyName || '-'}`,
    marginX + 12,
    cursorY + 68,
    { maxWidth: colW - 24 }
  );
  doc.text(`Tower: ${residence.tower}`, marginX + 12, cursorY + 86);
  doc.text(`Flat Number: ${residence.flat}`, marginX + 12, cursorY + 101);

  // Right Card: Delivery Schedule & Payment Info
  const rightX = marginX + colW + colGap;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(rightX, cursorY, colW, cardH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(4, 120, 87);
  doc.text('DELIVERY SCHEDULE & PAYMENT', rightX + 12, cursorY + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text('Estimated Delivery:', rightX + 12, cursorY + 35);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(6, 95, 70);
  const deliveryLines = doc.splitTextToSize(
    data.deliverySchedule || 'Scheduled Society Gate Drop',
    colW - 24
  );
  doc.text(deliveryLines.slice(0, 2), rightX + 12, cursorY + 49);

  doc.setTextColor(63, 63, 70);
  doc.text(`Payment Mode: ${data.paymentMethod}`, rightX + 12, cursorY + 75);
  doc.text(`Payment Status: ${data.paymentStatus}`, rightX + 12, cursorY + 90);
  doc.text(
    `Order Status: ${data.orderStatus.replace(/_/g, ' ')}`,
    rightX + 12,
    cursorY + 104
  );

  cursorY += cardH + 20;

  // 3. Itemized Order Table
  const lineSubtotal = data.unitPrice * data.quantity;
  const mrpTotal = data.mrp * data.quantity;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      ['#', 'Product Name', 'Pack Size', 'Qty', 'MRP', 'Bulk Price', 'Subtotal'],
    ],
    body: [
      [
        '1',
        data.productName,
        data.unit || '-',
        String(data.quantity),
        fmtRs(data.mrp),
        fmtRs(data.unitPrice),
        fmtRs(lineSubtotal),
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 8,
      textColor: [24, 24, 27],
      lineColor: [228, 228, 231],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    columnStyles: {
      0: { cellWidth: 26, halign: 'center' },
      3: { cellWidth: 38, halign: 'center' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const tableEndY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || cursorY + 60;

  // 4. Billing Breakdown & Prominent Payable Box
  let summaryY = tableEndY + 18;
  const summaryBoxW = 260;
  const summaryBoxX = pageWidth - marginX - summaryBoxW;

  const summaryRows: { label: string; value: string; highlight?: boolean }[] = [
    { label: 'Total Retail MRP', value: fmtRs(mrpTotal) },
    { label: 'Group Bulk Subtotal', value: fmtRs(lineSubtotal) },
  ];
  if (data.discountAmount > 0) {
    summaryRows.push({
      label: data.couponCode
        ? `Coupon Discount (${data.couponCode})`
        : 'Coupon Discount',
      value: `- ${fmtRs(data.discountAmount)}`,
      highlight: true,
    });
  }
  const deliveryFee = Math.max(0, Number(data.deliveryCharge || 0));
  summaryRows.push({
    label: deliveryFee > 0 ? 'Delivery Charge' : 'Society Bulk Drop Delivery',
    value: deliveryFee > 0 ? fmtRs(deliveryFee) : 'FREE',
    highlight: deliveryFee === 0,
  });
  summaryRows.push({
    label: 'Your Total Savings vs MRP',
    value: fmtRs(data.savingsAmount),
    highlight: true,
  });

  const breakdownHeight = summaryRows.length * 19 + 18;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(summaryBoxX, summaryY, summaryBoxW, breakdownHeight, 6, 6, 'FD');

  let rowY = summaryY + 20;
  summaryRows.forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(82, 82, 91);
    doc.text(row.label, summaryBoxX + 12, rowY);

    doc.setFont('helvetica', 'bold');
    if (row.highlight) {
      doc.setTextColor(4, 120, 87);
    } else {
      doc.setTextColor(24, 24, 27);
    }
    doc.text(row.value, summaryBoxX + summaryBoxW - 12, rowY, {
      align: 'right',
    });
    rowY += 19;
  });

  // Left side: Delivery & Payment Instructions Box next to summary
  const noteW = contentW - summaryBoxW - 16;
  const totalBlockH = breakdownHeight + 52;
  doc.setFillColor(236, 253, 245); // emerald-50
  doc.setDrawColor(167, 243, 208); // emerald-200
  doc.roundedRect(marginX, summaryY, noteW, totalBlockH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 78, 59);
  doc.text('DELIVERY & PAYMENT NOTE', marginX + 12, summaryY + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(6, 95, 70);
  const noteLines = doc.splitTextToSize(
    `Estimated Delivery: ${data.deliverySchedule || 'Scheduled Society Gate Drop'}.\n\n` +
      `Please keep ${fmtRs(data.totalAmount)} ready (Cash or UPI) at the time of delivery. ` +
      `Zero advance payment is charged before delivery. Transaction Ref: ${data.transactionId || data.orderId}.`,
    noteW - 24
  );
  doc.text(noteLines, marginX + 12, summaryY + 38);

  // Highlighted Payable Banner right below breakdown
  const payableY = summaryY + breakdownHeight + 10;
  doc.setFillColor(6, 78, 59);
  doc.roundedRect(summaryBoxX, payableY, summaryBoxW, 42, 6, 6, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(167, 243, 208);
  doc.text('AMOUNT PAYABLE ON DELIVERY', summaryBoxX + 12, payableY + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(fmtRs(data.totalAmount), summaryBoxX + summaryBoxW - 12, payableY + 30, {
    align: 'right',
  });

  // 5. Bottom Customer Contact & Support Footer Box
  const footerBoxH = 98;
  const footerBoxY = Math.max(payableY + 66, pageHeight - footerBoxH - 42);

  doc.setFillColor(244, 244, 245); // zinc-100
  doc.setDrawColor(212, 212, 216); // zinc-300
  doc.roundedRect(marginX, footerBoxY, contentW, footerBoxH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text('CUSTOMER SUPPORT & CONTACT DETAILS', marginX + 14, footerBoxY + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(63, 63, 70);
  doc.text(
    'For delivery timing, order changes, or any support query, please contact us:',
    marginX + 14,
    footerBoxY + 36
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 78, 59);
  const contactLineParts = [`Phone: ${siteSettings.supportPhone}`];
  if (
    siteSettings.whatsappNumber &&
    siteSettings.whatsappNumber !== siteSettings.supportPhone
  ) {
    contactLineParts.push(`WhatsApp / Contact: ${siteSettings.whatsappNumber}`);
  }
  if (siteSettings.supportEmail) {
    contactLineParts.push(`Email: ${siteSettings.supportEmail}`);
  }
  doc.text(contactLineParts.join('   |   '), marginX + 14, footerBoxY + 56, {
    maxWidth: contentW - 28,
  });

  if (siteSettings.officeAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(82, 82, 91);
    const addrLines = doc.splitTextToSize(
      `Address: ${siteSettings.officeAddress}`,
      contentW - 28
    );
    doc.text(addrLines.slice(0, 2), marginX + 14, footerBoxY + 74);
  }

  // Tiny legal footer line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text(
    `Thank you for ordering with ${brandName}. This is a computer-generated order invoice.`,
    pageWidth / 2,
    pageHeight - 20,
    { align: 'center' }
  );

  const safeSlug = brandName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${safeSlug || 'happiiz'}-invoice-${data.orderId}.pdf`);
}
