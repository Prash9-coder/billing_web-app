import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Eye, MessageCircle, Receipt, Search, User } from 'lucide-react';
import { BillReceiptModal } from '../components/BillReceiptModal.jsx';
import { VoiceInput } from '../components/VoiceInput.jsx';
import { db, voidBillLocal } from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import { formatRupees, formatWhatsAppBillText, isSameDay } from '../utils/billing.js';

export function BillHistoryPage({ settings, t, ownerUnlocked = true, onRequestUnlock }) {
  const bills = useLiveQuery(() => db.bills.orderBy('createdAt').reverse().toArray(), [], []);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all'); // 'all' | 'today' | custom YYYY-MM-DD
  const [selectedBill, setSelectedBill] = useState(null);
  const [waNotice, setWaNotice] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return bills.filter((b) => {
      if (modeFilter === 'voided' && b.status !== 'voided') return false;
      if (modeFilter !== 'all' && modeFilter !== 'voided' && b.paymentMode !== modeFilter) {
        return false;
      }
      if (dateFilter === 'today' && !isSameDay(b.createdAt, now)) return false;
      if (dateFilter !== 'all' && dateFilter !== 'today') {
        const billDay = new Date(b.createdAt).toISOString().slice(0, 10);
        if (billDay !== dateFilter) return false;
      }
      if (!q) return true;
      const itemsHay = b.items.map((i) => i.name).join(' ');
      const hay = `${b.billNumber} ${b.customerName ?? ''} ${b.customerPhone ?? ''} ${b.deviceName} ${itemsHay}`.toLowerCase();
      return hay.includes(q);
    });
  }, [bills, search, modeFilter, dateFilter]);

  const filteredTotal = useMemo(
    () => filtered.filter((b) => b.status === 'completed').reduce((s, b) => s + b.total, 0),
    [filtered]
  );

  const handleQuickWhatsApp = async (e, bill) => {
    e.stopPropagation();
    const res = await deliverWhatsAppMessage({
      phone: bill.customerPhone || '',
      message: formatWhatsAppBillText(bill, settings),
      settings,
      billNumber: bill.billNumber,
      total: bill.total
    });
    if (res.method === 'api' || !res.ok) {
      setWaNotice(res.ok ? `Sent #${bill.billNumber} to ${res.to}` : res.error);
      setTimeout(() => setWaNotice(null), 3500);
    }
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Receipt className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">{t.billHistory}</h1>
            <p className="text-xs text-slate-500">
              {filtered.length} bills • Completed Total {formatRupees(filteredTotal)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDateFilter(dateFilter === 'today' ? 'all' : 'today')}
            className={`rounded-xl px-3 py-2 text-xs font-bold ${
              dateFilter === 'today'
                ? 'bg-teal-700 text-white'
                : 'border border-slate-300 bg-white text-slate-700'
            }`}
          >
            Today Only
          </button>
          <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            <input
              type="date"
              value={dateFilter !== 'all' && dateFilter !== 'today' ? dateFilter : ''}
              onChange={(e) => setDateFilter(e.target.value || 'all')}
              className="text-xs font-semibold focus:outline-none"
            />
          </div>
          {dateFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setDateFilter('all')}
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              All Dates
            </button>
          )}
        </div>
      </div>

      {waNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-900">
          {waNotice}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <VoiceInput
            type="text"
            voiceKind="search"
            voiceLang={settings.language === 'te' ? 'te-IN' : 'en-IN'}
            voiceLabel="Search Bills"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Customer Name, Phone, Bill #, or Item..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'cash', label: 'Cash' },
            { id: 'upi', label: 'UPI' },
            { id: 'split', label: 'Split' },
            { id: 'udhaar', label: 'Udhaar' },
            { id: 'voided', label: 'Cancelled' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModeFilter(tab.id)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                modeFilter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {filtered.map((bill) => (
          <div
            key={bill.id}
            onClick={() => setSelectedBill(bill)}
            className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-xs transition hover:border-teal-400 ${
              bill.status === 'voided'
                ? 'border-rose-200 bg-rose-50/50 opacity-80'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="min-w-[200px] flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold text-slate-900">#{bill.billNumber}</span>
                {bill.customerName && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-900">
                    <User className="h-3 w-3" />
                    {bill.customerName}
                  </span>
                )}
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  {bill.deviceName}
                </span>
                <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                  {bill.paymentMode}
                </span>
                {bill.status === 'voided' && (
                  <span className="rounded-md bg-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                    {t.voided}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {new Date(bill.createdAt).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short'
                })}{' '}
                • {bill.items.map((i) => `${i.name} (${i.qty})`).slice(0, 3).join(', ')}
                {bill.items.length > 3 ? ` +${bill.items.length - 3} more` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold text-slate-900">
                {formatRupees(bill.total)}
              </span>
              <button
                type="button"
                onClick={(e) => void handleQuickWhatsApp(e, bill)}
                className="rounded-xl border border-emerald-200 bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100"
                title={t.shareWhatsapp}
              >
                <MessageCircle className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedBill(bill);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 hover:bg-slate-100"
                title="View Receipt"
              >
                <Eye className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Receipt className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">No bills found for this filter.</p>
          </div>
        )}
      </div>

      <BillReceiptModal
        bill={selectedBill}
        settings={settings}
        t={t}
        ownerUnlocked={ownerUnlocked}
        onRequestUnlock={onRequestUnlock}
        onClose={() => setSelectedBill(null)}
        onVoidBill={async (billId) => {
          await voidBillLocal(billId);
          void syncEngine.syncNow();
          setSelectedBill(null);
        }}
      />
    </div>
  );
}
