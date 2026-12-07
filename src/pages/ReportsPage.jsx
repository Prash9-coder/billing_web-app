import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Ban,
  CalendarRange,
  CheckCircle2,
  Coins,
  Download,
  Lock,
  MessageCircle,
  Moon,
  Plus,
  Receipt,
  Sun,
  Trash2,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { VoiceInput } from '../components/VoiceInput.jsx';
import {
  db,
  deleteExpenseLocal,
  saveExpenseLocal,
  saveGallaClosingLocal,
  saveSettingsLocal,
  voidBillLocal
} from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  billsToCsv,
  formatRupees,
  formatWhatsAppBillText,
  generateId,
  getExpiryStatus,
  getRushPeriod,
  isSameDay,
  roundCurrency
} from '../utils/billing.js';

const EXPENSE_CATEGORIES = [
  'Stock Purchase',
  'Milk / Dairy Van',
  'Transport',
  'Electricity / Rent',
  'Staff / Tea',
  'Other'
];

const NOTE_DENOMS = [500, 200, 100, 50, 20, 10];

export function ReportsPage({ settings, t, ownerUnlocked = true, onRequestUnlock }) {
  const bills = useLiveQuery(() => db.bills.orderBy('createdAt').reverse().toArray(), [], []);
  const expenses = useLiveQuery(() => db.expenses.orderBy('createdAt').reverse().toArray(), [], []);
  const khataPayments = useLiveQuery(() => db.khataPayments.toArray(), [], []);
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const gallaClosings = useLiveQuery(
    () => db.gallaClosings.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [subTab, setSubTab] = useState('today');
  const [waNotice, setWaNotice] = useState(null);

  // Expenses form
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Stock Purchase');
  const [expAmount, setExpAmount] = useState('');
  const [expMode, setExpMode] = useState('cash');

  // Galla state
  const [openingCashInput, setOpeningCashInput] = useState(() => String(settings.openingCash || 0));
  const [noteCounts, setNoteCounts] = useState({ 500: '', 200: '', 100: '', 50: '', 20: '', 10: '' });
  const [coinsInput, setCoinsInput] = useState('');
  const [gallaSavedMsg, setGallaSavedMsg] = useState(null);

  // Date range state
  const todayIso = new Date().toISOString().slice(0, 10);
  const monthStartIso = `${todayIso.slice(0, 7)}-01`;
  const [fromDate, setFromDate] = useState(monthStartIso);
  const [toDate, setToDate] = useState(todayIso);

  const activeExpenses = useMemo(() => expenses.filter((e) => !e.deleted), [expenses]);

  const expiringProducts = useMemo(
    () =>
      products.filter((p) => {
        if (p.deleted) return false;
        const exp = getExpiryStatus(p.expiryDate);
        return exp && (exp.status === 'expired' || exp.status === 'soon');
      }),
    [products]
  );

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

    const todayExpenses = activeExpenses.filter((e) => isSameDay(e.createdAt, now));
    const cashExpensesToday = todayExpenses
      .filter((e) => e.paymentMode === 'cash')
      .reduce((s, e) => s + e.amount, 0);
    const totalExpensesToday = todayExpenses.reduce((s, e) => s + e.amount, 0);

    const cashKhataToday = khataPayments
      .filter((k) => isSameDay(k.createdAt, now) && k.mode === 'cash')
      .reduce((s, k) => s + k.amount, 0);

    const topItems = Array.from(itemStats.values())
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 5);

    return {
      billCount: todayCompleted.length,
      total: roundCurrency(total),
      cash: roundCurrency(cash),
      upi: roundCurrency(upi),
      udhaar: roundCurrency(udhaar),
      morningTotal: roundCurrency(morningTotal),
      morningBills,
      eveningTotal: roundCurrency(eveningTotal),
      eveningBills,
      estProfit: roundCurrency(estProfit),
      cashExpensesToday: roundCurrency(cashExpensesToday),
      totalExpensesToday: roundCurrency(totalExpensesToday),
      cashKhataToday: roundCurrency(cashKhataToday),
      topItems
    };
  }, [bills, activeExpenses, khataPayments]);

  const rangeStats = useMemo(() => {
    const startMs = Date.parse(`${fromDate}T00:00:00`) || 0;
    const endMs = Date.parse(`${toDate}T23:59:59.999`) || Date.now();
    const matchedBills = bills.filter(
      (b) => b.status === 'completed' && b.createdAt >= startMs && b.createdAt <= endMs
    );
    const matchedExpenses = activeExpenses.filter(
      (e) => e.createdAt >= startMs && e.createdAt <= endMs
    );

    let sales = 0;
    let cash = 0;
    let upi = 0;
    let udhaar = 0;
    let profit = 0;
    const itemsMap = new Map();

    for (const b of matchedBills) {
      sales += b.total;
      cash += b.cashPaid;
      upi += b.upiPaid;
      udhaar += b.udhaarAmount;
      for (const it of b.items) {
        if (it.costPrice !== undefined) {
          profit += (it.unitPrice - it.costPrice) * it.qty;
        }
        const cur = itemsMap.get(it.productId) ?? { name: it.name, qty: 0, sales: 0 };
        cur.qty += it.qty;
        cur.sales += it.lineTotal;
        itemsMap.set(it.productId, cur);
      }
    }
    const expTotal = matchedExpenses.reduce((s, e) => s + e.amount, 0);

    return {
      bills: matchedBills,
      billCount: matchedBills.length,
      sales: roundCurrency(sales),
      cash: roundCurrency(cash),
      upi: roundCurrency(upi),
      udhaar: roundCurrency(udhaar),
      expenses: roundCurrency(expTotal),
      profit: roundCurrency(profit),
      topItems: Array.from(itemsMap.values())
        .sort((a, b) => b.sales - a.sales)
        .slice(0, 8)
    };
  }, [bills, activeExpenses, fromDate, toDate]);

  const openingCashNum = Number(openingCashInput) || 0;
  const expectedGallaCash = roundCurrency(
    openingCashNum + summary.cash + summary.cashKhataToday - summary.cashExpensesToday
  );
  const countedNotesTotal = NOTE_DENOMS.reduce(
    (sum, d) => sum + d * (Number(noteCounts[d]) || 0),
    0
  );
  const countedCashTotal = roundCurrency(countedNotesTotal + (Number(coinsInput) || 0));
  const gallaDiff = roundCurrency(countedCashTotal - expectedGallaCash);

  const handleWhatsAppResend = async (bill) => {
    const res = await deliverWhatsAppMessage({
      phone: bill.customerPhone || '',
      message: formatWhatsAppBillText(bill, settings),
      settings,
      billNumber: bill.billNumber,
      total: bill.total
    });
    if (res.method === 'api' || !res.ok) {
      setWaNotice(res.ok ? `Sent bill #${bill.billNumber} to ${res.to}` : res.error);
      setTimeout(() => setWaNotice(null), 3500);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    await saveExpenseLocal({
      id: generateId('exp'),
      title: expTitle.trim(),
      category: expCategory,
      amount: amt,
      paymentMode: expMode,
      deviceId: settings.deviceId,
      deviceName: settings.deviceName,
      createdAt: Date.now()
    });
    void syncEngine.syncNow();
    setExpTitle('');
    setExpAmount('');
  };

  const handleSaveGallaClosing = async () => {
    await saveSettingsLocal({ ...settings, openingCash: openingCashNum }, false);
    await saveGallaClosingLocal({
      id: generateId('galla'),
      dateKey: todayIso,
      openingCash: openingCashNum,
      cashSales: summary.cash,
      cashKhata: summary.cashKhataToday,
      cashExpenses: summary.cashExpensesToday,
      expectedCash: expectedGallaCash,
      countedCash: countedCashTotal,
      diff: gallaDiff,
      createdAt: Date.now()
    });
    setGallaSavedMsg('Day Galla tally saved!');
    setTimeout(() => setGallaSavedMsg(null), 2500);
  };

  const handleExportRangeCsv = () => {
    const csv = billsToCsv(rangeStats.bills);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalyani-sales-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        {[
          { id: 'today', label: t.todaySales, icon: TrendingUp },
          { id: 'expenses', label: t.expensesTab, icon: Wallet },
          { id: 'galla', label: t.gallaTab, icon: Coins },
          { id: 'range', label: t.rangeTab, icon: CalendarRange }
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`flex flex-1 min-w-[120px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
              subTab === id ? 'bg-teal-700 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {waNotice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-900">
          {waNotice}
        </div>
      )}

      {subTab === 'today' && (
        <div className="space-y-4">
          {expiringProducts.length > 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-extrabold">
                  {expiringProducts.length} items expired or expiring within 5 days:
                </p>
                <p className="mt-0.5 text-amber-900">
                  {expiringProducts
                    .slice(0, 5)
                    .map((p) => `${p.name} (${p.expiryDate})`)
                    .join(', ')}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2 rounded-2xl bg-slate-900 p-4 text-white shadow-sm sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-300">
                <TrendingUp className="h-4 w-4" />
                <span>{t.todaySales}</span>
              </div>
              <p className="mt-1 text-2xl font-extrabold">{formatRupees(summary.total)}</p>
              <p className="text-xs text-slate-400">
                {summary.billCount} {t.billsCount}
                {ownerUnlocked ? ` • ${t.estProfit}: ${formatRupees(summary.estProfit)}` : ''}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-slate-500">{t.cashTotal}</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700">
                {formatRupees(summary.cash)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-slate-500">{t.upiTotal}</p>
              <p className="mt-1 text-xl font-extrabold text-indigo-700">
                {formatRupees(summary.upi)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-slate-500">{t.udhaarTotal}</p>
              <p className="mt-1 text-xl font-extrabold text-rose-600">
                {formatRupees(summary.udhaar)}
              </p>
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
                      <span className="text-sm font-extrabold text-slate-900">
                        #{bill.billNumber}
                      </span>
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
                      onClick={() => void handleWhatsAppResend(bill)}
                      className="rounded-lg border border-emerald-200 bg-white p-1.5 text-emerald-700 hover:bg-emerald-50"
                      title={t.shareWhatsapp}
                    >
                      <MessageCircle className="h-4 w-4" />
                    </button>
                    {bill.status === 'completed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!ownerUnlocked) {
                            onRequestUnlock?.();
                            return;
                          }
                          await voidBillLocal(bill.id);
                          void syncEngine.syncNow();
                        }}
                        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                        title={ownerUnlocked ? t.voidBill : t.ownerLockedMsg}
                      >
                        {ownerUnlocked ? <Ban className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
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
      )}

      {subTab === 'expenses' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddExpense}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <h2 className="text-base font-extrabold text-slate-900">
              Add Shop Expense / Wholesale Payout (Kharchu)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <VoiceInput
                wrapperClassName="sm:col-span-2"
                type="text"
                voiceKind="title"
                voiceLabel="Expense Description"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="e.g. Milk Van / Rice Wholesale *"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Expense Amount"
                compact
                step="0.01"
                min="1"
                required
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="Amount (₹) *"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {['cash', 'upi'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setExpMode(m)}
                    className={`rounded-xl border px-4 py-1.5 text-xs font-bold uppercase ${
                      expMode === m
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Paid via {m}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-teal-800"
              >
                <Plus className="h-4 w-4" />
                Save Expense
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Today Expenses: {formatRupees(summary.totalExpensesToday)} (Cash:{' '}
                {formatRupees(summary.cashExpensesToday)})
              </h3>
            </div>
            <div className="mt-3 space-y-2">
              {activeExpenses.slice(0, 40).map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{exp.title}</p>
                    <p className="text-xs text-slate-500">
                      {exp.category} • {exp.paymentMode.toUpperCase()} •{' '}
                      {new Date(exp.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'short',
                        timeStyle: 'short'
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-rose-700">
                      -{formatRupees(exp.amount)}
                    </span>
                    {ownerUnlocked && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteExpenseLocal(exp.id);
                          void syncEngine.syncNow();
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {activeExpenses.length === 0 && (
                <p className="py-5 text-center text-xs text-slate-500">No expenses logged yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'galla' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-slate-900">
              Expected Cash in Galla (Today)
            </h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Morning Opening Cash Float (₹)
              </label>
              <VoiceInput
                type="number"
                voiceKind="number"
                voiceLabel="Opening Cash Float"
                min="0"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-bold"
              />
            </div>

            <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-sm">
              <div className="flex justify-between">
                <span>Opening Cash</span>
                <span className="font-bold">{formatRupees(openingCashNum)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>+ Today Cash Sales</span>
                <span className="font-bold">{formatRupees(summary.cash)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>+ Today Cash Khata Collections</span>
                <span className="font-bold">{formatRupees(summary.cashKhataToday)}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>- Today Cash Expenses</span>
                <span className="font-bold">-{formatRupees(summary.cashExpensesToday)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                <span>Expected Cash in Box</span>
                <span className="text-teal-700">{formatRupees(expectedGallaCash)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-slate-900">Count Notes in Cash Drawer</h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {NOTE_DENOMS.map((denom) => (
                <div key={denom} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <label className="block text-xs font-bold text-slate-600">₹{denom} notes</label>
                  <VoiceInput
                    wrapperClassName="mt-1"
                    type="number"
                    voiceKind="number"
                    voiceLabel={`₹${denom} note count`}
                    compact
                    min="0"
                    value={noteCounts[denom]}
                    onChange={(e) => setNoteCounts({ ...noteCounts, [denom]: e.target.value })}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold"
                  />
                </div>
              ))}
              <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:col-span-3">
                <label className="block text-xs font-bold text-slate-600">Coins / Loose (₹)</label>
                <VoiceInput
                  wrapperClassName="mt-1"
                  type="number"
                  voiceKind="number"
                  voiceLabel="Coins Amount"
                  compact
                  min="0"
                  value={coinsInput}
                  onChange={(e) => setCoinsInput(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold"
                />
              </div>
            </div>

            <div
              className={`rounded-xl p-3.5 text-sm font-extrabold ${
                gallaDiff === 0
                  ? 'bg-emerald-100 text-emerald-950'
                  : gallaDiff > 0
                    ? 'bg-teal-100 text-teal-950'
                    : 'bg-rose-100 text-rose-950'
              }`}
            >
              <div className="flex justify-between">
                <span>Counted Total: {formatRupees(countedCashTotal)}</span>
                <span>
                  {gallaDiff === 0
                    ? 'Exact Match ✓'
                    : gallaDiff > 0
                      ? `Extra +${formatRupees(gallaDiff)}`
                      : `Short ${formatRupees(Math.abs(gallaDiff))}`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveGallaClosing}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-extrabold text-white hover:bg-teal-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              Save Day Galla Tally
            </button>
            {gallaSavedMsg && (
              <p className="text-center text-xs font-bold text-emerald-700">{gallaSavedMsg}</p>
            )}

            {gallaClosings.length > 0 && (
              <div className="pt-2 space-y-1">
                <p className="text-xs font-bold text-slate-500">Recent Closings</p>
                {gallaClosings.slice(0, 4).map((g) => (
                  <div
                    key={g.id}
                    className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                  >
                    <span>{g.dateKey}</span>
                    <span className="font-bold">
                      Counted {formatRupees(g.countedCash)} (Diff {formatRupees(g.diff)})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'range' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
                  setFromDate(d);
                  setToDate(todayIso);
                }}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => {
                  setFromDate(monthStartIso);
                  setToDate(todayIso);
                }}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                This Month
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportRangeCsv}
              className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-teal-800"
            >
              <Download className="h-4 w-4" />
              Export Sales CSV ({rangeStats.billCount})
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-2xl bg-slate-900 p-4 text-white">
              <p className="text-xs text-teal-300">Total Sales</p>
              <p className="mt-1 text-xl font-extrabold">{formatRupees(rangeStats.sales)}</p>
              <p className="text-[11px] text-slate-400">{rangeStats.billCount} bills</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Cash</p>
              <p className="mt-1 text-lg font-extrabold text-emerald-700">
                {formatRupees(rangeStats.cash)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">UPI</p>
              <p className="mt-1 text-lg font-extrabold text-indigo-700">
                {formatRupees(rangeStats.upi)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Expenses</p>
              <p className="mt-1 text-lg font-extrabold text-rose-700">
                {formatRupees(rangeStats.expenses)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Est. Profit</p>
              <p className="mt-1 text-lg font-extrabold text-teal-700">
                {ownerUnlocked ? formatRupees(rangeStats.profit) : 'Locked 🔒'}
              </p>
            </div>
          </div>

          {rangeStats.topItems.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Top Items in Selected Period</h3>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {rangeStats.topItems.map((it) => (
                  <div
                    key={it.name}
                    className="flex justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">{it.name}</span>
                    <span className="font-bold text-teal-700">
                      {it.qty} sold • {formatRupees(it.sales)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
