import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  MessageCircle,
  QrCode,
  RefreshCw,
  Share,
  Smartphone,
  Wifi
} from 'lucide-react';
import { VoiceInput } from '../components/VoiceInput.jsx';

export function DownloadAppPage({
  settings,
  t,
  installPrompt,
  isInstalled,
  onTriggerInstall
}) {
  const [copied, setCopied] = useState(false);
  const [customPublicUrl, setCustomPublicUrl] = useState('');
  const [swReady, setSwReady] = useState(false);

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const protocol = typeof window !== 'undefined' ? window.location.protocol : '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const isHttps = protocol === 'https:';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => setSwReady(Boolean(reg)))
        .catch(() => {});
    }
  }, []);

  const effectiveBaseUrl = customPublicUrl.trim().replace(/\/+$/, '') || origin;

  const pairingParams = new URLSearchParams({
    shop: settings.shopCode,
    sync: settings.syncMode || 'builtin'
  });
  if (settings.syncMode === 'builtin' && settings.serverUrl?.trim()) {
    pairingParams.set('server', settings.serverUrl.trim());
  }
  if (settings.syncMode === 'supabase' && settings.supabaseUrl?.trim() && settings.supabaseAnonKey?.trim()) {
    pairingParams.set('sbUrl', settings.supabaseUrl.trim());
    pairingParams.set('sbKey', settings.supabaseAnonKey.trim());
  }
  const pairingUrl = `${effectiveBaseUrl}/?${pairingParams.toString()}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pairingUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const shareViaWhatsapp = () => {
    const text = encodeURIComponent(
      `Install ${settings.shopName} Kirana Billing App (No Play Store needed):\nOpen this link in Chrome/Safari and tap "Install App":\n${pairingUrl}\n\nShop Code: ${settings.shopCode}`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="rounded-2xl bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-teal-100">
              <Smartphone className="h-3.5 w-3.5" />
              Direct Web App Install • Zero Play Store
            </span>
            <h1 className="mt-3 text-2xl font-extrabold">{t.downloadTitle}</h1>
            <p className="mt-1 text-sm text-teal-100">{t.downloadSubtitle}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold">
              <span
                className={`rounded-full px-2.5 py-0.5 ${
                  swReady ? 'bg-emerald-500/25 text-emerald-100' : 'bg-white/10 text-teal-100'
                }`}
              >
                {swReady ? '✓ Offline Service Worker Ready' : 'Checking Service Worker...'}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 ${
                  isHttps
                    ? 'bg-emerald-500/25 text-emerald-100'
                    : 'bg-amber-500/25 text-amber-100'
                }`}
              >
                {isHttps ? '✓ HTTPS Active' : isLocalhost ? 'Localhost Mode' : 'HTTP (Non-HTTPS)'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    if ('caches' in window) {
                      const keys = await caches.keys();
                      await Promise.all(keys.map((k) => caches.delete(k)));
                    }
                    if ('serviceWorker' in navigator) {
                      const regs = await navigator.serviceWorker.getRegistrations();
                      await Promise.all(regs.map((r) => r.unregister()));
                    }
                  } finally {
                    window.location.reload();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-white hover:bg-white/25"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Force Update App (v2.0)</span>
              </button>
            </div>
          </div>

          <div>
            {isInstalled ? (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/20 px-4 py-3 text-sm font-bold text-emerald-200">
                <CheckCircle2 className="h-5 w-5" />
                <span>{t.alreadyInstalled}</span>
              </div>
            ) : installPrompt ? (
              <button
                type="button"
                onClick={onTriggerInstall}
                className="flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg transition hover:bg-amber-300 active:scale-95"
              >
                <Download className="h-5 w-5" />
                <span>{t.installAppBtn}</span>
              </button>
            ) : (
              <div className="max-w-xs rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs text-teal-50">
                {isSafari ? (
                  <>
                    <strong>Safari detected:</strong> Click <strong>Share → Add to Home Screen</strong>{' '}
                    (iPhone) or <strong>File → Add to Dock</strong> (Mac).
                  </>
                ) : (
                  <>
                    <strong>Chrome / Edge:</strong> Click the <strong>Install (⊕)</strong> icon on
                    the right side of the browser address bar, or Chrome menu <strong>⋮ → Install</strong>.
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {isLocalhost && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-xs">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-1.5">
              <h2 className="font-extrabold">
                Why does it open on localhost? / Phone lo enduku install avvatledhu?
              </h2>
              <p className="text-xs leading-relaxed">
                Ippudu mee website mee Mac lo <strong>{origin}</strong> meedha run avuthondhi.
                PWA app eppudu aa website URL nunde open avuthundhi — kabatti Mac lo install
                chesina app <strong>localhost</strong> lo ne open avuthundhi, and phone browser lo{' '}
                <strong>localhost</strong> open avvadhu!
              </p>
              <p className="text-xs font-bold leading-relaxed text-amber-900">
                Phones lo "Install App" & Camera Barcode Scanner pani cheyyalante ee project ni
                free ga HTTPS lo deploy cheyali (Render / Railway / Vercel). Deploy chesaka mee{' '}
                <code className="rounded bg-amber-100 px-1">https://...</code> URL open chesthe
                Direct App Install 1-tap lo work avuthundhi!
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-teal-700">
            <QrCode className="h-5 w-5" />
            <h2 className="text-lg font-extrabold text-slate-900">{t.pairSecondDevice}</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Scan this QR code with your 2nd phone camera. It opens the app already connected to Shop
            Code <strong className="text-slate-900">{settings.shopCode}</strong>.
          </p>

          <div className="mt-3">
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-teal-700" />
              Website URL for Phone QR (replace localhost with your live https:// URL)
            </label>
            <VoiceInput
              type="url"
              voiceKind="url"
              voiceLabel="Public Website URL"
              value={customPublicUrl}
              onChange={(e) => setCustomPublicUrl(e.target.value)}
              placeholder="https://your-shop-app.onrender.com"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none"
            />
            {!isHttps && !customPublicUrl && (
              <p className="mt-1 text-[11px] text-amber-700">
                Do not use plain HTTP IP (like 172.x / 192.x) on phones — browsers block camera &amp;
                app install unless it is <strong>https://</strong> (or <strong>localhost</strong> on Mac).
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-100 bg-slate-50 p-5">
            <QRCodeSVG value={pairingUrl} size={184} level="L" />
            <p className="mt-3 max-w-full truncate rounded-lg bg-slate-200 px-2.5 py-1 font-mono text-[11px] text-slate-800">
              {pairingUrl}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              <span className="rounded-lg bg-teal-100 px-3 py-1 font-mono text-xs font-extrabold text-teal-900">
                Shop Code: {settings.shopCode}
              </span>
              <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">
                {settings.syncMode === 'supabase'
                  ? 'Supabase Cloud Auto-Included'
                  : settings.syncMode === 'offline'
                    ? 'Offline Only (No Sync)'
                    : 'Built-in / Server Sync'}
              </span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyLink}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-4 w-4" />
              {copied ? 'Link Copied!' : 'Copy Pairing Link'}
            </button>
            <button
              type="button"
              onClick={shareViaWhatsapp}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Send to 2nd Phone
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Download className="h-4 w-4 text-teal-700" />
              Android Phone (Chrome) — No Play Store
            </h3>
            <ol className="mt-2.5 space-y-2 text-sm text-slate-600">
              <li>
                1. Deploy this app once to get a live <strong>https://</strong> link (e.g. Render /
                Railway — free tier).
              </li>
              <li>
                2. Open that <strong>https://</strong> link in <strong>Google Chrome</strong> on
                your Android phone.
              </li>
              <li>
                3. Tap <strong>Install App</strong> (or Chrome menu <strong>⋮ → Install app</strong>
                ). It installs as a real standalone app icon with camera barcode scanning!
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Share className="h-4 w-4 text-indigo-700" />
              iPhone / iPad (Safari)
            </h3>
            <ol className="mt-2.5 space-y-2 text-sm text-slate-600">
              <li>
                1. Open your live <strong>https://</strong> link in <strong>Safari</strong>.
              </li>
              <li>
                2. Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom.
              </li>
              <li>
                3. Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-center gap-1.5 font-bold">
              <Wifi className="h-4 w-4 text-amber-700" />
              Why HTTPS is mandatory for Phones
            </div>
            <p className="mt-1 leading-relaxed">
              Chrome &amp; Safari block PWA install prompts and phone cameras on plain HTTP IP URLs
              like <code className="rounded bg-amber-100 px-1">http://192.168.x.x</code>. Once
              hosted on HTTPS (Render/Railway/Vercel), both <strong>Install App</strong> and{' '}
              <strong>Camera Barcode Scanner</strong> work immediately on both shop phones.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
