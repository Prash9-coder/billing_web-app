import { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Lock,
  MessageCircle,
  Phone,
  Receipt,
  User,
  X
} from 'lucide-react';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import { formatRupees, formatWhatsAppBillText } from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

export function BillReceiptModal({
  bill,
  settings,
  t,
  ownerUnlocked = true,
  onClose,
  onVoidBill,
  onRequestUnlock
}) {
  const [phoneInput, setPhoneInput] = useState('');
  const [waStatus, setWaStatus] = useState(null);
  const [waSending, setWaSending] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setPhoneInput(bill?.customerPhone || '');
    setWaStatus(null);
    setWaSending(false);
    setCopied(false);
  }, [bill?.id, bill?.customerPhone]);

  if (!bill) return null;

  const receiptText = formatWhatsAppBillText(bill, settings);

  const handleSendWhatsApp = async () => {
    if (waSending) return;
    setWaSending(true);
    setWaStatus(null);
    try {
      const res = await deliverWhatsAppMessage({
        phone: phoneInput,
        message: receiptText,
        settings,
        billNumber: bill.billNumber,
        total: bill.total
      });
      setWaStatus(
        res.ok
          ? {
              ok: true,
              text:
                res.method === 'api'
                  ? `Sent directly to ${res.to} without opening WhatsApp!`
                  : 'Opened WhatsApp with receipt.'
            }
          : { ok: false, text: res.error }
      );
    } finally {
      setWaSending(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-teal-700 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5" />
            <div>
              <h2 className="font-extrabold">Bill #{bill.billNumber}</h2>
              <p className="text-[11px] text-teal-100">
                {new Date(bill.createdAt).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short'
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-teal-800 p-1.5 text-white hover:bg-teal-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {(bill.customerName || bill.customerPhone) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-slate-800">
                <User className="h-3.5 w-3.5 text-teal-700" />
                {bill.customerName || 'Walk-in Customer'}
              </span>
              {bill.customerPhone && (
                <span className="flex items-center gap-1 font-mono text-slate-600">
                  <Phone className="h-3.5 w-3.5" />
                  {bill.customerPhone}
                </span>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
              <span>Items ({bill.items.length})</span>
              <span>{bill.deviceName}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {bill.items.map((item) => (
                <div key={item.lineId} className="flex items-center justify-between py-2 text-xs">
                  <div className="pr-2">
                    <p className="font-bold text-slate-900">{item.name}</p>
                    <p className="text-slate-500">
                      {item.qty} {item.unit} × {formatRupees(item.unitPrice)}
                    </p>
                  </div>
                  <span className="font-extrabold text-slate-900">
                    {formatRupees(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 border-t border-slate-200 pt-2.5 text-xs">
              {bill.discount > 0 && (
                <>
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span>{formatRupees(bill.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>Discount</span>
                    <span>-{formatRupees(bill.discount)}</span>
                  </div>
                </>
              )}
              {(bill.totalSavings || 0) > 0 && (
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>{t.youSaved}</span>
                  <span>{formatRupees(bill.totalSavings)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
                <span>Total ({bill.paymentMode.toUpperCase()})</span>
                <span className="text-teal-700">{formatRupees(bill.total)}</span>
              </div>
              {bill.status === 'voided' && (
                <p className="rounded-lg bg-rose-100 px-2.5 py-1 text-center text-xs font-extrabold text-rose-800">
                  CANCELLED / VOIDED BILL
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <label className="block text-xs font-bold text-slate-700">
              Send / Resend WhatsApp Bill ({settings.whatsappTemplateStyle || 'detailed'})
            </label>
            <div className="flex gap-2">
              <VoiceInput
                wrapperClassName="flex-1"
                type="tel"
                voiceKind="digits"
                voiceLabel="WhatsApp Mobile"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="10-digit WhatsApp mobile"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={waSending}
                onClick={handleSendWhatsApp}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60"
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

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied!' : 'Copy Receipt Text'}
            </button>

            {bill.status === 'completed' && (
              <button
                type="button"
                onClick={() => {
                  if (!ownerUnlocked) {
                    onRequestUnlock?.();
                    return;
                  }
                  void onVoidBill(bill.id);
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                {ownerUnlocked ? <Ban className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                {t.voidBill}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
