import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Split,
  Unlock,
  UserPlus,
  X
} from 'lucide-react';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  buildUpiPaymentUri,
  calculateChange,
  formatRupees,
  formatWhatsAppBillText,
  generateBillNumber,
  generateId,
  roundCurrency
} from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

const CASH_CHIPS = [50, 100, 200, 500, 1000];

export function CheckoutModal({
  open,
  items,
  subtotal,
  discount,
  total,
  totalSavings = 0,
  customers,
  settings,
  t,
  onClose,
  onCreateCustomer,
  onSaveUpiId,
  onParkPendingPayment,
  onConfirmBill,
  onDoneAndClear
}) {
  const [mode, setMode] = useState('cash');
  const [cashInput, setCashInput] = useState('');
  const [splitCashInput, setSplitCashInput] = useState('');
  const [upiConfirmed, setUpiConfirmed] = useState(false);
  const [inlineUpiId, setInlineUpiId] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerNameInput, setCustomerNameInput] = useState('');
  const [customerPhoneInput, setCustomerPhoneInput] = useState('');
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [showWaPreview, setShowWaPreview] = useState(false);
  const [waStatus, setWaStatus] = useState(null);
  const [waSending, setWaSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completedBill, setCompletedBill] = useState(null);
  const [billNum, setBillNum] = useState(() => generateBillNumber(settings.deviceName));

  useEffect(() => {
    if (open) {
      setMode('cash');
      setCashInput('');
      setSplitCashInput('');
      setUpiConfirmed(false);
      setInlineUpiId(settings.upiId);
      setSelectedCustomerId('');
      setCustomerNameInput('');
      setCustomerPhoneInput('');
      setShowNewCustomer(false);
      setWhatsappPhone('');
      setShowWaPreview(false);
      setWaStatus(null);
      setWaSending(false);
      setCompletedBill(null);
      setBillNum(generateBillNumber(settings.deviceName));
    }
  }, [open, total, settings.deviceName, settings.upiId]);

  useEffect(() => {
    setUpiConfirmed(false);
  }, [mode, splitCashInput]);

  if (!open) return null;

  const cashReceivedNum = Number(cashInput) || 0;
  const changeToReturn = mode === 'cash' ? calculateChange(total, cashReceivedNum) : 0;
  const cashReady = cashInput.trim() !== '' && cashReceivedNum >= total;

  const splitCashNum = Math.min(total, Math.max(0, Number(splitCashInput) || 0));
  const splitUpiRemaining = roundCurrency(Math.max(0, total - splitCashNum));

  const qrAmount = mode === 'upi' ? total : mode === 'split' ? splitUpiRemaining : 0;
  const activeBillNum = completedBill?.billNumber ?? billNum;
  const hasUpiId = settings.upiId.trim().length > 0;
  const upiUri = buildUpiPaymentUri({
    upiId: settings.upiId,
    payeeName: settings.upiPayeeName || settings.shopName,
    amount: qrAmount,
    billNumber: activeBillNum
  });

  const canConfirm =
    !saving &&
    (mode === 'cash'
      ? cashReady
      : mode === 'upi'
        ? hasUpiId && upiConfirmed
        : mode === 'split'
          ? splitCashNum > 0 && (splitUpiRemaining === 0 || (hasUpiId && upiConfirmed))
          : Boolean(selectedCustomerId));

  const canParkPending =
    !saving &&
    hasUpiId &&
    ((mode === 'upi' && total > 0) || (mode === 'split' && splitUpiRemaining > 0));

  const handleSaveInlineUpi = async (e) => {
    e.preventDefault();
    const cleaned = inlineUpiId.trim();
    if (!cleaned) return;
    setSavingUpi(true);
    try {
      await onSaveUpiId(cleaned);
    } finally {
      setSavingUpi(false);
    }
  };

  const handleQuickCreateCustomer = async (e) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const cust = {
      id: generateId('cust'),
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
      balance: 0,
      updatedAt: Date.now()
    };
    await onCreateCustomer(cust);
    setSelectedCustomerId(cust.id);
    setWhatsappPhone(cust.phone);
    setNewCustName('');
    setNewCustPhone('');
    setShowNewCustomer(false);
  };

  const handleParkPending = async () => {
    if (!canParkPending) return;
    setSaving(true);
    try {
      const matchedCust = customers.find((c) => c.id === selectedCustomerId);
      const now = Date.now();
      const pending = {
        id: generateId('pend'),
        billNumber: billNum,
        deviceId: settings.deviceId,
        deviceName: settings.deviceName,
        items,
        subtotal,
        discount,
        total,
        totalSavings,
        paymentMode: mode === 'split' ? 'split' : 'upi',
        cashPaid: mode === 'split' ? splitCashNum : 0,
        upiAmount: mode === 'split' ? splitUpiRemaining : total,
        upiIdSnapshot: settings.upiId,
        customerId: matchedCust?.id,
        customerName: customerNameInput.trim() || matchedCust?.name || undefined,
        customerPhone: customerPhoneInput.trim() || matchedCust?.phone || undefined,
        status: 'waiting',
        createdAt: now,
        updatedAt: now
      };
      await onParkPendingPayment(pending);
      onDoneAndClear();
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!canConfirm) return;
    setSaving(true);
    try {
      const cust = customers.find((c) => c.id === selectedCustomerId);
      const finalName = cust?.name || customerNameInput.trim() || undefined;
      const finalPhone = cust?.phone || customerPhoneInput.trim() || undefined;
      const now = Date.now();
      const bill = {
        id: generateId('bill'),
        billNumber: billNum,
        deviceId: settings.deviceId,
        deviceName: settings.deviceName,
        items,
        subtotal,
        discount,
        total,
        totalSavings,
        paymentMode: mode,
        cashPaid: mode === 'cash' ? total : mode === 'split' ? splitCashNum : 0,
        upiPaid: mode === 'upi' ? total : mode === 'split' ? splitUpiRemaining : 0,
        udhaarAmount: mode === 'udhaar' ? total : 0,
        changeReturned: changeToReturn,
        customerId: cust?.id,
        customerName: finalName,
        customerPhone: finalPhone,
        status: 'completed',
        createdAt: now,
        updatedAt: now
      };
      await onConfirmBill(bill);
      if (finalPhone) {
        setWhatsappPhone(finalPhone);
      }
      const khataMeta =
        bill.udhaarAmount > 0 && cust
          ? {
              previousBalance: roundCurrency(cust.balance || 0),
              newCustomerBalance: roundCurrency((cust.balance || 0) + bill.udhaarAmount)
            }
          : undefined;
      setCompletedBill(khataMeta ? { ...bill, _khataMeta: khataMeta } : bill);
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (!completedBill || waSending) return;
    setWaSending(true);
    setWaStatus(null);
    try {
      const text = formatWhatsAppBillText(completedBill, settings, completedBill._khataMeta);
      const res = await deliverWhatsAppMessage({
        phone: whatsappPhone,
        message: text,
        settings,
        billNumber: completedBill.billNumber,
        total: completedBill.total
      });
      if (res.ok) {
        setWaStatus(
          res.method === 'api'
            ? { ok: true, text: `Sent directly to ${res.to} without opening WhatsApp!` }
            : { ok: true, text: 'Opened WhatsApp with receipt.' }
        );
      } else {
        setWaStatus({ ok: false, text: res.error });
      }
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {completedBill ? t.billCompleted : t.checkout}
            </h2>
            <p className="text-xs text-slate-500">
              {items.length} items • Total {formatRupees(total)}
            </p>
          </div>
          <button
            type="button"
            onClick={completedBill ? onDoneAndClear : onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {completedBill ? (
          <div className="space-y-4 p-5 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatRupees(completedBill.total)}
              </p>
              <p className="text-sm font-medium text-slate-500">
                Bill #{completedBill.billNumber} • {completedBill.paymentMode.toUpperCase()}
                {completedBill.customerName ? ` • ${completedBill.customerName}` : ''}
              </p>
              {completedBill.changeReturned > 0 && (
                <p className="mt-2 inline-block rounded-xl bg-amber-100 px-4 py-1.5 text-sm font-bold text-amber-900">
                  {t.changeToReturn}: {formatRupees(completedBill.changeReturned)}
                </p>
              )}
              {(completedBill.totalSavings || 0) > 0 && (
                <p className="mt-2 ml-2 inline-block rounded-xl bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                  {t.youSaved}: {formatRupees(completedBill.totalSavings)}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-600">
                  Customer WhatsApp Number {settings.whatsappMode !== 'link' ? '*' : '(optional)'}
                </label>
                <button
                  type="button"
                  onClick={() => setShowWaPreview((v) => !v)}
                  className="text-[11px] font-bold text-teal-700 hover:underline"
                >
                  {showWaPreview ? 'Hide Template' : 'Preview Bill'}
                </button>
              </div>
              <div className="mt-1.5 flex gap-2">
                <VoiceInput
                  wrapperClassName="flex-1"
                  type="tel"
                  voiceKind="digits"
                  voiceLabel="Customer WhatsApp"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={waSending}
                  onClick={handleWhatsAppShare}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <MessageCircle className="h-4 w-4" />
                  {waSending ? 'Sending...' : t.shareWhatsapp}
                </button>
              </div>
              {showWaPreview && (
                <pre className="mt-2.5 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 font-sans text-[11px] leading-relaxed text-slate-800">
                  {formatWhatsAppBillText(completedBill, settings, completedBill._khataMeta)}
                </pre>
              )}
              {waStatus && (
                <p
                  className={`mt-2 text-xs font-bold ${
                    waStatus.ok ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {waStatus.text}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onDoneAndClear}
              className="w-full rounded-xl bg-teal-700 py-3.5 text-base font-extrabold text-white shadow-md hover:bg-teal-800"
            >
              {t.nextCustomer} →
            </button>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            {mode !== 'udhaar' && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Customer Name (Optional)
                  </label>
                  <VoiceInput
                    type="text"
                    voiceKind="title"
                    voiceLabel="Customer Name"
                    compact
                    list="kirana-customer-names"
                    value={customerNameInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerNameInput(val);
                      const found = customers.find(
                        (c) => !c.deleted && c.name.toLowerCase() === val.trim().toLowerCase()
                      );
                      if (found && found.phone && !customerPhoneInput) {
                        setCustomerPhoneInput(found.phone);
                      }
                    }}
                    placeholder="e.g. Ramesh Garu"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-teal-600 focus:outline-none"
                  />
                  <datalist id="kirana-customer-names">
                    {customers
                      .filter((c) => !c.deleted)
                      .map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Mobile / WhatsApp (Optional)
                  </label>
                  <VoiceInput
                    type="tel"
                    voiceKind="digits"
                    voiceLabel="Customer Phone"
                    compact
                    value={customerPhoneInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhoneInput(val);
                      const digits = val.replace(/\D/g, '');
                      if (digits.length >= 10) {
                        const found = customers.find(
                          (c) => !c.deleted && c.phone.replace(/\D/g, '').endsWith(digits.slice(-10))
                        );
                        if (found && !customerNameInput) {
                          setCustomerNameInput(found.name);
                        }
                      }
                    }}
                    placeholder="10-digit mobile"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'cash', label: t.payCash, icon: Banknote },
                { id: 'upi', label: t.payUpi, icon: QrCode },
                { id: 'split', label: t.paySplit, icon: Split },
                { id: 'udhaar', label: t.payUdhaar, icon: BookOpen }
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-bold transition ${
                    mode === id
                      ? 'border-teal-600 bg-teal-50 text-teal-800 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {mode === 'cash' && (
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t.cashReceived}
                  </label>
                  <VoiceInput
                    wrapperClassName="mt-1"
                    type="number"
                    voiceKind="number"
                    voiceLabel="Cash Received"
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    placeholder={`Tap Exact or enter ≥ ${total}`}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xl font-extrabold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCashInput(String(total))}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {t.exactAmount} ({formatRupees(total)})
                  </button>
                  {CASH_CHIPS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashInput(String(amt))}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
                {cashReady ? (
                  <div className="flex items-center justify-between rounded-xl bg-emerald-100 px-4 py-3 text-emerald-950">
                    <span className="text-sm font-bold">{t.changeToReturn}</span>
                    <span className="text-xl font-extrabold">{formatRupees(changeToReturn)}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>{t.confirmCashFirst}</span>
                  </div>
                )}
              </div>
            )}

            {(mode === 'upi' || mode === 'split') && (
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
                {mode === 'split' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Cash Paid (₹)</label>
                      <VoiceInput
                        wrapperClassName="mt-1"
                        type="number"
                        voiceKind="number"
                        voiceLabel="Split Cash"
                        compact
                        min="0"
                        max={total}
                        value={splitCashInput}
                        onChange={(e) => setSplitCashInput(e.target.value)}
                        placeholder="0"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">UPI Balance (₹)</label>
                      <div className="mt-1 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-base font-extrabold text-teal-800">
                        {formatRupees(splitUpiRemaining)}
                      </div>
                    </div>
                  </div>
                )}

                {!hasUpiId ? (
                  <form
                    onSubmit={handleSaveInlineUpi}
                    className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5"
                  >
                    <p className="text-xs font-bold text-amber-950">{t.enterShopUpiInline}</p>
                    <div className="flex gap-2">
                      <VoiceInput
                        wrapperClassName="flex-1"
                        type="text"
                        voiceKind="upi"
                        voiceLabel="Shop UPI ID"
                        required
                        value={inlineUpiId}
                        onChange={(e) => setInlineUpiId(e.target.value)}
                        placeholder="e.g. 9848012345@ybl"
                        className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingUpi}
                        className="shrink-0 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
                      >
                        {savingUpi ? '...' : t.saveUpiAndShowQr}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {upiUri && qrAmount > 0 && (
                      <div className="flex flex-col items-center rounded-xl bg-white p-4 shadow-xs">
                        <div className="mb-2 flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Waiting for {formatRupees(qrAmount)}</span>
                        </div>
                        <QRCodeSVG value={upiUri} size={172} level="M" />
                        <p className="mt-2 text-lg font-extrabold text-slate-900">
                          Pay {formatRupees(qrAmount)}
                        </p>
                        <p className="text-xs text-slate-500">{settings.upiId}</p>
                        <p className="mt-1 text-center text-xs font-medium text-teal-700">
                          {t.scanUpiQr}
                        </p>
                      </div>
                    )}

                    {qrAmount > 0 && (
                      <>
                        <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                          <span>{t.paymentLockBanner}</span>
                        </div>

                        <label
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition ${
                            upiConfirmed
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                              : 'border-amber-300 bg-amber-50/70 text-slate-800 hover:border-amber-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={upiConfirmed}
                            onChange={(e) => setUpiConfirmed(e.target.checked)}
                            className="h-5 w-5 rounded accent-emerald-600"
                          />
                          <span className="flex-1 text-xs font-extrabold leading-snug">
                            {t.confirmMoneyReceived} ({formatRupees(qrAmount)})
                          </span>
                          {upiConfirmed ? (
                            <Unlock className="h-4 w-4 shrink-0 text-emerald-700" />
                          ) : (
                            <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                          )}
                        </label>
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {mode === 'udhaar' && (
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    {t.selectCustomer}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewCustomer((v) => !v)}
                    className="flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {t.newCustomer}
                  </button>
                </div>

                {showNewCustomer && (
                  <form
                    onSubmit={handleQuickCreateCustomer}
                    className="space-y-2 rounded-xl border border-teal-200 bg-white p-3"
                  >
                    <VoiceInput
                      type="text"
                      voiceKind="title"
                      voiceLabel="Customer Name"
                      required
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="Customer Name *"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <VoiceInput
                        wrapperClassName="flex-1"
                        type="tel"
                        voiceKind="digits"
                        voiceLabel="Customer Phone"
                        value={newCustPhone}
                        onChange={(e) => setNewCustPhone(e.target.value)}
                        placeholder="Phone (10 digits)"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                )}

                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium focus:border-teal-600 focus:outline-none"
                >
                  <option value="">-- Choose regular customer --</option>
                  {customers
                    .filter((c) => !c.deleted)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''} — Bal: {formatRupees(c.balance)}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="space-y-2">
              {canParkPending && (
                <button
                  type="button"
                  onClick={handleParkPending}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                >
                  <Clock className="h-4 w-4" />
                  <span>{t.parkPendingPayment}</span>
                </button>
              )}

              <button
                type="button"
                disabled={!canConfirm}
                onClick={handleComplete}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3.5 text-base font-extrabold text-white shadow-md transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {!canConfirm && (mode === 'upi' || mode === 'split') && (
                  <Lock className="h-4 w-4" />
                )}
                <span>
                  {saving
                    ? 'Saving...'
                    : !canConfirm && (mode === 'upi' || (mode === 'split' && splitUpiRemaining > 0))
                      ? t.lockedUntilPaid
                      : `${t.completeBill} • ${formatRupees(total)}`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
