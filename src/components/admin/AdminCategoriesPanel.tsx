import { useState } from 'react';
import {
  AlertCircle,
  Check,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCategoryAdmin,
  deleteCategoryAdmin,
  updateCategoryAdmin,
} from '../../services/bulkService';
import {
  PRODUCT_CATEGORIES,
  type Category,
  type Product,
} from '../../types/models';

interface AdminCategoriesPanelProps {
  categories: Category[];
  products: Product[];
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function AdminCategoriesPanel({
  categories,
  products,
  onNotify,
}: AdminCategoriesPanelProps) {
  const [newName, setNewName] = useState('');
  const [newActive, setNewActive] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const countProductsInCategory = (catName: string) =>
    products.filter(
      (p) => p.category.trim().toLowerCase() === catName.trim().toLowerCase()
    ).length;

  const isDuplicateName = (candidate: string, ignoreId?: string) => {
    const normalized = candidate.trim().toLowerCase();
    if (!normalized) return false;
    const inBuiltIn = PRODUCT_CATEGORIES.some(
      (c) => c.toLowerCase() === normalized
    );
    const inCustom = categories.some(
      (c) => c.categoryId !== ignoreId && c.name.trim().toLowerCase() === normalized
    );
    return inBuiltIn || inCustom;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length < 2) {
      setFormError('Category name must be at least 2 characters.');
      return;
    }
    if (isDuplicateName(trimmed)) {
      setFormError(`Category "${trimmed}" already exists.`);
      return;
    }

    setCreating(true);
    setFormError(null);
    try {
      await createCategoryAdmin(trimmed, newActive);
      setNewName('');
      setNewActive(true);
      onNotify(
        `Added new category "${trimmed}". It is now available in Add Product.`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to create category.'
      );
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.categoryId);
    setEditName(cat.name);
    setEditActive(cat.active);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = async (cat: Category) => {
    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      onNotify('Category name must be at least 2 characters.', 'error');
      return;
    }
    if (isDuplicateName(trimmed, cat.categoryId)) {
      onNotify(`Category "${trimmed}" already exists.`, 'error');
      return;
    }
    setBusyId(cat.categoryId);
    try {
      await updateCategoryAdmin(cat.categoryId, {
        name: trimmed,
        active: editActive,
      });
      setEditingId(null);
      onNotify(`Updated category "${trimmed}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update category.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (cat: Category) => {
    setBusyId(cat.categoryId);
    try {
      await updateCategoryAdmin(cat.categoryId, {
        name: cat.name,
        active: !cat.active,
      });
      onNotify(
        `Category "${cat.name}" is now ${!cat.active ? 'Active' : 'Hidden'}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to toggle category status.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (cat: Category) => {
    setBusyId(cat.categoryId);
    try {
      await deleteCategoryAdmin(cat.categoryId);
      setConfirmDeleteId(null);
      onNotify(`Deleted category "${cat.name}".`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to delete category.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-zinc-950 tracking-tight">
          Add New Category &amp; Category Manager
        </h2>
        <p className="text-xs text-zinc-500 mt-0.5">
          Create custom product categories here — they appear immediately in the Add Product form and customer storefront filters.
        </p>
      </div>

      {/* Add New Category Card */}
      <div className="border border-zinc-200 rounded-2xl bg-white p-5 sm:p-6">
        <div className="flex items-center gap-3 pb-4 mb-4 border-b border-zinc-100">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <FolderPlus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-zinc-950">
              Add New Category
            </h3>
            <p className="text-xs text-zinc-500">
              Example: Spices &amp; Masalas, Dry Fruits &amp; Nuts, Tea &amp; Coffee, Snacks &amp; Beverages, Home Care
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label
                htmlFor="new-category-name"
                className="block text-xs font-semibold text-zinc-700 mb-1"
              >
                Category Name
              </label>
              <input
                id="new-category-name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. Dry Fruits & Nuts"
                className="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-zinc-200 rounded-xl focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
              />
            </div>
            <div className="sm:self-end">
              <button
                type="submit"
                disabled={creating}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {creating ? 'Adding...' : 'Add New Category'}
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={newActive}
              onChange={(e) => setNewActive(e.target.checked)}
              className="w-4 h-4 accent-emerald-700 rounded"
            />
            Show immediately in Add Product &amp; Customer Storefront
          </label>

          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
        </form>
      </div>

      {/* Custom Categories Table */}
      <div className="border border-zinc-200 rounded-2xl bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-zinc-950">
              Custom Categories ({categories.length})
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Categories added by Admin in Firestore. Edit, hide, or delete anytime.
            </p>
          </div>
        </div>

        {categories.length === 0 ? (
          <div className="p-10 text-center">
            <Layers className="w-8 h-8 text-zinc-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-zinc-900">
              No custom categories added yet
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Use the form above to add a new category — it will automatically appear when adding products.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-xs text-zinc-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Category Name</th>
                  <th className="py-3 px-4 font-semibold text-right">Products</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {categories.map((cat) => {
                  const isEditing = editingId === cat.categoryId;
                  const isConfirming = confirmDeleteId === cat.categoryId;
                  const productCount = countProductsInCategory(cat.name);

                  return (
                    <tr key={cat.categoryId} className="hover:bg-zinc-50/70">
                      <td className="py-3.5 px-4">
                        {isEditing ? (
                          <input
                            type="text"
                            minLength={2}
                            maxLength={60}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full max-w-xs px-3 py-1.5 text-sm border border-emerald-600 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-700"
                          />
                        ) : (
                          <span className="font-semibold text-zinc-950">
                            {cat.name}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-right text-xs text-zinc-700 tabular-nums">
                        {productCount}
                      </td>
                      <td className="py-3.5 px-4">
                        {isEditing ? (
                          <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editActive}
                              onChange={(e) => setEditActive(e.target.checked)}
                              className="w-4 h-4 accent-emerald-700 rounded"
                            />
                            Active
                          </label>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === cat.categoryId}
                            onClick={() => handleToggleActive(cat)}
                            className={`text-xs font-semibold cursor-pointer ${
                              cat.active
                                ? 'text-emerald-700 hover:text-emerald-900'
                                : 'text-zinc-400 hover:text-zinc-700'
                            }`}
                          >
                            {cat.active ? 'Active' : 'Hidden'}
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === cat.categoryId}
                              onClick={() => handleSaveEdit(cat)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          </div>
                        ) : isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === cat.categoryId}
                              onClick={() => handleDelete(cat)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium text-zinc-600 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(cat)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(cat.categoryId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Default Built-in Categories */}
      <div className="border border-zinc-200 rounded-2xl bg-white p-5">
        <h3 className="text-sm font-bold text-zinc-950">
          Default Grocery Categories ({PRODUCT_CATEGORIES.length})
        </h3>
        <p className="text-xs text-zinc-500 mt-0.5 mb-4">
          Built-in starter categories always available alongside your custom categories.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PRODUCT_CATEGORIES.map((name) => (
            <div
              key={name}
              className="px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-semibold text-zinc-900">{name}</span>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {countProductsInCategory(name)} SKUs
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
