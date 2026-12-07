import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  RotateCcw,
  Trash2,
  Unlock,
  X
} from 'lucide-react';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  buildUpiPaymentUri,
  formatRupees,
  formatWhatsAppBillText,
  generateId
} from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

export function PendingPaymentModal({
  pending,
  settings,
  t,
  onClose,
  onVerifyPaid,
  onMoveToCart,
  onCancelPending
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completedBill, setCompletedBill] = useState(null);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [waStatus, setWaStatus] = useState(null);
  const [waSending, setWaSending] = useState(false);

  useEffect(() => {
    setConfirmed(false);
    setSaving(false);
    setCompletedBill(null);
    setWaStatus(null);
    setWaSending(false);
    setWhatsappPhone(pending?.customerPhone ?? '');
  }, [pending?.id, pending?.customerPhone]);

  if (!pending) return null;

  const upiUri = buildUpiPaymentUri({
    upiId: pending.upiIdSnapshot || settings.upiId,
    payeeName: settings.upiPayeeName || settings.shopName,
    amount: pending.upiAmount,
    billNumber: pending.billNumber
  });

  const handleConfirmPaid = async () => {
    if (!confirmed || saving) return;
    setSaving(true);
    try {
      const now = Date.now();
      const bill = {
        id: generateId('bill'),
        billNumber: pending.billNumber,
        deviceId: settings.deviceId,
        deviceName: settings.deviceName,
        items: pending.items,
        subtotal: pending.subtotal,
        discount: pending.discount,
        total: pending.total,
        totalSavings: pending.totalSavings ?? 0,
        paymentMode: pending.paymentMode,
        cashPaid: pending.cashPaid,
        upiPaid: pending.upiAmount,
        udhaarAmount: 0,
        changeReturned: 0,
        customerId: pending.customerId,
        customerName: pending.customerName,
        customerPhone: pending.customerPhone,
        status: 'completed',
        createdAt: now,
        updatedAt: now
      };
      await onVerifyPaid(pending, bill);
      setCompletedBill(bill);
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsAppShare = async () => {
    if (!completedBill || waSending) return;
    setWaSending(true);
    setWaStatus(null);
    try {
      const res = await deliverWhatsAppMessage({
        phone: whatsappPhone,
        message: formatWhatsAppBillText(completedBill, settings),
        settings,
        billNumber: completedBill.billNumber,
        total: completedBill.total
      });
      setWaStatus(
        res.ok
          ? {
              ok: true,
              text:
                res.method === 'api'
                  ? `Sent directly to ${res.to}!`
                  : 'Opened WhatsApp with receipt.'
            }
          : { ok: false, text: res.error }
      );
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {completedBill ? t.billCompleted : `Verify Payment #${pending.billNumber}`}
            </h2>
            <p className="text-xs text-slate-500">
              {pending.deviceName} • {pending.items.length} items • Total {formatRupees(pending.total)}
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

        {completedBill ? (
          <div className="space-y-4 p-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div>
              <p className="text-2xl font-extrabold text-slate-900">
                {formatRupees(completedBill.total)}
              </p>
              <p className="text-xs font-semibold text-slate-500">
                Bill #{completedBill.billNumber} • Verified Paid
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex gap-2">
                <VoiceInput
                  wrapperClassName="flex-1"
                  type="tel"
                  voiceKind="digits"
                  voiceLabel="WhatsApp Mobile"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="WhatsApp mobile (10 digits)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={waSending}
                  onClick={handleWhatsAppShare}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  <MessageCircle className="h-4 w-4" />
                  {waSending ? 'Sending...' : t.shareWhatsapp}
                </button>
              </div>
              {waStatus && (
                <p className={`text-xs font-bold ${waStatus.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {waStatus.text}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-teal-700 py-3 text-sm font-extrabold text-white"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              {pending.items.map((it) => (
                <div key={it.lineId} className="flex justify-between">
                  <span>
                    {it.name} × {it.qty} {it.unit}
                  </span>
                  <span className="font-bold">{formatRupees(it.lineTotal)}</span>
                </div>
              ))}
              {pending.cashPaid > 0 && (
                <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-emerald-700">
                  <span>Cash Already Paid</span>
                  <span>{formatRupees(pending.cashPaid)}</span>
                </div>
              )}
            </div>

            {upiUri && (
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Waiting for {formatRupees(pending.upiAmount)}</span>
                </div>
                <QRCodeSVG value={upiUri} size={160} level="M" />
                <p className="mt-2 text-base font-extrabold text-slate-900">
                  UPI: {formatRupees(pending.upiAmount)}
                </p>
              </div>
            )}

            <label
              className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition ${
                confirmed
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                  : 'border-amber-300 bg-amber-50/70 text-slate-800'
              }`}
            >
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="h-5 w-5 rounded accent-emerald-600"
              />
              <span className="flex-1 text-xs font-extrabold">
                {t.confirmMoneyReceived} ({formatRupees(pending.upiAmount)})
              </span>
              {confirmed ? (
                <Unlock className="h-4 w-4 text-emerald-700" />
              ) : (
                <Lock className="h-4 w-4 text-amber-700" />
              )}
            </label>

            <button
              type="button"
              disabled={!confirmed || saving}
              onClick={handleConfirmPaid}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              {!confirmed && <Lock className="h-4 w-4" />}
              <span>
                {saving
                  ? 'Saving...'
                  : confirmed
                    ? `${t.completeBill} • ${formatRupees(pending.total)}`
                    : t.lockedUntilPaid}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onMoveToCart(pending)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Move to Cart
              </button>
              <button
                type="button"
                onClick={() => void onCancelPending(pending)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Cancel Bill
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
