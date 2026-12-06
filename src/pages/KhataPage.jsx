import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, IndianRupee, MessageCircle, Plus, Search, User } from 'lucide-react';
import { db, recordKhataPaymentLocal, saveCustomerLocal } from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import { formatRupees, formatWhatsAppKhataReminder, generateId } from '../utils/billing.js';

export function KhataPage({ settings, t }) {
  const customers = useLiveQuery(() => db.customers.toArray(), [], []);
  const payments = useLiveQuery(
    () => db.khataPayments.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [search, setSearch] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBalance, setNewBalance] = useState('');
  const [payingCustomer, setPayingCustomer] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('cash');
  const [waFeedback, setWaFeedback] = useState(null);

  const activeCustomers = useMemo(
    () =>
      customers
        .filter((c) => !c.deleted)
        .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)),
    [customers]
  );

  const totalPending = useMemo(
    () => activeCustomers.reduce((sum, c) => sum + Math.max(0, c.balance), 0),
    [activeCustomers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeCustomers;
    return activeCustomers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [activeCustomers, search]);

  const handleAddCustomer = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await saveCustomerLocal({
      id: generateId('cust'),
      name: newName.trim(),
      phone: newPhone.trim(),
      balance: Number(newBalance) || 0,
      updatedAt: Date.now()
    });
    void syncEngine.syncNow();
    setNewName('');
    setNewPhone('');
    setNewBalance('');
    setNewOpen(false);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!payingCustomer) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    await recordKhataPaymentLocal({
      id: generateId('kpay'),
      customerId: payingCustomer.id,
      amount: amt,
      mode: payMode,
      deviceId: settings.deviceId,
      createdAt: Date.now()
    });
    void syncEngine.syncNow();
    setPayingCustomer(null);
    setPayAmount('');
  };

  const sendReminder = async (cust) => {
    const res = await deliverWhatsAppMessage({
      phone: cust.phone,
      message: formatWhatsAppKhataReminder(cust, settings),
      settings
    });
    if (res.method === 'api' || !res.ok) {
      setWaFeedback(
        res.ok ? `Reminder sent directly to ${cust.name} (${res.to})!` : res.error
      );
      setTimeout(() => setWaFeedback(null), 3500);
    }
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-700 p-5 text-white shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-100">
            {t.totalPendingUdhaar}
          </p>
          <p className="mt-1 text-3xl font-extrabold">{formatRupees(totalPending)}</p>
          <p className="mt-0.5 text-xs text-teal-100">{activeCustomers.length} regular customers</p>
        </div>
        <button
          type="button"
          onClick={() => setNewOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-teal-800 shadow-xs hover:bg-teal-50"
        >
          <Plus className="h-4 w-4" />
          {t.newCustomer}
        </button>
      </div>

      {newOpen && (
        <form
          onSubmit={handleAddCustomer}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-teal-200 bg-white p-4 shadow-xs sm:grid-cols-4"
        >
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Customer Name *"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="Mobile Number"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="0"
            value={newBalance}
            onChange={(e) => setNewBalance(e.target.value)}
            placeholder="Opening Udhaar (₹)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800"
          >
            Save Customer
          </button>
        </form>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer by name or mobile..."
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none"
        />
      </div>

      {waFeedback && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-900">
          {waFeedback}
        </div>
      )}

      <div className="space-y-2.5">
        {filtered.map((cust) => (
          <div
            key={cust.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">{cust.name}</h3>
                <p className="text-xs text-slate-500">{cust.phone || 'No mobile added'}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-2 text-right">
                <p className="text-[11px] font-semibold uppercase text-slate-400">Balance</p>
                <p
                  className={`text-lg font-extrabold ${
                    cust.balance > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatRupees(cust.balance)}
                </p>
              </div>

              {cust.balance > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPayingCustomer(cust);
                      setPayAmount(String(cust.balance));
                    }}
                    className="flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800"
                  >
                    <IndianRupee className="h-3.5 w-3.5" />
                    {t.receivePayment}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendReminder(cust)}
                    className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {t.sendReminder}
                  </button>
                </>
              )}
            </div>
          </div>
        ))}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              No Khata customers yet. Add one above or select Udhaar during Checkout.
            </p>
          </div>
        )}
      </div>

      {payments.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-800">Recent Khata Collections</h3>
          <div className="mt-2 space-y-1.5">
            {payments.slice(0, 8).map((pay) => {
              const cust = customers.find((c) => c.id === pay.customerId);
              return (
                <div
                  key={pay.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-700">
                    {cust?.name ?? 'Customer'} • {pay.mode.toUpperCase()}
                  </span>
                  <span className="font-bold text-emerald-700">+{formatRupees(pay.amount)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {payingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-slate-900">
              Receive Udhaar — {payingCustomer.name}
            </h3>
            <p className="text-xs text-slate-500">
              Pending balance: {formatRupees(payingCustomer.balance)}
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Amount Paid (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                max={payingCustomer.balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-lg font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {['cash', 'upi'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMode(m)}
                  className={`rounded-xl border py-2 text-xs font-bold uppercase ${
                    payMode === m
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
