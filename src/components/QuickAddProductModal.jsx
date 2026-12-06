import { useEffect, useState } from 'react';
import { PackagePlus, X } from 'lucide-react';
import { generateId } from '../utils/billing.js';

const UNITS = ['pcs', 'pkt', 'kg', 'g', 'L', 'ml'];
const CATEGORIES = [
  'Staples',
  'Grains & Pulses',
  'Dairy',
  'Snacks',
  'Cooking Oil',
  'Beverages',
  'Personal Care',
  'Vegetables',
  'Household',
  'General'
];

export function QuickAddProductModal({
  open,
  initialBarcode,
  initialProduct,
  onClose,
  onSave
}) {
  const [name, setName] = useState('');
  const [nameTe, setNameTe] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('General');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [stock, setStock] = useState('20');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [isLoose, setIsLoose] = useState(false);
  const [aliases, setAliases] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialProduct) {
      setName(initialProduct.name);
      setNameTe(initialProduct.nameTe ?? '');
      setBarcode(initialProduct.barcode ?? '');
      setCategory(initialProduct.category || 'General');
      setPrice(String(initialProduct.price));
      setCostPrice(initialProduct.costPrice !== undefined ? String(initialProduct.costPrice) : '');
      setUnit(initialProduct.unit);
      setStock(String(initialProduct.stock));
      setLowStockThreshold(String(initialProduct.lowStockThreshold));
      setIsLoose(initialProduct.isLoose);
      setAliases(initialProduct.aliases ?? '');
    } else {
      setName('');
      setNameTe('');
      setBarcode(initialBarcode ?? '');
      setCategory('General');
      setPrice('');
      setCostPrice('');
      setUnit('pcs');
      setStock('20');
      setLowStockThreshold('5');
      setIsLoose(!initialBarcode);
      setAliases('');
    }
  }, [open, initialBarcode, initialProduct]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || Number(price) < 0) return;
    setSaving(true);
    try {
      const prod = {
        id: initialProduct?.id ?? generateId('prod'),
        name: name.trim(),
        nameTe: nameTe.trim() || undefined,
        barcode: barcode.trim() || undefined,
        category,
        price: Number(price) || 0,
        costPrice: costPrice.trim() ? Number(costPrice) : undefined,
        unit,
        stock: Number(stock) || 0,
        lowStockThreshold: Number(lowStockThreshold) || 5,
        isLoose,
        quickFavorite: isLoose,
        aliases: aliases.trim() || undefined,
        updatedAt: Date.now(),
        deleted: false
      };
      await onSave(prod);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-bold text-slate-900">
              {initialProduct
                ? 'Edit Product'
                : initialBarcode
                  ? 'New Barcode Found — Save Item'
                  : 'Add Product'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Item Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Good Day Cashew 100g"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Telugu Name (తెలుగు పేరు)
              </label>
              <input
                type="text"
                value={nameTe}
                onChange={(e) => setNameTe(e.target.value)}
                placeholder="e.g. బిస్కెట్"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Barcode
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan or leave blank"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold text-teal-800 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Purchase Cost (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Unit
            </label>
            <div className="flex flex-wrap gap-2">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    unit === u
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Stock Quantity
              </label>
              <input
                type="number"
                step="0.01"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Low Stock Alert At
              </label>
              <input
                type="number"
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Search Aliases (e.g. biyyam, chawal)
            </label>
            <input
              type="text"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="Comma-separated search words"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <input
              type="checkbox"
              checked={isLoose}
              onChange={(e) => setIsLoose(e.target.checked)}
              className="h-4 w-4 rounded accent-teal-700"
            />
            <span className="text-sm font-medium text-slate-800">
              Pin in Quick Loose & Daily Grid on Billing Screen
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save & Add'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
