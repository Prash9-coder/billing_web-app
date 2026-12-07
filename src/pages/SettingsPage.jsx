import { useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Store,
  Upload,
  Volume2,
  Wifi
} from 'lucide-react';
import {
  exportFullBackupJson,
  restoreFullBackupJson,
  saveSettingsLocal
} from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import { deliverWhatsAppMessage } from '../sync/whatsapp.js';
import {
  formatWhatsAppBillText,
  generateShopCode,
  WHATSAPP_TEMPLATE_STYLES
} from '../utils/billing.js';
import { VoiceInput } from '../components/VoiceInput.jsx';

export function SettingsPage({ settings, syncStatus, t }) {
  const [form, setForm] = useState(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncTestResult, setSyncTestResult] = useState(null);
  const [testingSync, setTestingSync] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState('');
  const [waTestResult, setWaTestResult] = useState(null);
  const [backupNotice, setBackupNotice] = useState(null);
  const restoreInputRef = useRef(null);

  const buildCleanedForm = () => ({
    ...form,
    shopCode: form.shopCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'KIRANA-101',
    upiPayeeName: form.upiPayeeName.trim() || form.shopName,
    ownerPin: form.ownerPin.replace(/\D/g, '').slice(0, 4)
  });

  const handleSave = async (e) => {
    e.preventDefault();
    const cleaned = buildCleanedForm();
    await saveSettingsLocal(cleaned, true);
    setForm(cleaned);
    await syncEngine.reconnect();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleTestSync = async () => {
    setTestingSync(true);
    setSyncTestResult(null);
    try {
      const cleaned = buildCleanedForm();
      const res = await syncEngine.testConnection(cleaned);
      setSyncTestResult(res);
    } finally {
      setTestingSync(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setWaTestResult(null);
    const cleaned = buildCleanedForm();
    const res = await deliverWhatsAppMessage({
      phone: waTestPhone,
      message: `Test receipt from ${cleaned.shopName}. Direct WhatsApp sending is working!`,
      settings: cleaned,
      billNumber: 'TEST-01',
      total: 10
    });
    setWaTestResult(
      res.ok
        ? { ok: true, text: res.method === 'api' ? `Test sent directly to ${res.to}!` : 'Opened WhatsApp link.' }
        : { ok: false, text: res.error }
    );
  };

  const handleDownloadBackup = async () => {
    const json = await exportFullBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kiranabill-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await restoreFullBackupJson(text);
      setBackupNotice('Backup restored cleanly!');
    } catch {
      setBackupNotice('Invalid backup JSON file.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <form onSubmit={handleSave} className="space-y-4">
        {/* Shop Details */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-teal-700" />
              <h2 className="text-lg font-extrabold text-slate-900">{t.shopDetails}</h2>
            </div>
            {savedNotice && (
              <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <Check className="h-3.5 w-3.5" /> Saved!
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shop Name (English)
              </label>
              <VoiceInput
                type="text"
                voiceKind="title"
                voiceLabel="Shop Name English"
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shop Name (తెలుగు)
              </label>
              <VoiceInput
                type="text"
                voiceKind="telugu"
                voiceLabel="Shop Name Telugu"
                value={form.shopNameTe ?? ''}
                onChange={(e) => setForm({ ...form, shopNameTe: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shop UPI ID (for Live Exact-Amount QR)
              </label>
              <VoiceInput
                type="text"
                voiceKind="upi"
                voiceLabel="Shop UPI ID"
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                placeholder="e.g. 9848012345@ybl or Soundbox Merchant UPI"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shop Phone (shown on WhatsApp Bills)
              </label>
              <VoiceInput
                type="tel"
                voiceKind="digits"
                voiceLabel="Shop Phone"
                value={form.ownerPhone ?? ''}
                onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                placeholder="e.g. 9848012345"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shop Address
              </label>
              <VoiceInput
                type="text"
                voiceKind="title"
                voiceLabel="Shop Address"
                value={form.shopAddress}
                onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                placeholder="Main Road, Area"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                {t.languageLabel}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'en', label: 'English' },
                  { id: 'te', label: 'తెలుగు' }
                ].map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => setForm({ ...form, language: lang.id })}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      form.language === lang.id
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Volume2 className="h-4 w-4 text-teal-700" />
                Beep Sound
              </span>
              <input
                type="checkbox"
                checked={form.beepEnabled}
                onChange={(e) => setForm({ ...form, beepEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Volume2 className="h-4 w-4 text-indigo-700" />
                Spoken Bill Alert
              </span>
              <input
                type="checkbox"
                checked={form.voiceConfirmEnabled !== false}
                onChange={(e) => setForm({ ...form, voiceConfirmEnabled: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
          </div>
        </div>

        {/* Owner PIN & Staff Lock */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-teal-700" />
            <h2 className="text-lg font-extrabold text-slate-900">Owner PIN & Helper Lock</h2>
          </div>
          <p className="text-xs text-slate-500">
            Set a 4-digit PIN so staff on Counter 2 can bill & view stock without seeing profit
            margins, cancelling bills, or changing Setup. Leave empty to disable lock.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                4-Digit Owner PIN (optional)
              </label>
              <VoiceInput
                type="password"
                inputMode="numeric"
                voiceKind="digits"
                voiceLabel="Owner PIN"
                maxLength={4}
                value={form.ownerPin ?? ''}
                onChange={(e) => setForm({ ...form, ownerPin: e.target.value.replace(/\D/g, '') })}
                placeholder="e.g. 1234"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest"
              />
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-bold text-slate-800">
                Lock This Device as Helper Counter (Requires PIN to unlock)
              </span>
              <input
                type="checkbox"
                checked={Boolean(form.staffMode)}
                onChange={(e) => setForm({ ...form, staffMode: e.target.checked })}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
          </div>
        </div>

        {/* Direct WhatsApp Auto-Send (No WhatsApp App Open) */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-emerald-700" />
            <h2 className="text-lg font-extrabold text-slate-900">
              WhatsApp Direct Send (Without Opening WhatsApp)
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Browsers cannot send silently from personal WhatsApp for security reasons. Connect{' '}
            <strong>Meta WhatsApp Cloud API</strong> or a <strong>Webhook (AiSensy / Interakt / Twilio)</strong>{' '}
            to send receipts directly in the background when you tap WhatsApp Bill.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                WhatsApp Receipt Template Style
              </label>
              <select
                value={form.whatsappTemplateStyle ?? 'detailed'}
                onChange={(e) => setForm({ ...form, whatsappTemplateStyle: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
              >
                {WHATSAPP_TEMPLATE_STYLES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                WhatsApp Sending Mode
              </label>
              <select
                value={form.whatsappMode ?? 'link'}
                onChange={(e) => setForm({ ...form, whatsappMode: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
              >
                <option value="link">Free wa.me Link (Opens WhatsApp with pre-filled bill)</option>
                <option value="meta">Meta WhatsApp Cloud API (Auto-send in background)</option>
                <option value="webhook">Custom Webhook URL (AiSensy / Interakt / n8n)</option>
              </select>
            </div>
          </div>

          <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer text-xs font-bold text-teal-800">
              Preview Selected WhatsApp Receipt Template
            </summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 font-sans text-[11px] leading-relaxed text-slate-800">
              {formatWhatsAppBillText(
                {
                  billNumber: 'C1-1042',
                  createdAt: Date.now(),
                  customerName: 'Ramesh Garu',
                  customerPhone: '9848012345',
                  items: [
                    {
                      name: 'Sona Masoori Rice',
                      nameTe: 'సోనా మసూరి బియ్యం',
                      qty: 2,
                      unit: 'kg',
                      unitPrice: 58,
                      lineTotal: 116
                    },
                    {
                      name: 'Parle-G Gold 100g',
                      nameTe: 'పార్లే-జి బిస్కెట్',
                      qty: 3,
                      unit: 'pkt',
                      unitPrice: 10,
                      lineTotal: 30
                    }
                  ],
                  subtotal: 146,
                  discount: 6,
                  total: 140,
                  totalSavings: 18,
                  paymentMode: 'upi',
                  cashPaid: 0,
                  upiPaid: 140,
                  udhaarAmount: 0
                },
                form
              )}
            </pre>
          </details>

          {form.whatsappMode === 'meta' && (
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Phone Number ID
                </label>
                <VoiceInput
                  type="text"
                  voiceKind="digits"
                  voiceLabel="Phone Number ID"
                  value={form.whatsappPhoneNumberId ?? ''}
                  onChange={(e) => setForm({ ...form, whatsappPhoneNumberId: e.target.value })}
                  placeholder="From Meta Developers"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Access Token
                </label>
                <VoiceInput
                  type="password"
                  voiceKind="text"
                  voiceLabel="Access Token"
                  value={form.whatsappToken ?? ''}
                  onChange={(e) => setForm({ ...form, whatsappToken: e.target.value })}
                  placeholder="EAAG..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Template Name (optional)
                </label>
                <VoiceInput
                  type="text"
                  voiceKind="search"
                  voiceLabel="Template Name"
                  value={form.whatsappTemplateName ?? ''}
                  onChange={(e) => setForm({ ...form, whatsappTemplateName: e.target.value })}
                  placeholder="e.g. kirana_bill (or leave empty)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {form.whatsappMode === 'webhook' && (
            <div className="rounded-xl bg-slate-50 p-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Webhook Endpoint URL
              </label>
              <VoiceInput
                type="url"
                voiceKind="url"
                voiceLabel="Webhook URL"
                value={form.whatsappWebhookUrl ?? ''}
                onChange={(e) => setForm({ ...form, whatsappWebhookUrl: e.target.value })}
                placeholder="https://your-webhook-url..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          )}

          {form.whatsappMode !== 'link' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <VoiceInput
                wrapperClassName="w-48"
                type="tel"
                voiceKind="digits"
                voiceLabel="Test WhatsApp Phone"
                compact
                value={waTestPhone}
                onChange={(e) => setWaTestPhone(e.target.value)}
                placeholder="Test 10-digit mobile..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleTestWhatsApp}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                Test Direct WhatsApp Send
              </button>
              {waTestResult && (
                <span
                  className={`text-xs font-bold ${
                    waTestResult.ok ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {waTestResult.text}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 2-Device Live Sync Setup */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wifi className="h-5 w-5 text-teal-700" />
              <h2 className="text-lg font-extrabold text-slate-900">{t.twoDeviceSync}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testingSync}
                onClick={handleTestSync}
                className="flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {testingSync ? 'Testing...' : 'Test Sync Connection'}
              </button>
              <button
                type="button"
                onClick={() => void syncEngine.syncNow(true)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t.syncNow} ({syncStatus.pendingCount} queued)
              </button>
            </div>
          </div>

          {syncStatus.state !== 'connected' && (
            <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-extrabold">
                2-Device Sync Not Connected Yet ({syncStatus.pendingCount} changes waiting on this device)
              </p>
              {syncStatus.errorMessage && (
                <p className="font-semibold text-rose-700">{syncStatus.errorMessage}</p>
              )}
              <ul className="list-disc space-y-1 pl-4 text-[11px] text-amber-900">
                <li>
                  <strong>Option A (Easiest on Vercel):</strong> In Vercel Dashboard open{' '}
                  <strong>Storage → Connect Database → Upstash Redis</strong> (free) or{' '}
                  <strong>Supabase</strong> and redeploy. Built-in Live Server mode will start syncing
                  automatically on all phones using Shop Code <strong>{form.shopCode}</strong>.
                </li>
                <li>
                  <strong>Option B (Supabase Cloud):</strong> Switch Sync Backend below to{' '}
                  <strong>Supabase Cloud</strong>, paste your Supabase URL + Anon Key (run{' '}
                  <code>supabase/schema.sql</code> once in Supabase SQL Editor), click{' '}
                  <strong>Save Settings</strong>, then scan the QR code in <strong>Get App</strong>{' '}
                  from Device 2.
                </li>
              </ul>
            </div>
          )}

          {syncTestResult && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                syncTestResult.ok
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {syncTestResult.message}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                This Device Name
              </label>
              <VoiceInput
                type="text"
                voiceKind="title"
                voiceLabel="Device Name"
                value={form.deviceName}
                onChange={(e) => setForm({ ...form, deviceName: e.target.value })}
                placeholder="Counter 1 or Owner Phone"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Shared Shop Code (Use same on both devices)
              </label>
              <div className="flex gap-1.5">
                <VoiceInput
                  wrapperClassName="flex-1"
                  type="text"
                  voiceKind="search"
                  voiceLabel="Shop Code"
                  value={form.shopCode}
                  onChange={(e) => setForm({ ...form, shopCode: e.target.value.toUpperCase() })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold uppercase"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, shopCode: generateShopCode() })}
                  className="shrink-0 rounded-xl border border-slate-300 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  New
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Sync Backend</label>
              <select
                value={form.syncMode}
                onChange={(e) => setForm({ ...form, syncMode: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
              >
                <option value="builtin">Built-in Live Server (Node/Render)</option>
                <option value="supabase">Supabase Cloud (Recommended for Vercel)</option>
                <option value="offline">Offline Device Only</option>
              </select>
            </div>
          </div>

          {form.syncMode === 'builtin' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Custom Server URL (Leave blank if hosted together on same website)
              </label>
              <VoiceInput
                type="url"
                voiceKind="url"
                voiceLabel="Server URL"
                value={form.serverUrl}
                onChange={(e) => setForm({ ...form, serverUrl: e.target.value })}
                placeholder="https://your-kiranabill-server.onrender.com (optional)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          {form.syncMode === 'supabase' && (
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Supabase Project URL
                </label>
                <VoiceInput
                  type="url"
                  voiceKind="url"
                  voiceLabel="Supabase URL"
                  value={form.supabaseUrl ?? ''}
                  onChange={(e) => setForm({ ...form, supabaseUrl: e.target.value })}
                  placeholder="https://xxxx.supabase.co"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Supabase Anon Key
                </label>
                <VoiceInput
                  type="password"
                  voiceKind="text"
                  voiceLabel="Supabase Anon Key"
                  value={form.supabaseAnonKey ?? ''}
                  onChange={(e) => setForm({ ...form, supabaseAnonKey: e.target.value })}
                  placeholder="eyJhbGci..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-teal-800"
            >
              <Save className="h-4 w-4" />
              {t.saveSettings}
            </button>
          </div>
        </div>
      </form>

      {/* Backup & Restore */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-slate-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Data Backup & Restore (JSON)</h3>
              <p className="text-xs text-slate-500">
                Save a full copy of items, bills, expenses, and Khata on your phone/computer anytime
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download Backup
            </button>
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Restore Backup
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreBackup}
              className="hidden"
            />
          </div>
        </div>
        {backupNotice && <p className="mt-2 text-xs font-bold text-teal-700">{backupNotice}</p>}
      </div>
    </div>
  );
}
