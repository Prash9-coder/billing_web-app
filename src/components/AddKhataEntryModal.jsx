import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  Package,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { completeBillLocal, saveCustomerLocal } from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  computeLinePricing,
  formatRupees,
  formatWhatsAppBillText,
  generateBillNumber,
  generateId,
  roundCurrency,
  roundStock
} from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

function toLocalDateTimeValue(ts = Date.now()) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeEmptyRow() {
  return {
    rowId: generateId('krow'),
    productId: '',
    name: '',
    qty: '1',
    unit: 'pcs',
    unitPrice: '',
    mrp: 0,
    packQty: 0,
    packPrice: 0
  };
}

export function AddKhataEntryModal({
  open,
  initialCustomerId = '',
  customers = [],
  products = [],
  settings = {},
  onClose,
  onSaved
}) {
  const [customerId, setCustomerId] = useState(initialCustomerId || '');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [dateTimeStr, setDateTimeStr] = useState(() => toLocalDateTimeValue());
  const [catalogQuery, setCatalogQuery] = useState('');
  const [rows, setRows] = useState(() => [makeEmptyRow()]);
  const [discountInput, setDiscountInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Post-save WhatsApp state
  const [savedEntry, setSavedEntry] = useState(null);
  const [waPhone, setWaPhone] = useState('');
  const [waSending, setWaSending] = useState(false);
  const [waStatus, setWaStatus] = useState(null);
  const [copied, setCopied] = useState(false);

  const resetForm = (nextCustId = initialCustomerId || '') => {
    setCustomerId(nextCustId);
    setCreatingCustomer(false);
    setNewCustName('');
    setNewCustPhone('');
    setDateTimeStr(toLocalDateTimeValue());
    setCatalogQuery('');
    setRows([makeEmptyRow()]);
    setDiscountInput('');
    setNote('');
    setError('');
    setSaving(false);
    setSavedEntry(null);
    setWaPhone('');
    setWaSending(false);
    setWaStatus(null);
    setCopied(false);
  };

  useEffect(() => {
    if (open) {
      resetForm(initialCustomerId || customers[0]?.id || '');
    }
  }, [open, initialCustomerId]);

  const sortedCustomers = useMemo(
    () => [...customers].sort((a, b) => a.name.localeCompare(b.name)),
    [customers]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const matchingProducts = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    const active = products.filter((p) => !p.deletedAt);
    if (!q) return [];
    return active
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.teluguName && p.teluguName.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [products, catalogQuery]);

  const computedRows = useMemo(() => {
    return rows.map((r) => {
      const qtyNum = Number(r.qty) || 0;
      const priceNum = Number(r.unitPrice) || 0;
      const pricing = computeLinePricing(
        {
          price: priceNum,
          mrp: r.mrp,
          packQty: r.packQty,
          packPrice: r.packPrice
        },
        qtyNum
      );
      return {
        ...r,
        qtyNum,
        priceNum,
        lineTotal: pricing.lineTotal,
        mrpTotal: pricing.mrpTotal,
        savings: pricing.savings,
        packDealApplied: pricing.packDealApplied
      };
    });
  }, [rows]);

  const totals = useMemo(() => {
    const valid = computedRows.filter(
      (r) => r.name.trim() && r.qtyNum > 0 && r.priceNum >= 0
    );
    const subtotal = roundCurrency(valid.reduce((sum, r) => sum + r.lineTotal, 0));
    const disc = Math.max(0, Math.min(subtotal, roundCurrency(Number(discountInput) || 0)));
    const total = roundCurrency(Math.max(0, subtotal - disc));
    const itemSavings = roundCurrency(valid.reduce((sum, r) => sum + (r.savings || 0), 0));
    const totalSavings = roundCurrency(itemSavings + disc);
    return { validCount: valid.length, subtotal, discount: disc, total, totalSavings };
  }, [computedRows, discountInput]);

  if (!open) return null;

  const handleCreateCustomer = async () => {
    const cleanName = newCustName.trim();
    if (!cleanName) {
      setError('Please enter customer name.');
      return;
    }
    const cust = {
      id: generateId('cust'),
      name: cleanName,
      phone: newCustPhone.trim(),
      balance: 0,
      deviceId: settings.deviceId || 'local',
      updatedAt: Date.now()
    };
    await saveCustomerLocal(cust);
    void syncEngine.syncNow();
    setCustomerId(cust.id);
    setCreatingCustomer(false);
    setNewCustName('');
    setNewCustPhone('');
    setError('');
  };

  const handleAddCatalogProduct = (product) => {
    setRows((prev) => {
      const existingIdx = prev.findIndex((r) => r.productId === product.id);
      if (existingIdx >= 0) {
        return prev.map((r, idx) =>
          idx === existingIdx
            ? { ...r, qty: String(roundStock((Number(r.qty) || 0) + 1)) }
            : r
        );
      }
      const nextRow = {
        rowId: generateId('krow'),
        productId: product.id,
        name: product.name,
        qty: '1',
        unit: product.unit || 'pcs',
        unitPrice: String(product.price),
        mrp: product.mrp || 0,
        packQty: product.packQty || 0,
        packPrice: product.packPrice || 0
      };
      if (prev.length === 1 && !prev[0].name.trim() && !prev[0].unitPrice) {
        return [nextRow];
      }
      return [...prev, nextRow];
    });
    setCatalogQuery('');
    setError('');
  };

  const updateRow = (rowId, patch) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const removeRow = (rowId) => {
    setRows((prev) => {
      const filtered = prev.filter((r) => r.rowId !== rowId);
      return filtered.length > 0 ? filtered : [makeEmptyRow()];
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;

    let targetCust = selectedCustomer;
    if (!targetCust && creatingCustomer && newCustName.trim()) {
      const created = {
        id: generateId('cust'),
        name: newCustName.trim(),
        phone: newCustPhone.trim(),
        balance: 0,
        deviceId: settings.deviceId || 'local',
        updatedAt: Date.now()
      };
      await saveCustomerLocal(created);
      targetCust = created;
      setCustomerId(created.id);
    }

    if (!targetCust) {
      setError('Please select or create a Khata customer.');
      return;
    }

    const validItems = computedRows
      .filter((r) => r.name.trim() && r.qtyNum > 0 && r.priceNum >= 0)
      .map((r) => ({
        productId: r.productId || generateId('misc'),
        name: r.name.trim(),
        qty: r.qtyNum,
        unit: r.unit || 'pcs',
        unitPrice: r.priceNum,
        mrp: r.mrp || r.priceNum,
        savings: r.savings || 0,
        packDealApplied: Boolean(r.packDealApplied),
        lineTotal: r.lineTotal
      }));

    if (validItems.length === 0) {
      setError('Please add at least one item taken with quantity and price.');
      return;
    }
    if (totals.total <= 0) {
      setError('Bill total must be greater than ₹0.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const createdAt = new Date(dateTimeStr).getTime() || Date.now();
      const previousBalance = roundCurrency(targetCust.balance || 0);
      const newBalance = roundCurrency(previousBalance + totals.total);

      const bill = {
        id: generateId('bill'),
        billNumber: generateBillNumber(settings.deviceName || 'Counter'),
        items: validItems,
        subtotal: totals.subtotal,
        discount: totals.discount,
        total: totals.total,
        totalSavings: totals.totalSavings,
        paymentMode: 'udhaar',
        cashPaid: 0,
        upiPaid: 0,
        udhaarAmount: totals.total,
        customerId: targetCust.id,
        customerName: targetCust.name,
        customerPhone: targetCust.phone || '',
        note: note.trim(),
        status: 'completed',
        paymentVerified: true,
        deviceId: settings.deviceId || 'local',
        createdAt,
        updatedAt: Date.now()
      };

      await completeBillLocal(bill);
      void syncEngine.syncNow();
      onSaved?.(bill);

      setSavedEntry({
        bill,
        customer: targetCust,
        previousBalance,
        newBalance
      });
      setWaPhone(targetCust.phone || '');
    } finally {
      setSaving(false);
    }
  };

  const whatsappMessage = savedEntry
    ? formatWhatsAppBillText(savedEntry.bill, settings, {
        previousBalance: savedEntry.previousBalance,
        newCustomerBalance: savedEntry.newBalance
      })
    : '';

  const handleSendWhatsApp = async () => {
    if (!savedEntry || waSending) return;
    setWaSending(true);
    setWaStatus(null);
    try {
      const res = await deliverWhatsAppMessage({
        phone: waPhone,
        message: whatsappMessage,
        settings,
        billNumber: savedEntry.bill.billNumber,
        total: savedEntry.bill.total
      });
      setWaStatus(
        res.ok
          ? {
              ok: true,
              text:
                res.method === 'api'
                  ? `Khata bill sent directly to ${res.to} without opening WhatsApp!`
                  : 'Opened WhatsApp with Khata bill details.'
            }
          : { ok: false, text: res.error }
      );
    } finally {
      setWaSending(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const previousBalance = roundCurrency(selectedCustomer?.balance || 0);
  const projectedBalance = roundCurrency(previousBalance + totals.total);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-amber-600 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            <div>
              <h2 className="font-extrabold">
                {savedEntry ? 'Khata Saved — Send on WhatsApp' : 'Add Khata (Udhaar) Entry'}
              </h2>
              <p className="text-[11px] text-amber-100">
                {savedEntry
                  ? `Bill #${savedEntry.bill.billNumber} saved to ${savedEntry.customer.name}'s Khata`
                  : 'Enter items taken, date & total — send item list on WhatsApp'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-amber-100 hover:bg-amber-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {savedEntry ? (
          <div className="space-y-4 p-5">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h3 className="mt-1.5 text-base font-extrabold text-emerald-950">
                {formatRupees(savedEntry.bill.total)} Added to {savedEntry.customer.name}'s Khata
              </h3>
              <p className="mt-0.5 text-xs text-emerald-800">
                Previous: {formatRupees(savedEntry.previousBalance)} + Bill:{' '}
                {formatRupees(savedEntry.bill.total)} = Pending:{' '}
                <span className="font-extrabold">{formatRupees(savedEntry.newBalance)}</span>
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Phone className="h-3.5 w-3.5 text-emerald-600" />
                Customer WhatsApp Number
              </div>
              <VoiceInput
                type="tel"
                voiceKind="digits"
                voiceLabel="Customer WhatsApp"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium outline-none focus:border-teal-600"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  disabled={waSending}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <MessageCircle className="h-4 w-4" />
                  {waSending ? 'Sending...' : 'Send Khata Bill on WhatsApp'}
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              {waStatus && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    waStatus.ok
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {waStatus.text}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 text-xs font-bold text-slate-600">WhatsApp Message Preview</div>
              <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800">
                {whatsappMessage}
              </pre>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => resetForm(savedEntry.customer.id)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-sm font-bold text-amber-800 hover:bg-amber-100"
              >
                <Plus className="h-4 w-4" />
                Add Another Khata
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4 p-5">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                {error}
              </div>
            )}

            {/* Customer + Date Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Customer *</label>
                  <button
                    type="button"
                    onClick={() => setCreatingCustomer((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline"
                  >
                    <UserPlus className="h-3 w-3" />
                    {creatingCustomer ? 'Select Existing' : '+ New Customer'}
                  </button>
                </div>

                {creatingCustomer ? (
                  <div className="space-y-1.5 rounded-xl border border-teal-200 bg-teal-50/70 p-2">
                    <VoiceInput
                      type="text"
                      voiceKind="title"
                      voiceLabel="New Customer Name"
                      compact
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="Customer Name *"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                    />
                    <div className="flex gap-1.5">
                      <VoiceInput
                        wrapperClassName="flex-1"
                        type="tel"
                        voiceKind="digits"
                        voiceLabel="New Customer Phone"
                        compact
                        value={newCustPhone}
                        onChange={(e) => setNewCustPhone(e.target.value)}
                        placeholder="WhatsApp Phone"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={handleCreateCustomer}
                        className="rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                ) : (
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium outline-none focus:border-teal-600"
                  >
                    <option value="">Select customer...</option>
                    {sortedCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''} — {formatRupees(c.balance)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-slate-500" />
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={dateTimeStr}
                  onChange={(e) => setDateTimeStr(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>
            </div>

            {/* Quick pick from Catalog */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Package className="h-3.5 w-3.5 text-teal-700" />
                Quick Add from Catalog (optional)
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 z-10 h-3.5 w-3.5 text-slate-400" />
                <VoiceInput
                  type="text"
                  voiceKind="search"
                  voiceLang={settings.language === 'te' ? 'te-IN' : 'en-IN'}
                  voiceLabel="Search Catalog"
                  compact
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="Type or speak item name to pick from stock..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 text-xs outline-none focus:border-teal-600"
                />
              </div>
              {matchingProducts.length > 0 && (
                <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {matchingProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddCatalogProduct(p)}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs hover:border-teal-500 hover:bg-teal-50"
                    >
                      <span className="truncate font-semibold text-slate-800">{p.name}</span>
                      <span className="ml-2 shrink-0 font-bold text-teal-700">
                        + {formatRupees(p.price)}/{p.unit}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Items Taken List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Items Taken *</span>
                <button
                  type="button"
                  onClick={() => setRows((prev) => [...prev, makeEmptyRow()])}
                  className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Custom Item
                </button>
              </div>

              <div className="space-y-2">
                {computedRows.map((row, idx) => (
                  <div
                    key={row.rowId}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-400">{idx + 1}.</span>
                      <VoiceInput
                        wrapperClassName="flex-1"
                        type="text"
                        voiceKind="title"
                        voiceLabel={`Khata Item ${idx + 1}`}
                        compact
                        value={row.name}
                        onChange={(e) =>
                          updateRow(row.rowId, {
                            name: e.target.value,
                            productId: ''
                          })
                        }
                        placeholder="Item name (e.g. Toor Dal, Milk, Sugar)"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium outline-none focus:border-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => removeRow(row.rowId)}
                        title="Remove item"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-12 items-center gap-2 pl-5">
                      <div className="col-span-4">
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Qty
                        </label>
                        <VoiceInput
                          type="number"
                          voiceKind="number"
                          voiceLabel="Qty"
                          compact
                          step="any"
                          min="0"
                          value={row.qty}
                          onChange={(e) => updateRow(row.rowId, { qty: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs outline-none focus:border-teal-600"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Unit
                        </label>
                        <select
                          value={row.unit}
                          onChange={(e) => updateRow(row.rowId, { unit: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-xs outline-none focus:border-teal-600"
                        >
                          <option value="pcs">pcs</option>
                          <option value="kg">kg</option>
                          <option value="g">g</option>
                          <option value="L">L</option>
                          <option value="ml">ml</option>
                          <option value="pack">pack</option>
                        </select>
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[10px] font-semibold text-slate-500">
                          Rate (₹)
                        </label>
                        <VoiceInput
                          type="number"
                          voiceKind="number"
                          voiceLabel="Rate"
                          compact
                          step="any"
                          min="0"
                          placeholder="0"
                          value={row.unitPrice}
                          onChange={(e) => updateRow(row.rowId, { unitPrice: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs outline-none focus:border-teal-600"
                        />
                      </div>
                      <div className="col-span-2 text-right">
                        <span className="block text-[10px] font-semibold text-slate-500">
                          Total
                        </span>
                        <span className="text-xs font-extrabold text-slate-900">
                          {formatRupees(row.lineTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Discount + Note */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Discount ₹ (optional)
                </label>
                <VoiceInput
                  type="number"
                  voiceKind="number"
                  voiceLabel="Discount"
                  compact
                  min="0"
                  step="any"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Note (optional)
                </label>
                <VoiceInput
                  type="text"
                  voiceKind="text"
                  voiceLabel="Khata Note"
                  compact
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Home delivery, Morning list"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>

            {/* Live Totals Card */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Previous Khata Balance</span>
                <span>{formatRupees(previousBalance)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between font-bold text-amber-900">
                <span>This Bill Total ({totals.validCount} items)</span>
                <span className="text-base">{formatRupees(totals.total)}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between border-t border-amber-200 pt-1.5 text-xs font-extrabold text-rose-700">
                <span>New Total Pending Khata</span>
                <span>{formatRupees(projectedBalance)}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-[2] rounded-xl bg-amber-600 py-2.5 text-sm font-extrabold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Khata & Prepare WhatsApp'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
