import { useState } from 'react';
import { IndianRupee, X } from 'lucide-react';
import { VoiceInput } from './VoiceInput.jsx';

const QUICK_PRICES = [5, 10, 15, 20, 30, 50, 100, 200];

export function MiscItemModal({ open, onClose, onAdd }) {
  const [name, setName] = useState('Loose / General Item');
  const [price, setPrice] = useState('');

  if (!open) return null;

  const submit = (val) => {
    if (!Number.isFinite(val) || val <= 0) return;
    onAdd(name.trim() || 'Loose / General Item', val);
    setPrice('');
    setName('Loose / General Item');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-teal-700">
            <IndianRupee className="h-5 w-5" />
            <h3 className="text-lg font-bold text-slate-900">Quick ₹ Item</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          Add an uncatalogued item immediately during rush hour
        </p>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {QUICK_PRICES.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => submit(amt)}
              className="rounded-xl border border-teal-200 bg-teal-50 py-2.5 text-sm font-extrabold text-teal-800 hover:bg-teal-100 active:scale-95"
            >
              ₹{amt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(Number(price));
          }}
          className="mt-4 space-y-3"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Item Note</label>
            <VoiceInput
              type="text"
              voiceKind="title"
              voiceLabel="Quick Item Note"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Amount (₹)</label>
            <VoiceInput
              type="number"
              voiceKind="number"
              voiceLabel="Quick Item Amount"
              step="0.5"
              min="1"
              autoFocus
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Enter ₹ amount..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-lg font-bold focus:border-teal-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-teal-700 py-3 text-sm font-bold text-white hover:bg-teal-800"
          >
            Add to Bill
          </button>
        </form>
      </div>
    </div>
  );
}
