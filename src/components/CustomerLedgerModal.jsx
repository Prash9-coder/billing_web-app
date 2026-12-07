import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  MessageCircle,
  Phone,
  Plus,
  Receipt,
  X
} from 'lucide-react';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  formatRupees,
  formatWhatsAppKhataReminder,
  roundCurrency
} from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

export function CustomerLedgerModal({
  customer,
  bills = [],
  payments = [],
  settings = {},
  onClose,
  onAddKhata,
  onReceivePayment
}) {
  const [waPhone, setWaPhone] = useState('');
  const [waSending, setWaSending] = useState(false);
  const [waStatus, setWaStatus] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setWaPhone(customer?.phone || '');
    setWaStatus(null);
    setWaSending(false);
    setShowPreview(false);
    setCopied(false);
  }, [customer?.id, customer?.phone]);

  const customerBills = useMemo(() => {
    if (!customer) return [];
    return bills
      .filter(
        (b) =>
          b.customerId === customer.id &&
          b.status !== 'voided' &&
          ((b.udhaarAmount || 0) > 0 || b.paymentMode === 'udhaar')
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [bills, customer]);

  const customerPayments = useMemo(() => {
    if (!customer) return [];
    return payments
      .filter((p) => p.customerId === customer.id)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [payments, customer]);

  const timeline = useMemo(() => {
    const entries = [
      ...customerBills.map((b) => ({
        kind: 'bill',
        id: b.id,
        createdAt: b.createdAt || 0,
        data: b
      })),
      ...customerPayments.map((p) => ({
        kind: 'payment',
        id: p.id,
        createdAt: p.createdAt || 0,
        data: p
      }))
    ];
    return entries.sort((a, b) => b.createdAt - a.createdAt);
  }, [customerBills, customerPayments]);

  if (!customer) return null;

  const totalBilled = roundCurrency(
    customerBills.reduce((sum, b) => sum + (b.udhaarAmount || b.total || 0), 0)
  );
  const totalPaid = roundCurrency(
    customerPayments.reduce((sum, p) => sum + (p.amount || 0), 0)
  );

  const statementText = formatWhatsAppKhataReminder(
    customer,
    settings,
    customerBills,
    customerPayments
  );

  const handleSendWhatsApp = async () => {
    if (waSending) return;
    setWaSending(true);
    setWaStatus(null);
    try {
      const res = await deliverWhatsAppMessage({
        phone: waPhone,
        message: statementText,
        settings
      });
      setWaStatus(
        res.ok
          ? {
              ok: true,
              text:
                res.method === 'api'
                  ? `Full Khata statement sent directly to ${res.to}!`
                  : 'Opened WhatsApp with full Khata statement.'
            }
          : { ok: false, text: res.error }
      );
    } finally {
      setWaSending(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(statementText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-teal-700 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            <div>
              <h2 className="font-extrabold">{customer.name} — Khata Ledger</h2>
              <p className="text-[11px] text-teal-100">
                {customer.phone || 'No phone saved'} • {customerBills.length} bills,{' '}
                {customerPayments.length} payments
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-teal-100 hover:bg-teal-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Summary */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[11px] font-semibold text-slate-500">Total Billed</div>
              <div className="text-base font-extrabold text-slate-900">
                {formatRupees(totalBilled)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
              <div className="text-[11px] font-semibold text-emerald-700">Total Paid</div>
              <div className="text-base font-extrabold text-emerald-800">
                {formatRupees(totalPaid)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5">
              <div className="text-[11px] font-semibold text-rose-700">Pending Balance</div>
              <div className="text-base font-extrabold text-rose-700">
                {formatRupees(customer.balance)}
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onAddKhata?.(customer)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Khata Entry
            </button>
            {customer.balance > 0 && (
              <button
                type="button"
                onClick={() => onReceivePayment?.(customer)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Receive Payment
              </button>
            )}
          </div>

          {/* WhatsApp Full Statement Box */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Phone className="h-3.5 w-3.5 text-emerald-600" />
                Send Itemized Khata Statement on WhatsApp
              </div>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline"
              >
                <FileText className="h-3 w-3" />
                {showPreview ? 'Hide Preview' : 'Preview Text'}
              </button>
            </div>
            <div className="flex gap-2">
              <VoiceInput
                wrapperClassName="w-40 sm:w-48"
                type="tel"
                voiceKind="digits"
                voiceLabel="WhatsApp Number"
                compact
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="WhatsApp number"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={handleSendWhatsApp}
                disabled={waSending}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {waSending ? 'Sending...' : 'Send Statement'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            {waStatus && (
              <div
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                  waStatus.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-800'
                }`}
              >
                {waStatus.text}
              </div>
            )}
            {showPreview && (
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
                {statementText}
              </pre>
            )}
          </div>

          {/* Chronological Ledger */}
          <div>
            <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">
              Itemized History ({timeline.length})
            </h3>
            {timeline.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                No Khata bills or payments recorded yet for {customer.name}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {timeline.map((entry) =>
                  entry.kind === 'bill' ? (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/40 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Receipt className="h-3.5 w-3.5 text-amber-600" />
                          <span>Bill #{entry.data.billNumber}</span>
                          <span className="font-normal text-slate-500">
                            •{' '}
                            {new Date(entry.createdAt).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short'
                            })}
                          </span>
                        </div>
                        <span className="text-sm font-extrabold text-rose-700">
                          +{formatRupees(entry.data.udhaarAmount || entry.data.total)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 border-t border-amber-200/70 pt-2 text-xs">
                        {(entry.data.items || []).map((item, idx) => (
                          <div
                            key={`${entry.id}-${idx}`}
                            className="flex items-center justify-between text-slate-700"
                          >
                            <span>
                              {idx + 1}. <span className="font-semibold">{item.name}</span> ({item.qty}{' '}
                              {item.unit} x {formatRupees(item.unitPrice)})
                            </span>
                            <span className="font-bold">{formatRupees(item.lineTotal)}</span>
                          </div>
                        ))}
                        {entry.data.note && (
                          <div className="pt-1 text-[11px] italic text-slate-500">
                            Note: {entry.data.note}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-emerald-900">
                          Payment Received ({(entry.data.mode || 'cash').toUpperCase()})
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          {new Date(entry.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short'
                          })}
                        </div>
                      </div>
                      <span className="text-sm font-extrabold text-emerald-700">
                        -{formatRupees(entry.data.amount)}
                      </span>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
