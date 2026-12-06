import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, MessageCircle, Moon, Receipt, Sun, TrendingUp } from 'lucide-react';
import { db, voidBillLocal } from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { formatRupees, formatWhatsAppBillText, getRushPeriod, isSameDay } from '../utils/billing.js';

export function ReportsPage({ settings, t }) {
  const bills = useLiveQuery(() => db.bills.orderBy('createdAt').reverse().toArray(), [], []);

  const summary = useMemo(() => {
    const now = Date.now();
    const todayCompleted = bills.filter(
      (b) => b.status === 'completed' && isSameDay(b.createdAt, now)
    );

    let total = 0;
    let cash = 0;
    let upi = 0;
    let udhaar = 0;
    let morningTotal = 0;
    let morningBills = 0;
    let eveningTotal = 0;
    let eveningBills = 0;
    let estProfit = 0;
    const itemStats = new Map();

    for (const bill of todayCompleted) {
      total += bill.total;
      cash += bill.cashPaid;
      upi += bill.upiPaid;
      udhaar += bill.udhaarAmount;

      const rush = getRushPeriod(bill.createdAt);
      if (rush === 'morning') {
        morningTotal += bill.total;
        morningBills += 1;
      } else if (rush === 'evening') {
        eveningTotal += bill.total;
        eveningBills += 1;
      }

      for (const item of bill.items) {
        if (item.costPrice !== undefined) {
          estProfit += (item.unitPrice - item.costPrice) * item.qty;
        }
        const cur = itemStats.get(item.productId) ?? { name: item.name, qty: 0, sales: 0 };
        cur.qty += item.qty;
        cur.sales += item.lineTotal;
        itemStats.set(item.productId, cur);
      }
    }

    const topItems = Array.from(itemStats.values())
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 5);

    return {
      billCount: todayCompleted.length,
      total,
      cash,
      upi,
      udhaar,
      morningTotal,
      morningBills,
      eveningTotal,
      eveningBills,
      estProfit,
      topItems
    };
  }, [bills]);

  const handleWhatsAppResend = (bill) => {
    const msg = encodeURIComponent(formatWhatsAppBillText(bill, settings));
    const cleanPhone = (bill.customerPhone ?? '').replace(/\D/g, '');
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${msg}`
      : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 rounded-2xl bg-slate-900 p-4 text-white shadow-sm sm:col-span-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-300">
            <TrendingUp className="h-4 w-4" />
            <span>{t.todaySales}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold">{formatRupees(summary.total)}</p>
          <p className="text-xs text-slate-400">
            {summary.billCount} {t.billsCount} • {t.estProfit}: {formatRupees(summary.estProfit)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">{t.cashTotal}</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{formatRupees(summary.cash)}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">{t.upiTotal}</p>
          <p className="mt-1 text-xl font-extrabold text-indigo-700">{formatRupees(summary.upi)}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">{t.udhaarTotal}</p>
          <p className="mt-1 text-xl font-extrabold text-rose-600">{formatRupees(summary.udhaar)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-100 p-2.5 text-amber-700">
              <Sun className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-900">{t.morningRush}</p>
              <p className="text-xs text-amber-700">
                {summary.morningBills} {t.billsCount}
              </p>
            </div>
          </div>
          <p className="text-xl font-extrabold text-amber-950">
            {formatRupees(summary.morningTotal)}
          </p>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-indigo-100 p-2.5 text-indigo-700">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-indigo-900">{t.eveningRush}</p>
              <p className="text-xs text-indigo-700">
                {summary.eveningBills} {t.billsCount}
              </p>
            </div>
          </div>
          <p className="text-xl font-extrabold text-indigo-950">
            {formatRupees(summary.eveningTotal)}
          </p>
        </div>
      </div>

      {summary.topItems.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Top Fast-Moving Items Today</h2>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {summary.topItems.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">{item.name}</span>
                <span className="font-bold text-teal-700">
                  {item.qty} sold • {formatRupees(item.sales)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold text-slate-900">{t.billHistory}</h2>
        </div>

        <div className="mt-3 space-y-2">
          {bills.slice(0, 40).map((bill) => (
            <div
              key={bill.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                bill.status === 'voided'
                  ? 'border-rose-200 bg-rose-50/50 opacity-75'
                  : 'border-slate-100 bg-slate-50'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">#{bill.billNumber}</span>
                  <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                    {bill.deviceName}
                  </span>
                  <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-teal-800">
                    {bill.paymentMode}
                  </span>
                  {bill.status === 'voided' && (
                    <span className="rounded-md bg-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                      {t.voided}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {new Date(bill.createdAt).toLocaleString('en-IN', {
                    dateStyle: 'short',
                    timeStyle: 'short'
                  })}{' '}
                  • {bill.items.length} items
                  {bill.customerName ? ` • ${bill.customerName}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold text-slate-900">
                  {formatRupees(bill.total)}
                </span>
                <button
                  type="button"
                  onClick={() => handleWhatsAppResend(bill)}
                  className="rounded-lg border border-emerald-200 bg-white p-1.5 text-emerald-700 hover:bg-emerald-50"
                  title={t.shareWhatsapp}
                >
                  <MessageCircle className="h-4 w-4" />
                </button>
                {bill.status === 'completed' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await voidBillLocal(bill.id);
                      void syncEngine.syncNow();
                    }}
                    className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                    title={t.voidBill}
                  >
                    <Ban className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}

          {bills.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">No bills recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
