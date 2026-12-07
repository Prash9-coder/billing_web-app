import { useState } from 'react';
import { Scale, X } from 'lucide-react';
import { formatRupees, roundCurrency, roundStock } from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

const KG_PRESETS = [
  { label: '100g', qty: 0.1 },
  { label: '250g', qty: 0.25 },
  { label: '500g', qty: 0.5 },
  { label: '1 kg', qty: 1 },
  { label: '2 kg', qty: 2 },
  { label: '5 kg', qty: 5 }
];

const LITER_PRESETS = [
  { label: '250ml', qty: 0.25 },
  { label: '500ml', qty: 0.5 },
  { label: '1 L', qty: 1 },
  { label: '2 L', qty: 2 }
];

const PIECE_PRESETS = [
  { label: '1', qty: 1 },
  { label: '2', qty: 2 },
  { label: '4', qty: 4 },
  { label: '6', qty: 6 },
  { label: '10', qty: 10 },
  { label: '12', qty: 12 }
];

export function LooseItemWeightModal({ product, onClose, onConfirm }) {
  const [customQty, setCustomQty] = useState('');
  const [rupeeBudget, setRupeeBudget] = useState('');

  if (!product) return null;

  const presets =
    product.unit === 'kg' ? KG_PRESETS : product.unit === 'L' ? LITER_PRESETS : PIECE_PRESETS;

  const handleQtySubmit = (e) => {
    e.preventDefault();
    const qty = Number(customQty);
    if (!Number.isFinite(qty) || qty <= 0) return;
    onConfirm(product, roundStock(qty));
    setCustomQty('');
    onClose();
  };

  const handleRupeeSubmit = (e) => {
    e.preventDefault();
    const rs = Number(rupeeBudget);
    if (!Number.isFinite(rs) || rs <= 0 || product.price <= 0) return;
    const qty = roundStock(rs / product.price);
    onConfirm(product, qty, roundCurrency(rs));
    setRupeeBudget('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-teal-700">
              <Scale className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wide">Quick Weight / Qty</span>
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{product.name}</h3>
            {product.nameTe && <p className="text-sm text-slate-500">{product.nameTe}</p>}
            <p className="mt-0.5 text-sm font-semibold text-teal-700">
              {formatRupees(product.price)} / {product.unit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                onConfirm(product, p.qty);
                onClose();
              }}
              className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-3 font-bold text-slate-800 transition hover:border-teal-500 hover:bg-teal-50 active:scale-95"
            >
              <span className="text-base">{p.label}</span>
              <span className="text-xs font-semibold text-teal-700">
                {formatRupees(p.qty * product.price)}
              </span>
            </button>
          ))}
        </div>

        <form onSubmit={handleRupeeSubmit} className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <label className="block text-xs font-bold text-amber-900">
            By Rupee Amount (e.g. "₹50 sugar ivvu")
          </label>
          <div className="mt-1.5 flex gap-2">
            <VoiceInput
              wrapperClassName="flex-1"
              type="number"
              voiceKind="number"
              voiceLabel="Rupee Amount"
              step="1"
              min="1"
              value={rupeeBudget}
              onChange={(e) => setRupeeBudget(e.target.value)}
              placeholder="Enter ₹ amount..."
              className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold focus:border-amber-600 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700"
            >
              Add ₹
            </button>
          </div>
        </form>

        <form onSubmit={handleQtySubmit} className="mt-3 flex gap-2">
          <VoiceInput
            wrapperClassName="flex-1"
            type="number"
            voiceKind="number"
            voiceLabel={`Custom ${product.unit}`}
            step="0.01"
            min="0.01"
            value={customQty}
            onChange={(e) => setCustomQty(e.target.value)}
            placeholder={`Custom ${product.unit} (e.g. 1.5)`}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800"
          >
            Add Qty
          </button>
        </form>
      </div>
    </div>
  );
}
