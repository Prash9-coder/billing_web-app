import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PackagePlus, X } from 'lucide-react';
import { hasTeluguScript, resolveBilingualProductNames } from '../utils/bilingualNames.js';
import { generateId } from '../utils/billing.js';
import { startVoiceDictation, subscribeVoiceState } from '../utils/voice.js';
import { VoiceInput } from './VoiceInput.jsx';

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
  ownerUnlocked = true,
  onClose,
  onSave
}) {
  const [name, setName] = useState('');
  const [nameTe, setNameTe] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('General');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [packQty, setPackQty] = useState('');
  const [packPrice, setPackPrice] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [stock, setStock] = useState('20');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [expiryDate, setExpiryDate] = useState('');
  const [isLoose, setIsLoose] = useState(false);
  const [aliases, setAliases] = useState('');
  const [saving, setSaving] = useState(false);
  const [teVoiceListening, setTeVoiceListening] = useState(false);
  const lastAutoPairRef = useRef({ en: '', te: '' });

  useEffect(() => {
    return subscribeVoiceState((s) => {
      setTeVoiceListening(s.activeId === 'quick-add-telugu-dual' && s.status === 'listening');
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    if (initialProduct) {
      setName(initialProduct.name);
      setNameTe(initialProduct.nameTe ?? '');
      lastAutoPairRef.current = {
        en: initialProduct.name ?? '',
        te: initialProduct.nameTe ?? ''
      };
      setBarcode(initialProduct.barcode ?? '');
      setCategory(initialProduct.category || 'General');
      setPrice(String(initialProduct.price));
      setMrp(initialProduct.mrp !== undefined ? String(initialProduct.mrp) : '');
      setCostPrice(initialProduct.costPrice !== undefined ? String(initialProduct.costPrice) : '');
      setPackQty(initialProduct.packQty !== undefined ? String(initialProduct.packQty) : '');
      setPackPrice(initialProduct.packPrice !== undefined ? String(initialProduct.packPrice) : '');
      setUnit(initialProduct.unit);
      setStock(String(initialProduct.stock));
      setLowStockThreshold(String(initialProduct.lowStockThreshold));
      setExpiryDate(initialProduct.expiryDate ?? '');
      setIsLoose(initialProduct.isLoose);
      setAliases(initialProduct.aliases ?? '');
    } else {
      setName('');
      setNameTe('');
      lastAutoPairRef.current = { en: '', te: '' };
      setBarcode(initialBarcode ?? '');
      setCategory('General');
      setPrice('');
      setMrp('');
      setCostPrice('');
      setPackQty('');
      setPackPrice('');
      setUnit('pcs');
      setStock('20');
      setLowStockThreshold('5');
      setExpiryDate('');
      setIsLoose(!initialBarcode);
      setAliases('');
    }
  }, [open, initialBarcode, initialProduct]);

  const handleNameChange = (val) => {
    if (hasTeluguScript(val)) {
      const pair = resolveBilingualProductNames(val);
      setName(pair.nameEn);
      setNameTe(pair.nameTe);
      lastAutoPairRef.current = { en: pair.nameEn, te: pair.nameTe };
      return;
    }
    setName(val);
    if (!nameTe || nameTe === lastAutoPairRef.current.te) {
      const pair = resolveBilingualProductNames(val);
      setNameTe(pair.nameTe);
      lastAutoPairRef.current = { en: val, te: pair.nameTe };
    }
  };

  const handleNameTeChange = (val) => {
    setNameTe(val);
    if (!name || name === lastAutoPairRef.current.en) {
      const pair = resolveBilingualProductNames(val);
      setName(pair.nameEn);
      lastAutoPairRef.current = { en: pair.nameEn, te: val };
    }
  };

  const applyBilingualVoice = (spokenText) => {
    const pair = resolveBilingualProductNames(spokenText);
    setName(pair.nameEn);
    setNameTe(pair.nameTe);
    lastAutoPairRef.current = { en: pair.nameEn, te: pair.nameTe };
  };

  const handleSpeakTeluguDual = () => {
    startVoiceDictation({
      id: 'quick-add-telugu-dual',
      lang: 'te-IN',
      label: 'Product Name (తెలుగు -> EN & తె)',
      onInterim: (spoken) => {
        applyBilingualVoice(spoken);
      },
      onFinal: (spoken) => {
        applyBilingualVoice(spoken);
      }
    });
  };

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
        mrp: mrp.trim() && Number(mrp) > 0 ? Number(mrp) : undefined,
        costPrice: costPrice.trim() ? Number(costPrice) : undefined,
        packQty: packQty.trim() && Number(packQty) > 1 ? Number(packQty) : undefined,
        packPrice: packPrice.trim() && Number(packPrice) > 0 ? Number(packPrice) : undefined,
        unit,
        stock: Number(stock) || 0,
        lowStockThreshold: Number(lowStockThreshold) || 5,
        expiryDate: expiryDate.trim() || undefined,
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
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-3.5">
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
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Item Name *{' '}
                <span className="font-semibold normal-case text-teal-700">
                  (Speak EN or తెలుగు — fills both!)
                </span>
              </label>
              <button
                type="button"
                onClick={handleSpeakTeluguDual}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                  teVoiceListening
                    ? 'animate-pulse bg-rose-600 text-white shadow-xs'
                    : 'border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100'
                }`}
              >
                {teVoiceListening ? (
                  <MicOff className="h-3 w-3" />
                ) : (
                  <Mic className="h-3 w-3" />
                )}
                <span>{teVoiceListening ? 'Listening తెలుగు...' : 'తెలుగులో చెప్పు'}</span>
              </button>
            </div>
            <VoiceInput
              type="text"
              voiceKind="title"
              voiceLabel="Item Name (Auto EN & తెలుగు)"
              required
              autoFocus
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              onVoiceValue={applyBilingualVoice}
              placeholder="e.g. Good Day Cashew 100g or Sugar 1kg"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Telugu Name (తెలుగు పేరు)
              </label>
              <VoiceInput
                type="text"
                voiceKind="telugu"
                voiceLabel="Telugu Name (Auto EN & తెలుగు)"
                value={nameTe}
                onChange={(e) => handleNameTeChange(e.target.value)}
                onVoiceValue={applyBilingualVoice}
                placeholder="Auto-fills or speak తెలుగు..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Barcode
              </label>
              <VoiceInput
                type="text"
                voiceKind="digits"
                voiceLabel="Barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan or leave blank"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Shop Price (₹) *
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Shop Price"
                compact
                step="0.01"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold text-teal-800 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                MRP (₹)
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="MRP"
                compact
                step="0.01"
                min="0"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            {ownerUnlocked && (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Cost (₹)
                </label>
                <VoiceInput
                  type="number"
                  voiceKind="number"
                  voiceLabel="Cost Price"
                  compact
                  step="0.01"
                  min="0"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Bundle / Tray Qty (e.g. 30 eggs)
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Bundle Qty"
                compact
                step="1"
                min="2"
                value={packQty}
                onChange={(e) => setPackQty(e.target.value)}
                placeholder="Optional (e.g. 4 or 30)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Bundle / Tray Price (₹)
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Bundle Price"
                compact
                step="0.01"
                min="0"
                value={packPrice}
                onChange={(e) => setPackPrice(e.target.value)}
                placeholder="e.g. 195"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Stock Qty
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Stock Qty"
                compact
                step="0.01"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Low Alert
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Low Stock Alert"
                compact
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Expiry Date
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2.5 text-xs focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Search Aliases (e.g. biyyam, chawal)
            </label>
            <VoiceInput
              type="text"
              voiceKind="aliases"
              voiceLabel="Search Aliases"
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
