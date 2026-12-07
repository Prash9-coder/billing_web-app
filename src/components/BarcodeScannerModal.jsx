import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  Keyboard,
  Plus,
  Repeat,
  ShoppingCart,
  X
} from 'lucide-react';
import { formatRupees } from '../utils/billing.js';
import { VoiceInput } from './VoiceInput.jsx';

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  cartCount = 0,
  cartTotal = 0,
  defaultContinuous = true
}) {
  const [continuous, setContinuous] = useState(defaultContinuous);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState(null);
  const [manualHint, setManualHint] = useState(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lastFeedback, setLastFeedback] = useState(null);
  const [sessionScanCount, setSessionScanCount] = useState(0);

  const scannerRef = useRef(null);
  const lastScannedRef = useRef({ code: '', at: 0 });
  const continuousRef = useRef(continuous);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);

  continuousRef.current = continuous;
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const regionId = 'kirana-barcode-reader';
    const scanner = new Html5Qrcode(regionId);
    scannerRef.current = scanner;
    setContinuous(defaultContinuous);
    setCameraError(null);
    setManualHint(null);
    setManualCode('');
    setTorchOn(false);
    setTorchSupported(false);
    setLastFeedback(null);
    setSessionScanCount(0);
    lastScannedRef.current = { code: '', at: 0 };

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setCameraError(
            'Camera requires HTTPS (or localhost). You can still type/paste barcode below or use a USB/Bluetooth scanner gun.'
          );
          return;
        }

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: { width: 250, height: 150 },
            aspectRatio: 1.5
          },
          (decodedText) => {
            if (cancelled) return;
            const clean = decodedText.trim();
            if (!clean) return;

            const now = Date.now();
            if (lastScannedRef.current.code === clean && now - lastScannedRef.current.at < 1500) {
              return;
            }
            lastScannedRef.current = { code: clean, at: now };

            const result = onScanRef.current(clean);
            setManualHint(null);
            if (result.matched) {
              setSessionScanCount((c) => c + 1);
            }
            setLastFeedback({
              code: clean,
              text: result.matched
                ? `Added to Bill: ${result.label ?? clean}`
                : `New barcode: ${clean}`,
              matched: result.matched
            });

            if (!continuousRef.current || !result.matched) {
              onCloseRef.current();
            }
          },
          () => {}
        );

        try {
          const capabilities = scanner.getRunningTrackCameraCapabilities();
          const torch = capabilities.torchFeature();
          if (torch.isSupported()) {
            setTorchSupported(true);
          }
        } catch {
          // Torch not available on all devices
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to start camera';
          setCameraError(
            `${msg}. Allow camera permission in browser settings, or enter the barcode manually below.`
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      const active = scannerRef.current;
      scannerRef.current = null;
      if (active) {
        active
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              active.clear();
            } catch {
              // ignore cleanup errors
            }
          });
      }
    };
  }, [open, defaultContinuous]);

  if (!open) return null;

  const toggleTorch = async () => {
    const active = scannerRef.current;
    if (!active) return;
    try {
      const capabilities = active.getRunningTrackCameraCapabilities();
      const torch = capabilities.torchFeature();
      const next = !torchOn;
      await torch.apply(next);
      setTorchOn(next);
    } catch {
      // Ignore torch toggle failure
    }
  };

  const handleRepeatLast = () => {
    if (!lastFeedback?.matched || !lastFeedback.code) return;
    const result = onScan(lastFeedback.code);
    if (result.matched) {
      setSessionScanCount((c) => c + 1);
      setLastFeedback({
        code: lastFeedback.code,
        text: `Added +1: ${result.label ?? lastFeedback.code}`,
        matched: true
      });
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) {
      if (lastFeedback?.matched) {
        setManualHint('Camera scan already added this item to Current Bill! Tap "Done — View Bill" below or "+1 More".');
      } else {
        setManualHint('Enter or paste a barcode number first, or scan with the camera above.');
      }
      return;
    }
    setManualHint(null);
    const result = onScan(clean);
    setManualCode('');
    if (result.matched) {
      setSessionScanCount((c) => c + 1);
    }
    setLastFeedback({
      code: clean,
      text: result.matched ? `Added to Bill: ${result.label ?? clean}` : `New barcode: ${clean}`,
      matched: result.matched
    });
    if (!continuous || !result.matched) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
      <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-teal-700 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5" />
            <h2 className="font-bold">Barcode Scanner</h2>
            {sessionScanCount > 0 && (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-extrabold">
                +{sessionScanCount} scanned
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  torchOn ? 'bg-amber-400 text-slate-900' : 'bg-teal-800 text-white hover:bg-teal-900'
                }`}
              >
                <Flashlight className="mr-1 inline h-4 w-4" />
                {torchOn ? 'Light On' : 'Flash'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-teal-800 p-1.5 text-white hover:bg-teal-900"
              aria-label="Close scanner"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-3 p-4">
          {defaultContinuous && (
            <div className="flex items-center justify-between rounded-xl bg-slate-100 px-3 py-2">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <Repeat className="h-4 w-4 text-teal-700" />
                <span>Continuous multi-item scan</span>
              </div>
              <button
                type="button"
                onClick={() => setContinuous((v) => !v)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  continuous ? 'bg-teal-600 text-white' : 'bg-slate-300 text-slate-700'
                }`}
              >
                {continuous ? 'ON' : 'OFF'}
              </button>
            </div>
          )}

          {cameraError ? (
            <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p>{cameraError}</p>
              {typeof window !== 'undefined' &&
                window.location.hostname !== 'localhost' &&
                window.location.hostname !== '127.0.0.1' &&
                window.location.protocol !== 'https:' && (
                  <a
                    href={`http://localhost:${window.location.port || '3001'}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-amber-800"
                  >
                    On this Mac? Open http://localhost:{window.location.port || '3001'}
                  </a>
                )}
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl bg-slate-900">
              <div id="kirana-barcode-reader" className="min-h-[220px] w-full" />
            </div>
          )}

          {lastFeedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold ${
                lastFeedback.matched
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">{lastFeedback.text}</span>
              </div>
              {lastFeedback.matched && (
                <button
                  type="button"
                  onClick={handleRepeatLast}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-extrabold text-white hover:bg-emerald-800 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />1 More
                </button>
              )}
            </div>
          )}

          {defaultContinuous && (
            <button
              type="button"
              onClick={onClose}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-teal-800 active:scale-[0.99]"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>
                {cartCount > 0
                  ? `Done Scanning • View Bill (${cartCount} items • ${formatRupees(cartTotal)})`
                  : 'Close Scanner'}
              </span>
            </button>
          )}

          <div className="border-t border-slate-100 pt-2.5">
            <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
              Manual Barcode Entry (optional, if barcode is scratched)
            </p>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Keyboard className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <VoiceInput
                  type="text"
                  voiceKind="digits"
                  voiceLabel="Barcode Digits"
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    if (manualHint) setManualHint(null);
                  }}
                  placeholder="Type or speak barcode digits..."
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  manualCode.trim()
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-slate-200 text-slate-500 hover:bg-slate-300'
                }`}
              >
                Add Code
              </button>
            </form>
            {manualHint && (
              <p className="mt-1.5 text-xs font-medium text-amber-800">{manualHint}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
