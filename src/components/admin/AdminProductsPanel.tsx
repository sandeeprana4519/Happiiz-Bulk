import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  compressImageFileToDataUrl,
  createCategoryAdmin,
  createProductAdmin,
  deleteProductAdmin,
  formatProductUnit,
  parseLegacyUnit,
  quickUpdateProductPricingAdmin,
  updateProductFullAdmin,
  type CreateProductInput,
} from '../../services/bulkService';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_UNIT_OPTIONS,
  SCHEMA_LIMITS,
  type Category,
  type DietaryType,
  type GroupOrder,
  type Product,
  type ProductUnitType,
  type Society,
} from '../../types/models';
import {
  exportProductsPdf,
  getPeriodLabel,
  matchesPdfPeriod,
} from '../../services/pdfReportService';
import { DietaryBadge } from '../DietaryBadge';
import { PdfExportControl } from './PdfExportControl';

interface AdminProductsPanelProps {
  products: Product[];
  societies: Society[];
  categories: Category[];
  campaigns?: GroupOrder[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const MAX_IMAGES = SCHEMA_LIMITS.MAX_PRODUCT_IMAGES;

const EMPTY_PRODUCT: CreateProductInput = {
  name: '',
  imageUrls: [],
  barcode: '',
  shortDescription: '',
  description: '',
  category: 'Rice & Grains',
  dietaryType: 'VEG',
  unitType: 'kg',
  packQuantity: 5,
  mrp: 500,
  bulkPrice: 399,
  minGroupTarget: 50,
  availableStock: 300,
  societyId: '',
  societyName: '',
  active: true,
};

export function AdminProductsPanel({
  products,
  societies,
  categories,
  campaigns = [],
  onNotify,
}: AdminProductsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'HIDDEN'>('ALL');
  const [societyFilter, setSocietyFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<CreateProductInput>(EMPTY_PRODUCT);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadHint, setUploadHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [recentlyCopiedId, setRecentlyCopiedId] = useState<string | null>(null);
  const [quickDrafts, setQuickDrafts] = useState<
    Record<
      string,
      {
        bulkPrice: string;
        mrp: string;
        availableStock: string;
        minGroupTarget: string;
      }
    >
  >({});
  const [savingQuickId, setSavingQuickId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick inline "Add New Category" inside product modal
  const [addingCategoryInline, setAddingCategoryInline] = useState(false);
  const [inlineCategoryName, setInlineCategoryName] = useState('');
  const [savingInlineCategory, setSavingInlineCategory] = useState(false);

  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushUnique = (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };
    for (const base of PRODUCT_CATEGORIES) pushUnique(base);
    for (const cat of categories) {
      if (cat.active) pushUnique(cat.name);
    }
    if (form.category) pushUnique(form.category);
    return list;
  }, [categories, form.category]);

  const societyMap = useMemo(
    () => new Map(societies.map((s) => [s.societyId, s])),
    [societies]
  );

  const sortedSocieties = useMemo(
    () =>
      [...societies].sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.name.localeCompare(b.name);
      }),
    [societies]
  );

  const openAddModal = () => {
    const defaultSociety = sortedSocieties[0] || null;
    setEditingProduct(null);
    setForm({
      ...EMPTY_PRODUCT,
      category: availableCategories[0] || 'Rice & Grains',
      societyId: defaultSociety?.societyId || '',
      societyName: defaultSociety?.name || '',
    });
    setUploadHint(null);
    setAddingCategoryInline(false);
    setInlineCategoryName('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    const parsedUnit =
      product.unitType && product.packQuantity
        ? { unitType: product.unitType, packQuantity: product.packQuantity }
        : parseLegacyUnit(product.unit);

    const existingImages =
      product.imageUrls && product.imageUrls.length > 0
        ? product.imageUrls.slice(0, MAX_IMAGES)
        : product.imageUrl
        ? [product.imageUrl]
        : [];

    const matchedSociety = product.societyId
      ? societyMap.get(product.societyId)
      : undefined;

    setEditingProduct(product);
    setForm({
      name: product.name,
      imageUrls: existingImages,
      barcode: product.barcode || '',
      shortDescription:
        product.shortDescription || product.description.slice(0, 140),
      description: product.description || '',
      category: product.category,
      dietaryType: product.dietaryType || 'VEG',
      unitType: parsedUnit.unitType,
      packQuantity: parsedUnit.packQuantity,
      mrp: product.mrp,
      bulkPrice: product.bulkPrice,
      minGroupTarget: product.minGroupTarget,
      availableStock: product.availableStock,
      deliveryCharge: product.deliveryCharge,
      societyId: product.societyId || '',
      societyName: matchedSociety?.name || product.societyName || '',
      active: product.active,
    });
    setUploadHint(null);
    setAddingCategoryInline(false);
    setInlineCategoryName('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleImageFilesSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = MAX_IMAGES - form.imageUrls.length;
    if (remainingSlots <= 0) {
      setFormError(`Maximum ${MAX_IMAGES} product images allowed.`);
      e.target.value = '';
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    const trimmedNotice =
      files.length > remainingSlots
        ? `Only ${remainingSlots} more photo${remainingSlots === 1 ? '' : 's'} added (maximum ${MAX_IMAGES} images allowed).`
        : null;

    setUploadingImg(true);
    setFormError(null);
    setUploadHint(null);
    try {
      const uploadedDataUrls: string[] = [];
      let totalKb = 0;
      for (const file of filesToProcess) {
        const { dataUrl, sizeKb } = await compressImageFileToDataUrl(file);
        uploadedDataUrls.push(dataUrl);
        totalKb += sizeKb;
      }
      setForm((prev) => ({
        ...prev,
        imageUrls: [...prev.imageUrls, ...uploadedDataUrls].slice(0, MAX_IMAGES),
      }));
      setUploadHint(
        trimmedNotice ||
          `Added ${uploadedDataUrls.length} photo${uploadedDataUrls.length === 1 ? '' : 's'} (${totalKb} KB optimized).`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to upload image.'
      );
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (index: number) => {
    setForm((prev) => ({
      ...prev,
      imageUrls: prev.imageUrls.filter((_, idx) => idx !== index),
    }));
    setUploadHint(null);
  };

  const handleSetCoverImage = (index: number) => {
    if (index === 0) return;
    setForm((prev) => {
      const next = [...prev.imageUrls];
      const [picked] = next.splice(index, 1);
      if (picked) next.unshift(picked);
      return { ...prev, imageUrls: next };
    });
  };

  const handleQuickAddCategory = async () => {
    const trimmed = inlineCategoryName.trim();
    if (trimmed.length < 2) {
      setFormError('New category name must be at least 2 characters.');
      return;
    }
    const existingMatch = availableCategories.find(
      (c) => c.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingMatch) {
      setForm((prev) => ({ ...prev, category: existingMatch }));
      setInlineCategoryName('');
      setAddingCategoryInline(false);
      return;
    }
    setSavingInlineCategory(true);
    setFormError(null);
    try {
      const created = await createCategoryAdmin(trimmed, true);
      setForm((prev) => ({ ...prev, category: created.name }));
      setInlineCategoryName('');
      setAddingCategoryInline(false);
      onNotify(`Category "${created.name}" created and selected.`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to add new category.'
      );
    } finally {
      setSavingInlineCategory(false);
    }
  };

  const handleUnitTypeChange = (nextUnitType: ProductUnitType) => {
    const option = PRODUCT_UNIT_OPTIONS.find((o) => o.value === nextUnitType);
    const defaultQty = option?.presets[0] ?? 1;
    setForm((prev) => ({
      ...prev,
      unitType: nextUnitType,
      packQuantity: defaultQty,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.imageUrls.length === 0) {
      setFormError(
        'Please upload at least 1 product photo (max 5) from your laptop, PC, or mobile.'
      );
      return;
    }
    if (!form.societyId) {
      setFormError(
        'Please select which society this product is listed for.'
      );
      return;
    }
    const chosenSociety = societyMap.get(form.societyId);
    const payload: CreateProductInput = {
      ...form,
      societyName: chosenSociety?.name || form.societyName || '',
    };

    setSaving(true);
    setFormError(null);
    try {
      if (editingProduct) {
        await updateProductFullAdmin(
          editingProduct.productId,
          payload,
          societies,
          campaigns
        );
        onNotify(
          `Updated product "${payload.name}" for ${payload.societyName || 'selected society'}.`
        );
      } else {
        await createProductAdmin(payload, societies);
        onNotify(
          `Listed "${payload.name}" (${formatProductUnit(payload.packQuantity, payload.unitType)}) exclusively for ${payload.societyName || 'selected society'}.`
        );
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product: Product) => {
    setBusyId(product.productId);
    const parsedUnit =
      product.unitType && product.packQuantity
        ? { unitType: product.unitType, packQuantity: product.packQuantity }
        : parseLegacyUnit(product.unit);

    const existingImages =
      product.imageUrls && product.imageUrls.length > 0
        ? product.imageUrls.slice(0, MAX_IMAGES)
        : [product.imageUrl];

    const liveSocName = product.societyId
      ? societyMap.get(product.societyId)?.name || product.societyName || ''
      : product.societyName || '';

    try {
      await updateProductFullAdmin(
        product.productId,
        {
          name: product.name,
          imageUrls: existingImages,
          barcode: product.barcode || '',
          shortDescription:
            product.shortDescription || product.description.slice(0, 140),
          description: product.description,
          category: product.category,
          dietaryType: product.dietaryType || 'VEG',
          unitType: parsedUnit.unitType,
          packQuantity: parsedUnit.packQuantity,
          mrp: product.mrp,
          bulkPrice: product.bulkPrice,
          minGroupTarget: product.minGroupTarget,
          availableStock: product.availableStock,
          deliveryCharge: product.deliveryCharge,
          societyId: product.societyId || '',
          societyName: liveSocName,
          active: !product.active,
        },
        societies,
        campaigns
      );
      onNotify(
        !product.active
          ? `"${product.name}" is now visible to customers.`
          : `"${product.name}" is now hidden from customers.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to toggle product status.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyProduct = async (product: Product) => {
    const targetSocId =
      product.societyId || sortedSocieties[0]?.societyId || '';
    if (!targetSocId) {
      onNotify(
        'Please create at least one society first before copying a product.',
        'error'
      );
      return;
    }

    const parsedUnit =
      product.unitType && product.packQuantity
        ? { unitType: product.unitType, packQuantity: product.packQuantity }
        : parseLegacyUnit(product.unit);

    const existingImages =
      product.imageUrls && product.imageUrls.length > 0
        ? product.imageUrls.slice(0, MAX_IMAGES)
        : [product.imageUrl];

    const resolvedSocName =
      societyMap.get(targetSocId)?.name || product.societyName || '';

    setCopyingId(product.productId);
    try {
      const created = await createProductAdmin(
        {
          name: product.name,
          imageUrls: existingImages,
          barcode: product.barcode || '',
          shortDescription:
            product.shortDescription || product.description.slice(0, 140),
          description: product.description,
          category: product.category,
          dietaryType: product.dietaryType || 'VEG',
          unitType: parsedUnit.unitType,
          packQuantity: parsedUnit.packQuantity,
          mrp: product.mrp,
          bulkPrice: product.bulkPrice,
          minGroupTarget: product.minGroupTarget,
          availableStock: product.availableStock,
          deliveryCharge: product.deliveryCharge,
          societyId: targetSocId,
          societyName: resolvedSocName,
          active: product.active,
        },
        societies
      );
      setRecentlyCopiedId(created.productId);
      onNotify(
        `Copied "${product.name}"! Click Edit on the new copy to change its society.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to copy product.',
        'error'
      );
    } finally {
      setCopyingId(null);
    }
  };

  const getQuickDraft = (product: Product) => {
    const existing = quickDrafts[product.productId];
    if (existing) return existing;
    return {
      bulkPrice: String(product.bulkPrice),
      mrp: String(product.mrp),
      availableStock: String(product.availableStock),
      minGroupTarget: String(product.minGroupTarget),
    };
  };

  const handleQuickFieldChange = (
    product: Product,
    field: 'bulkPrice' | 'mrp' | 'availableStock' | 'minGroupTarget',
    value: string
  ) => {
    setQuickDrafts((prev) => {
      const current = prev[product.productId] || {
        bulkPrice: String(product.bulkPrice),
        mrp: String(product.mrp),
        availableStock: String(product.availableStock),
        minGroupTarget: String(product.minGroupTarget),
      };
      return {
        ...prev,
        [product.productId]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  const handleQuickReset = (productId: string) => {
    setQuickDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleQuickSave = async (product: Product) => {
    const draft = getQuickDraft(product);
    const nextBulk = Number(draft.bulkPrice);
    const nextMrp = Number(draft.mrp);
    const nextStock = Number(draft.availableStock);
    const nextTarget = Number(draft.minGroupTarget);

    if (!Number.isFinite(nextMrp) || nextMrp <= 0 || nextMrp > 100000) {
      onNotify('MRP must be between ₹1 and ₹1,00,000.', 'error');
      return;
    }
    if (!Number.isFinite(nextBulk) || nextBulk <= 0 || nextBulk > nextMrp) {
      onNotify(`Bulk price must be between ₹1 and MRP (₹${nextMrp}).`, 'error');
      return;
    }
    if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 100000) {
      onNotify('Stock must be a whole number between 0 and 1,00,000.', 'error');
      return;
    }
    if (!Number.isInteger(nextTarget) || nextTarget < 5 || nextTarget > 10000) {
      onNotify('Min target must be a whole number between 5 and 10,000.', 'error');
      return;
    }

    setSavingQuickId(product.productId);
    try {
      await quickUpdateProductPricingAdmin(
        product.productId,
        {
          bulkPrice: nextBulk,
          mrp: nextMrp,
          availableStock: nextStock,
          minGroupTarget: nextTarget,
        },
        campaigns
      );
      handleQuickReset(product.productId);
      onNotify(
        `Updated "${product.name}" — Bulk ₹${nextBulk}, MRP ₹${nextMrp}, Stock ${nextStock}, Target ${nextTarget}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update product rate.',
        'error'
      );
    } finally {
      setSavingQuickId(null);
    }
  };

  const handleDelete = async (product: Product) => {
    setBusyId(product.productId);
    try {
      await deleteProductAdmin(product.productId);
      setConfirmDeleteId(null);
      onNotify(`Deleted product "${product.name}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not delete product.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const selectedUnitMeta =
    PRODUCT_UNIT_OPTIONS.find((u) => u.value === form.unitType) ||
    PRODUCT_UNIT_OPTIONS[0];
  const formattedUnitPreview = formatProductUnit(
    form.packQuantity,
    form.unitType
  );
  const mrpNum = Number(form.mrp) || 0;
  const bulkNum = Number(form.bulkPrice) || 0;
  const savingsRs = Math.max(0, mrpNum - bulkNum);
  const discountPct = mrpNum > 0 ? Math.round((savingsRs / mrpNum) * 100) : 0;

  const activeCount = products.filter((p) => p.active).length;
  const hiddenCount = products.length - activeCount;

  const filtered = products.filter((p) => {
    if (statusFilter === 'ACTIVE' && !p.active) return false;
    if (statusFilter === 'HIDDEN' && p.active) return false;
    if (societyFilter !== 'ALL' && (p.societyId || '') !== societyFilter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const liveSocName = (
      (p.societyId ? societyMap.get(p.societyId)?.name : '') ||
      p.societyName ||
      ''
    ).toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.unit.toLowerCase().includes(q) ||
      liveSocName.includes(q) ||
      (p.barcode || '').toLowerCase().includes(q) ||
      (p.shortDescription || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-950 tracking-tight">
            Products &amp; Bulk Pricing ({products.length})
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Upload up to 5 photos, assign each product to its target society, manage bulk pricing, and export PDF reports.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Day / Month / Year PDF Export */}
      <PdfExportControl
        title="Products PDF Report"
        countForFilter={(f) =>
          products.filter((p) => matchesPdfPeriod(p.createdAt, f)).length
        }
        onExport={(f) => {
          const count = exportProductsPdf(products, f);
          onNotify(
            `Downloaded Products PDF (${count} ${count === 1 ? 'item' : 'items'} · ${getPeriodLabel(f)}).`
          );
        }}
      />

      {/* Search + Society Filter + Status Filter Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products by name, society, category, barcode..."
              className="w-full pl-10 pr-4 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
            />
          </div>

          {sortedSocieties.length > 0 && (
            <select
              aria-label="Filter products by society"
              value={societyFilter}
              onChange={(e) => setSocietyFilter(e.target.value)}
              className="px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-zinc-800 bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700 sm:max-w-[230px]"
            >
              <option value="ALL">All Societies ({products.length})</option>
              {sortedSocieties.map((soc) => (
                <option key={soc.societyId} value={soc.societyId}>
                  {soc.name} ({products.filter((p) => p.societyId === soc.societyId).length})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-zinc-200/60 rounded-xl w-fit">
          {(
            [
              { id: 'ALL', label: `All (${products.length})` },
              { id: 'ACTIVE', label: `Active (${activeCount})` },
              { id: 'HIDDEN', label: `Hidden (${hiddenCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Zero-Cutoff Responsive Single-Screen Product List */}
      <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-zinc-900">
              {products.length === 0
                ? 'No products in catalog yet'
                : 'No products match this search or filter'}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              {products.length === 0
                ? 'Click "Add Product" to upload up to 5 photos and create your first bulk grocery SKU.'
                : 'Try switching the status tab or clearing your search query.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100">
            {filtered.map((product) => {
              const draft = getQuickDraft(product);
              const draftBulkNum = Number(draft.bulkPrice);
              const draftMrpNum = Number(draft.mrp);
              const draftStockNum = Number(draft.availableStock);
              const draftTargetNum = Number(draft.minGroupTarget);
              const isQuickDirty =
                draft.bulkPrice !== String(product.bulkPrice) ||
                draft.mrp !== String(product.mrp) ||
                draft.availableStock !== String(product.availableStock) ||
                draft.minGroupTarget !== String(product.minGroupTarget);
              const effectiveMrp =
                Number.isFinite(draftMrpNum) && draftMrpNum > 0
                  ? draftMrpNum
                  : product.mrp;
              const effectiveBulk =
                Number.isFinite(draftBulkNum) && draftBulkNum > 0
                  ? draftBulkNum
                  : product.bulkPrice;
              const saveRs = Math.max(0, Math.round((effectiveMrp - effectiveBulk) * 100) / 100);
              const savePct =
                effectiveMrp > 0
                  ? Math.max(0, Math.round(((effectiveMrp - effectiveBulk) / effectiveMrp) * 100))
                  : 0;
              const isInvalidQuickPrice =
                isQuickDirty &&
                (!Number.isFinite(draftMrpNum) ||
                  draftMrpNum <= 0 ||
                  !Number.isFinite(draftBulkNum) ||
                  draftBulkNum <= 0 ||
                  draftBulkNum > draftMrpNum ||
                  !Number.isInteger(draftStockNum) ||
                  draftStockNum < 0 ||
                  !Number.isInteger(draftTargetNum) ||
                  draftTargetNum < 5);

              const isConfirming = confirmDeleteId === product.productId;
              const isBusy = busyId === product.productId;
              const isCopying = copyingId === product.productId;
              const isSavingQuick = savingQuickId === product.productId;
              const isNewCopy = recentlyCopiedId === product.productId;
              const photoCount =
                product.imageUrls && product.imageUrls.length > 0
                  ? product.imageUrls.length
                  : 1;

              return (
                <div
                  key={product.productId}
                  className={`p-4 transition-colors ${
                    isNewCopy
                      ? 'bg-emerald-50/50 ring-1 ring-inset ring-emerald-300'
                      : product.active
                      ? 'bg-white hover:bg-zinc-50/70'
                      : 'bg-zinc-50/80 hover:bg-zinc-100/60'
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    {/* Top Row: Thumbnail + Details + Inline Editable Pricing & Stock Strip */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      {/* Left: Image & Product Identity */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="relative shrink-0">
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className={`w-14 h-14 rounded-xl object-cover bg-zinc-100 border border-zinc-200 ${
                              !product.active ? 'opacity-60 grayscale' : ''
                            }`}
                          />
                          {photoCount > 1 && (
                            <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-md bg-zinc-900 text-white font-mono text-[10px] font-bold">
                              {photoCount}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <DietaryBadge type={product.dietaryType || 'VEG'} />
                            <p
                              className={`text-sm font-bold truncate max-w-full ${
                                product.active
                                  ? 'text-zinc-950'
                                  : 'text-zinc-500 line-through'
                              }`}
                            >
                              {product.name}
                            </p>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                product.active
                                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                  : 'text-amber-900 bg-amber-50 border-amber-200'
                              }`}
                            >
                              {product.active ? 'Active' : 'Hidden from Customers'}
                            </span>
                            {isNewCopy && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-700 text-white">
                                New Copy
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-zinc-500 mt-1 line-clamp-1">
                            {product.shortDescription || product.description}
                          </p>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-600">
                            <span className="font-semibold text-zinc-900">
                              {product.unit}
                            </span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            <span>{product.category}</span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            {(() => {
                              const resolvedSocName =
                                (product.societyId
                                  ? societyMap.get(product.societyId)?.name
                                  : '') || product.societyName;
                              return resolvedSocName ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900">
                                  <Building2 className="w-3 h-3 text-emerald-700 shrink-0" />
                                  {resolvedSocName}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                                  <Building2 className="w-3 h-3 text-amber-700 shrink-0" />
                                  Society not assigned (Edit to assign)
                                </span>
                              );
                            })()}
                            {product.barcode && (
                              <>
                                <span aria-hidden="true" className="text-zinc-300">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                                  <Barcode className="w-3 h-3" />
                                  {product.barcode}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right Inline-Editable Pricing, Discount & Stock Strip */}
                      <div
                        className={`lg:w-[370px] shrink-0 rounded-xl p-2.5 border transition-colors ${
                          isQuickDirty
                            ? 'bg-emerald-50/70 border-emerald-300'
                            : 'bg-zinc-50/90 border-zinc-200/80'
                        }`}
                      >
                        <div className="grid grid-cols-3 gap-2">
                          {/* Col 1: Bulk & MRP Editable Inputs */}
                          <div className="space-y-1">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                              Bulk / MRP (₹)
                            </p>
                            <label className="flex items-center gap-1 bg-white border border-zinc-200 focus-within:border-emerald-700 rounded-lg px-1.5 py-1">
                              <span className="text-[10px] font-semibold text-emerald-800 shrink-0">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                step="any"
                                aria-label={`Bulk price for ${product.name}`}
                                value={draft.bulkPrice}
                                onChange={(e) =>
                                  handleQuickFieldChange(
                                    product,
                                    'bulkPrice',
                                    e.target.value
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && isQuickDirty) {
                                    e.preventDefault();
                                    void handleQuickSave(product);
                                  }
                                }}
                                className="w-full min-w-0 font-mono text-xs font-bold text-zinc-950 bg-transparent outline-none tabular-nums"
                                title="Bulk Price (₹)"
                              />
                            </label>
                            <label className="flex items-center gap-1 bg-white border border-zinc-200 focus-within:border-emerald-700 rounded-lg px-1.5 py-1">
                              <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                                MRP
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={100000}
                                step="any"
                                aria-label={`MRP for ${product.name}`}
                                value={draft.mrp}
                                onChange={(e) =>
                                  handleQuickFieldChange(
                                    product,
                                    'mrp',
                                    e.target.value
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && isQuickDirty) {
                                    e.preventDefault();
                                    void handleQuickSave(product);
                                  }
                                }}
                                className="w-full min-w-0 font-mono text-[11px] font-semibold text-zinc-600 bg-transparent outline-none tabular-nums"
                                title="Market Price / MRP (₹)"
                              />
                            </label>
                          </div>

                          {/* Col 2: Auto-calculated Discount + Quick Save */}
                          <div className="flex flex-col justify-between">
                            <div>
                              <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                                Discount
                              </p>
                              <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums leading-tight mt-1">
                                {savePct}% off
                              </p>
                              <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                                Save ₹{saveRs.toLocaleString('en-IN')}
                              </p>
                            </div>
                          </div>

                          {/* Col 3: Stock & Min Target Editable Inputs */}
                          <div className="space-y-1">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                              Stock / Min
                            </p>
                            <label className="flex items-center gap-1 bg-white border border-zinc-200 focus-within:border-emerald-700 rounded-lg px-1.5 py-1">
                              <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                                Qty
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                aria-label={`Available stock for ${product.name}`}
                                value={draft.availableStock}
                                onChange={(e) =>
                                  handleQuickFieldChange(
                                    product,
                                    'availableStock',
                                    e.target.value
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && isQuickDirty) {
                                    e.preventDefault();
                                    void handleQuickSave(product);
                                  }
                                }}
                                className="w-full min-w-0 font-mono text-xs font-bold text-zinc-900 bg-transparent outline-none tabular-nums"
                                title="Available Stock"
                              />
                            </label>
                            <label className="flex items-center gap-1 bg-white border border-zinc-200 focus-within:border-emerald-700 rounded-lg px-1.5 py-1">
                              <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                                Min
                              </span>
                              <input
                                type="number"
                                min={5}
                                max={10000}
                                aria-label={`Min target for ${product.name}`}
                                value={draft.minGroupTarget}
                                onChange={(e) =>
                                  handleQuickFieldChange(
                                    product,
                                    'minGroupTarget',
                                    e.target.value
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && isQuickDirty) {
                                    e.preventDefault();
                                    void handleQuickSave(product);
                                  }
                                }}
                                className="w-full min-w-0 font-mono text-[11px] font-semibold text-zinc-600 bg-transparent outline-none tabular-nums"
                                title="Min Group Target (Orders)"
                              />
                            </label>
                          </div>
                        </div>

                        {isQuickDirty && (
                          <div className="mt-2 pt-2 border-t border-emerald-200/80 flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-medium text-emerald-900 truncate">
                              {isInvalidQuickPrice
                                ? 'Check Bulk ≤ MRP & Min ≥ 5'
                                : 'Unsaved rate/stock change'}
                            </span>
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isSavingQuick}
                                onClick={() => handleQuickReset(product.productId)}
                                title="Reset changes"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-zinc-600 bg-white hover:bg-zinc-100 border border-zinc-200 rounded-lg cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={isSavingQuick || isInvalidQuickPrice}
                                onClick={() => handleQuickSave(product)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
                              >
                                {isSavingQuick ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                {isSavingQuick ? 'Updating...' : 'Update'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bottom Action Bar: Always 100% Visible (Hide/Show, Copy, Edit, Delete) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-zinc-100">
                      <span className="text-[11px] text-zinc-500">
                        {product.active
                          ? (() => {
                              const resolvedSocName =
                                (product.societyId
                                  ? societyMap.get(product.societyId)?.name
                                  : '') || product.societyName;
                              return resolvedSocName
                                ? `Visible to ${resolvedSocName} members & Home Page`
                                : 'Visible on Customer Storefront';
                            })()
                          : 'Hidden — not shown to customers until you click Show'}
                      </span>

                      {isConfirming ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs font-medium text-red-700">
                            Delete permanently?
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(product)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
                          >
                            {isBusy ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 min-h-[34px] text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(product)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              product.active
                                ? 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-200'
                                : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                            }`}
                          >
                            {product.active ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Show
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isCopying || isBusy}
                            onClick={() => handleCopyProduct(product)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {isCopying ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {isCopying ? 'Copying...' : 'Copy'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (isNewCopy) setRecentlyCopiedId(null);
                              openEditModal(product);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(product.productId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 shadow-2xl">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-950">
                  {editingProduct ? 'Edit Product' : 'Add New Product'}
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Upload up to 5 photos from your device, set category, weight, MRP, barcode &amp; bulk price.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              {/* Multi-Image Device Upload (Max 5 Photos) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Product Images (Max {MAX_IMAGES} Photos from Laptop / PC / Mobile)
                  </label>
                  <span
                    className={`font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg border tabular-nums ${
                      form.imageUrls.length >= MAX_IMAGES
                        ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                        : 'text-zinc-600 bg-zinc-50 border-zinc-200'
                    }`}
                  >
                    {form.imageUrls.length} / {MAX_IMAGES} Images
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageFilesSelect}
                  className="hidden"
                />

                {form.imageUrls.length > 0 ? (
                  <div className="p-3.5 rounded-2xl border border-zinc-200 bg-zinc-50/60 space-y-3">
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                      {form.imageUrls.map((url, idx) => (
                        <div
                          key={`${idx}-${url.slice(0, 24)}`}
                          className={`group relative aspect-square rounded-xl overflow-hidden border bg-white ${
                            idx === 0
                              ? 'border-emerald-600 ring-2 ring-emerald-600/20'
                              : 'border-zinc-200'
                          }`}
                        >
                          <img
                            src={url}
                            alt={`Product photo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />

                          {idx === 0 ? (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-semibold leading-none">
                              Cover
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetCoverImage(idx)}
                              title="Set as Cover Photo"
                              className="absolute top-1.5 left-1.5 w-6 h-6 rounded-md bg-zinc-900/75 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Star className="w-3 h-3" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveImage(idx)}
                            aria-label={`Remove image ${idx + 1}`}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-zinc-900/75 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      {form.imageUrls.length < MAX_IMAGES && (
                        <button
                          type="button"
                          disabled={uploadingImg}
                          onClick={() => fileInputRef.current?.click()}
                          className="aspect-square rounded-xl border-2 border-dashed border-zinc-300 hover:border-emerald-600 bg-white hover:bg-emerald-50/40 flex flex-col items-center justify-center gap-1 text-zinc-600 hover:text-emerald-800 transition-colors cursor-pointer"
                        >
                          {uploadingImg ? (
                            <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
                          ) : (
                            <Plus className="w-5 h-5" />
                          )}
                          <span className="text-[11px] font-semibold">
                            {uploadingImg ? 'Adding...' : 'Add Photo'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span>
                        {uploadHint ||
                          (form.imageUrls.length >= MAX_IMAGES
                            ? 'Maximum 5 images uploaded. Click star on any image to make it Cover.'
                            : `You can upload ${MAX_IMAGES - form.imageUrls.length} more photo${
                                MAX_IMAGES - form.imageUrls.length === 1 ? '' : 's'
                              }. First image is Cover.`)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingImg}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full p-6 rounded-2xl border-2 border-dashed border-zinc-300 hover:border-emerald-600 bg-zinc-50/70 hover:bg-emerald-50/40 transition-colors flex flex-col items-center justify-center text-center cursor-pointer"
                  >
                    {uploadingImg ? (
                      <Loader2 className="w-7 h-7 text-emerald-700 animate-spin mb-2" />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2.5">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                    )}
                    <p className="text-sm font-semibold text-zinc-900">
                      {uploadingImg
                        ? 'Optimizing photos...'
                        : `Click to Upload Product Photos (Up to ${MAX_IMAGES} Images)`}
                    </p>
                    <p className="text-xs text-zinc-500 mt-1">
                      Select 1 to 5 images from Laptop, PC, or Mobile Gallery / Camera (JPG, PNG, WebP)
                    </p>
                  </button>
                )}
              </div>

              {/* Product Name & Category (with inline + Add New Category) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Organic Sona Masoori Rice"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-zinc-700">
                      Category
                    </label>
                    <button
                      type="button"
                      onClick={() => setAddingCategoryInline((v) => !v)}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      {addingCategoryInline ? 'Close' : '+ Add New Category'}
                    </button>
                  </div>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Inline Quick Add Category Bar */}
              {addingCategoryInline && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                  <input
                    type="text"
                    minLength={2}
                    maxLength={60}
                    value={inlineCategoryName}
                    onChange={(e) => setInlineCategoryName(e.target.value)}
                    placeholder="New category name (e.g. Spices & Masalas)"
                    className="flex-1 px-3 py-2 min-h-[40px] text-xs bg-white border border-emerald-200 rounded-lg focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                  <button
                    type="button"
                    disabled={savingInlineCategory}
                    onClick={handleQuickAddCategory}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {savingInlineCategory ? 'Adding...' : 'Save & Select'}
                  </button>
                </div>
              )}

              {/* Target Society Selector (Required — Product is exclusive to this society for logged-in members) */}
              <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-950">
                  <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                  Select Society (Target Society for this Product) *
                </label>
                {sortedSocieties.length === 0 ? (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    No societies found yet. Please add a society in &ldquo;Sites &amp; Societies&rdquo; first before listing a product.
                  </p>
                ) : (
                  <>
                    <select
                      required
                      value={form.societyId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const soc = societyMap.get(nextId);
                        setForm({
                          ...form,
                          societyId: nextId,
                          societyName: soc?.name || '',
                        });
                      }}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-medium bg-white border border-emerald-300 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                    >
                      <option value="">-- Choose Society --</option>
                      {sortedSocieties.map((soc) => (
                        <option key={soc.societyId} value={soc.societyId}>
                          {soc.name} ({soc.societyCode}) · {soc.city}
                          {!soc.active ? ' [Hidden]' : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-emerald-900/80 leading-relaxed">
                      Only customers registered in this selected society will see and order this product after login. The public home page displays all products.
                    </p>
                  </>
                )}
              </div>

              {/* Veg / Non-Veg Selection */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Food Type (Vegetarian / Non-Vegetarian)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(['VEG', 'NON_VEG'] as DietaryType[]).map((dietOption) => {
                    const selected = form.dietaryType === dietOption;
                    const isNonVeg = dietOption === 'NON_VEG';
                    return (
                      <button
                        key={dietOption}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, dietaryType: dietOption })
                        }
                        className={`flex items-center justify-center gap-2.5 px-4 py-2.5 min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? isNonVeg
                              ? 'border-red-600 bg-red-50 text-red-900'
                              : 'border-emerald-700 bg-emerald-50 text-emerald-950'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                        }`}
                      >
                        <DietaryBadge type={dietOption} size="md" />
                        <span>{isNonVeg ? 'Non-Vegetarian' : 'Vegetarian'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Structured Unit Dropdown + Pack Weight / Quantity */}
              <div className="p-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-800">
                    Unit &amp; Pack Weight / Quantity
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    Pack: {formattedUnitPreview}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 mb-1">
                      Select Unit (g, kg, ml, L, Qty, Pack)
                    </label>
                    <select
                      value={form.unitType}
                      onChange={(e) =>
                        handleUnitTypeChange(e.target.value as ProductUnitType)
                      }
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                    >
                      {PRODUCT_UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 mb-1">
                      Weight / Size ({form.unitType})
                    </label>
                    <input
                      type="number"
                      required
                      step="any"
                      min={0.1}
                      max={10000}
                      value={form.packQuantity}
                      onChange={(e) =>
                        setForm({ ...form, packQuantity: Number(e.target.value) })
                      }
                      placeholder="e.g. 50, 100, 250, 500"
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono bg-white border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                    />
                  </div>
                </div>

                {/* Quick Size Selector Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-zinc-500">
                    Quick Select:
                  </span>
                  {selectedUnitMeta.presets.map((presetVal) => {
                    const active = Number(form.packQuantity) === presetVal;
                    return (
                      <button
                        key={presetVal}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, packQuantity: presetVal })
                        }
                        className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-zinc-700 border-zinc-200 hover:border-emerald-600'
                        }`}
                      >
                        {presetVal} {form.unitType}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pricing & Barcode */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Market Price / MRP (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000}
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Our Bulk Price (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={form.mrp || 100000}
                    value={form.bulkPrice}
                    onChange={(e) =>
                      setForm({ ...form, bulkPrice: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-zinc-700 mb-1">
                    <Barcode className="w-3.5 h-3.5 text-zinc-500" />
                    Barcode / EAN
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={form.barcode || ''}
                    onChange={(e) =>
                      setForm({ ...form, barcode: e.target.value })
                    }
                    placeholder="e.g. 8901058851234"
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              {/* Live Price Comparison Strip */}
              <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-emerald-950 font-medium">
                  Customer Savings Preview:
                </span>
                <span className="font-mono font-bold text-emerald-800 tabular-nums">
                  Save ₹{savingsRs.toLocaleString('en-IN')} per {formattedUnitPreview} ({discountPct}% off MRP)
                </span>
              </div>

              {/* Bulk Stock & Group Target (Max Qty per Flat removed) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Bulk Quantity (Available Stock)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={100000}
                    value={form.availableStock}
                    onChange={(e) =>
                      setForm({ ...form, availableStock: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Min Group Target (Orders)
                  </label>
                  <input
                    type="number"
                    required
                    min={5}
                    max={10000}
                    value={form.minGroupTarget}
                    onChange={(e) =>
                      setForm({ ...form, minGroupTarget: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                  />
                </div>
              </div>

              {/* Short Description (Shown on Product Cards) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Short Description (Shown on Product Card)
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {form.shortDescription.length}/200
                  </span>
                </div>
                <textarea
                  required
                  rows={2}
                  minLength={2}
                  maxLength={200}
                  value={form.shortDescription}
                  onChange={(e) =>
                    setForm({ ...form, shortDescription: e.target.value })
                  }
                  placeholder="e.g. Freshly milled 100% whole wheat, unpolished & chemical-free..."
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="w-4 h-4 accent-emerald-700 rounded"
                  />
                  Product is active in catalog (launches live for the selected society)
                </label>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImg}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {saving
                    ? 'Saving...'
                    : editingProduct
                    ? 'Save Product'
                    : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
