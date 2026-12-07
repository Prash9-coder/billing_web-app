import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Clock,
  Mic,
  MicOff,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  PlusCircle,
  Scale,
  Search,
  ShoppingCart,
  Trash2
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx';
import { CheckoutModal } from '../components/CheckoutModal.jsx';
import { LooseItemWeightModal } from '../components/LooseItemWeightModal.jsx';
import { MiscItemModal } from '../components/MiscItemModal.jsx';
import { PendingPaymentModal } from '../components/PendingPaymentModal.jsx';
import { QuickAddProductModal } from '../components/QuickAddProductModal.jsx';
import { VoiceInput } from '../components/VoiceInput.jsx';
import { startVoiceDictation, subscribeVoiceState } from '../utils/voice.js';
import {
  cancelPendingPaymentLocal,
  completeBillLocal,
  db,
  markPendingPaymentPaidLocal,
  saveCustomerLocal,
  savePendingPaymentLocal,
  saveProductLocal,
  saveSettingsLocal
} from '../db/localDb.js';
import { playCheckoutChime, playScanBeep, speakBillConfirmation } from '../sync/sound.js';
import { syncEngine } from '../sync/syncEngine.js';
import {
  computeCartTotals,
  computeLinePricing,
  formatRupees,
  generateId,
  getExpiryStatus,
  parseVoiceItemQuery,
  roundCurrency,
  roundStock
} from '../utils/billing.js';

export function PosPage({ settings, t, ownerUnlocked = true }) {
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const heldBills = useLiveQuery(() => db.heldBills.orderBy('createdAt').toArray(), [], []);
  const pendingPayments = useLiveQuery(
    () => db.pendingPayments.where('status').equals('waiting').toArray(),
    [],
    []
  );
  const customers = useLiveQuery(() => db.customers.toArray(), [], []);

  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('QUICK');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [activePendingPayment, setActivePendingPayment] = useState(null);
  const [miscOpen, setMiscOpen] = useState(false);
  const [weightProduct, setWeightProduct] = useState(null);
  const [unknownBarcode, setUnknownBarcode] = useState(undefined);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    return subscribeVoiceState((s) => {
      setListening(s.activeId === 'pos-billing-search' && s.status === 'listening');
    });
  }, []);
  const [toast, setToast] = useState(null);

  const scanBufferRef = useRef({ text: '', lastAt: 0 });
  const toastTimerRef = useRef(null);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set();
    for (const p of activeProducts) {
      if (p.category) set.add(p.category);
    }
    return ['QUICK', 'ALL', ...Array.from(set)];
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.nameTe ?? ''} ${p.aliases ?? ''} ${p.barcode ?? ''} ${p.category}`.toLowerCase();
        return hay.includes(q);
      }
      if (selectedCategory === 'QUICK') return p.isLoose || p.quickFavorite;
      if (selectedCategory === 'ALL') return true;
      return p.category === selectedCategory;
    });
  }, [activeProducts, search, selectedCategory]);

  const totals = useMemo(() => computeCartTotals(cart, discount), [cart, discount]);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  };

  const addProductToCart = (product, qty = 1, lineTotalOverride) => {
    playScanBeep(settings.beepEnabled);
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (item) => item.productId === product.id && lineTotalOverride === undefined
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        const cur = next[existingIdx];
        const newQty = roundStock(cur.qty + qty);
        const pricing = computeLinePricing(product, newQty);
        next[existingIdx] = {
          ...cur,
          qty: newQty,
          lineTotal: pricing.lineTotal,
          savings: pricing.savings,
          packDealApplied: pricing.packDealApplied
        };
        return next;
      }
      const pricing =
        lineTotalOverride !== undefined
          ? {
              lineTotal: roundCurrency(lineTotalOverride),
              savings:
                product.mrp && product.mrp > product.price
                  ? roundCurrency(Math.max(0, qty * product.mrp - lineTotalOverride))
                  : 0,
              packDealApplied: false
            }
          : computeLinePricing(product, qty);
      return [
        ...prev,
        {
          lineId: generateId('line'),
          productId: product.id,
          name: product.name,
          nameTe: product.nameTe,
          barcode: product.barcode,
          unitPrice: product.price,
          mrp: product.mrp,
          packQty: product.packQty,
          packPrice: product.packPrice,
          qty,
          unit: product.unit,
          lineTotal: pricing.lineTotal,
          savings: pricing.savings,
          packDealApplied: pricing.packDealApplied,
          costPrice: product.costPrice
        }
      ];
    });
    const label = settings.language === 'te' && product.nameTe ? product.nameTe : product.name;
    showToast(`+ ${label} (${qty} ${product.unit})`);
  };

  const handleBarcodeLookup = (code) => {
    const clean = code.trim();
    const match = activeProducts.find((p) => p.barcode?.trim() === clean);
    if (match) {
      addProductToCart(match, 1);
      return { matched: true, label: `${match.name} • ${formatRupees(match.price)}` };
    }
    setUnknownBarcode(clean);
    setQuickAddOpen(true);
    return { matched: false };
  };

  const handleBarcodeLookupRef = useRef(handleBarcodeLookup);
  handleBarcodeLookupRef.current = handleBarcodeLookup;

  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const isTypingField =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isTypingField || scannerOpen || checkoutOpen || quickAddOpen) return;

      const now = Date.now();
      if (now - scanBufferRef.current.lastAt > 120) {
        scanBufferRef.current.text = '';
      }
      scanBufferRef.current.lastAt = now;

      if (e.key === 'Enter') {
        const code = scanBufferRef.current.text.trim();
        scanBufferRef.current.text = '';
        if (code.length >= 4) {
          e.preventDefault();
          handleBarcodeLookupRef.current(code);
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        scanBufferRef.current.text += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scannerOpen, checkoutOpen, quickAddOpen]);

  const updateLineQty = (lineId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.lineId !== lineId) return item;
          const step = item.unit === 'kg' || item.unit === 'L' ? 0.25 * delta : delta;
          const nextQty = roundStock(item.qty + step);
          if (nextQty <= 0) return null;
          const prod = activeProducts.find((p) => p.id === item.productId) || {
            price: item.unitPrice,
            mrp: item.mrp,
            packQty: item.packQty,
            packPrice: item.packPrice
          };
          const pricing = computeLinePricing(prod, nextQty);
          return {
            ...item,
            qty: nextQty,
            lineTotal: pricing.lineTotal,
            savings: pricing.savings,
            packDealApplied: pricing.packDealApplied
          };
        })
        .filter((x) => x !== null)
    );
  };

  const handleVoiceSearch = () => {
    startVoiceDictation({
      id: 'pos-billing-search',
      lang: settings.language === 'te' ? 'te-IN' : 'en-IN',
      label: 'Billing Search & Item',
      onInterim: (spoken) => {
        setSearch(spoken);
      },
      onFinal: (spoken) => {
        const parsed = parseVoiceItemQuery(spoken, activeProducts);
        if (parsed.product) {
          addProductToCart(parsed.product, parsed.qty);
          setSearch('');
        } else {
          setSearch(parsed.queryText || spoken);
          showToast(`Heard: "${spoken}"`);
        }
      },
      onError: (msg) => {
        showToast(msg);
      }
    });
  };

  const handleHoldBill = async () => {
    if (cart.length === 0) return;
    const held = {
      id: generateId('hold'),
      label: `Customer ${heldBills.length + 1}`,
      items: cart,
      discount,
      createdAt: Date.now()
    };
    await db.heldBills.put(held);
    setCart([]);
    setDiscount(0);
    setMobileCartOpen(false);
    showToast(`Held: ${held.label}`);
  };

  const handleResumeHeldBill = async (held) => {
    if (cart.length > 0) {
      await handleHoldBill();
    }
    setCart(held.items);
    setDiscount(held.discount);
    await db.heldBills.delete(held.id);
    showToast(`Resumed: ${held.label}`);
  };

  const handleProductCardTap = (product) => {
    if (product.unit === 'kg' || product.unit === 'L') {
      setWeightProduct(product);
    } else {
      addProductToCart(product, 1);
    }
  };

  const handleConfirmBill = async (bill) => {
    await completeBillLocal(bill);
    playCheckoutChime(settings.beepEnabled);
    speakBillConfirmation(bill.total, settings.language, settings.voiceConfirmEnabled);
    void syncEngine.syncNow();
  };

  return (
    <div className="flex h-full flex-col lg:flex-row lg:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3 pb-24 lg:pb-4">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-teal-800 active:scale-95"
          >
            <Camera className="h-5 w-5" />
            <span>{t.scanBarcode}</span>
          </button>

          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  const exactBarcode = activeProducts.find((p) => p.barcode === search.trim());
                  if (exactBarcode) {
                    addProductToCart(exactBarcode, 1);
                    setSearch('');
                  } else if (filteredProducts.length === 1) {
                    handleProductCardTap(filteredProducts[0]);
                    setSearch('');
                  }
                }
              }}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-11 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleVoiceSearch}
              title={t.voiceSearch}
              className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 transition ${
                listening
                  ? 'animate-pulse bg-rose-100 text-rose-700'
                  : 'text-slate-500 hover:bg-slate-200 hover:text-teal-700'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMiscOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100 active:scale-95"
          >
            <PlusCircle className="h-4 w-4" />
            <span>{t.miscQuickAdd}</span>
          </button>
        </div>

        {pendingPayments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
            <span className="flex shrink-0 items-center gap-1 text-xs font-extrabold uppercase text-amber-900">
              <Clock className="h-3.5 w-3.5" />
              {t.waitingPayments}:
            </span>
            {pendingPayments.map((pp) => (
              <button
                key={pp.id}
                type="button"
                onClick={() => setActivePendingPayment(pp)}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-extrabold text-amber-950 shadow-xs hover:bg-amber-100"
              >
                <span>
                  #{pp.billNumber} • {formatRupees(pp.upiAmount)}
                </span>
              </button>
            ))}
          </div>
        )}

        {heldBills.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2">
            <span className="shrink-0 text-xs font-bold uppercase text-indigo-800">{t.heldBills}:</span>
            {heldBills.map((hb) => (
              <button
                key={hb.id}
                type="button"
                onClick={() => handleResumeHeldBill(hb)}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-indigo-900 shadow-xs hover:bg-indigo-100"
              >
                <PlayCircle className="h-3.5 w-3.5 text-indigo-600" />
                <span>
                  {hb.label} ({hb.items.length})
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat === 'QUICK' ? `⚡ ${t.quickLooseItems}` : cat === 'ALL' ? t.allItems : cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((product) => {
            const isLow = product.stock <= product.lowStockThreshold && product.stock > 0;
            const isOut = product.stock <= 0;
            const exp = getExpiryStatus(product.expiryDate);
            const title =
              settings.language === 'te' && product.nameTe ? product.nameTe : product.name;
            const sub = settings.language === 'te' && product.nameTe ? product.name : product.nameTe;

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => handleProductCardTap(product)}
                className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-xs transition hover:border-teal-500 hover:shadow-md active:scale-[0.97]"
              >
                <div>
                  <div className="flex items-start justify-between gap-1">
                    <span className="line-clamp-2 text-sm font-bold text-slate-900 group-hover:text-teal-800">
                      {title}
                    </span>
                    {(product.unit === 'kg' || product.unit === 'L') && (
                      <Scale className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                  </div>
                  {sub && <p className="mt-0.5 truncate text-[11px] text-slate-500">{sub}</p>}
                  {(product.packQty > 1 && product.packPrice > 0) || (exp && exp.status !== 'ok') ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {product.packQty > 1 && product.packPrice > 0 && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                          {product.packQty} = {formatRupees(product.packPrice)}
                        </span>
                      )}
                      {exp && exp.status !== 'ok' && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            exp.status === 'expired'
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-200 text-amber-950'
                          }`}
                        >
                          {exp.status === 'expired' ? 'Expired' : `Exp ${exp.daysLeft}d`}
                        </span>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <span className="text-base font-extrabold text-teal-700">
                      {formatRupees(product.price)}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">/{product.unit}</span>
                  </div>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      isOut
                        ? 'bg-rose-100 text-rose-700'
                        : isLow
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isOut ? '0 left' : `${product.stock} ${product.unit}`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {filteredProducts.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-semibold text-slate-600">No matching items found.</p>
            <button
              type="button"
              onClick={() => {
                setUnknownBarcode(undefined);
                setQuickAddOpen(true);
              }}
              className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white"
            >
              + {t.addProduct}
            </button>
          </div>
        )}
      </div>

      <div
        className={`${
          mobileCartOpen
            ? 'fixed inset-0 z-40 flex flex-col bg-white p-4'
            : 'hidden lg:flex lg:w-[370px] lg:shrink-0 lg:flex-col lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:shadow-sm'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-teal-700" />
            <h2 className="font-bold text-slate-900">
              {t.cartTitle} ({cart.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {cart.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleHoldBill}
                  className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  {t.holdCurrentBill}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setDiscount(0);
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  {t.clearCart}
                </button>
              </>
            )}
            {mobileCartOpen && (
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 lg:hidden"
              >
                Close
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {cart.length === 0 ? (
            <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center text-slate-400">
              <ShoppingCart className="h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">{t.emptyCart}</p>
              <p className="mt-1 max-w-[240px] text-xs">{t.emptyCartSub}</p>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.lineId}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {settings.language === 'te' && item.nameTe ? item.nameTe : item.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatRupees(item.unitPrice)}/{item.unit}
                    {item.packDealApplied && (
                      <span className="ml-1.5 rounded bg-teal-100 px-1 py-0.5 text-[10px] font-bold text-teal-800">
                        Pack Deal
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateLineQty(item.lineId, -1)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[46px] text-center text-xs font-extrabold text-slate-900">
                    {item.qty} {item.unit}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateLineQty(item.lineId, 1)}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="min-w-[58px] text-right">
                  <p className="text-sm font-extrabold text-slate-900">
                    {formatRupees(item.lineTotal)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCart((prev) => prev.filter((x) => x.lineId !== item.lineId))}
                    className="text-slate-400 hover:text-rose-600"
                    aria-label="Remove item"
                  >
                    <Trash2 className="ml-auto h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="space-y-2.5 border-t border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{t.subtotal}</span>
            <span className="font-bold">{formatRupees(totals.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>{t.discount} (₹)</span>
            <VoiceInput
              wrapperClassName="w-28"
              type="number"
              voiceKind="number"
              voiceLabel="Discount"
              compact
              min="0"
              value={discount || ''}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              placeholder="0"
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-xs font-bold"
            />
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
            <span>{t.total}</span>
            <span className="text-xl text-teal-700">{formatRupees(totals.total)}</span>
          </div>
          {totals.totalSavings > 0 && (
            <div className="rounded-lg bg-emerald-50 px-2.5 py-1 text-center text-xs font-extrabold text-emerald-800">
              {t.youSaved}: {formatRupees(totals.totalSavings)}
            </div>
          )}

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => setCheckoutOpen(true)}
            className="w-full rounded-xl bg-teal-700 py-3.5 text-base font-extrabold text-white shadow-md transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t.checkout} • {formatRupees(totals.total)}
          </button>
        </div>
      </div>

      {!mobileCartOpen && cart.length > 0 && (
        <div className="fixed bottom-16 left-3 right-3 z-30 flex items-center gap-2 rounded-2xl bg-slate-900 p-2.5 text-white shadow-xl lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex flex-1 items-center justify-between px-2 text-left"
          >
            <div>
              <p className="text-xs text-slate-300">{cart.length} items • Tap to view</p>
              <p className="text-lg font-extrabold">{formatRupees(totals.total)}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={handleHoldBill}
            className="rounded-xl bg-slate-800 px-3 py-2.5 text-xs font-bold text-indigo-300"
          >
            {t.holdCurrentBill}
          </button>
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="rounded-xl bg-teal-500 px-4 py-2.5 text-sm font-extrabold text-slate-950"
          >
            {t.checkout} →
          </button>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeLookup}
        cartCount={cart.length}
        cartTotal={totals.total}
      />

      <LooseItemWeightModal
        product={weightProduct}
        onClose={() => setWeightProduct(null)}
        onConfirm={(prod, qty, override) => addProductToCart(prod, qty, override)}
      />

      <MiscItemModal
        open={miscOpen}
        onClose={() => setMiscOpen(false)}
        onAdd={(name, price) => {
          playScanBeep(settings.beepEnabled);
          setCart((prev) => [
            ...prev,
            {
              lineId: generateId('line'),
              productId: generateId('misc'),
              name,
              unitPrice: price,
              qty: 1,
              unit: 'pcs',
              lineTotal: price
            }
          ]);
          showToast(`+ ${name} (${formatRupees(price)})`);
        }}
      />

      <QuickAddProductModal
        open={quickAddOpen}
        initialBarcode={unknownBarcode}
        ownerUnlocked={ownerUnlocked}
        onClose={() => {
          setQuickAddOpen(false);
          setUnknownBarcode(undefined);
        }}
        onSave={async (prod) => {
          await saveProductLocal(prod);
          void syncEngine.syncNow();
          addProductToCart(prod, 1);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cart}
        subtotal={totals.subtotal}
        discount={totals.discount}
        total={totals.total}
        totalSavings={totals.totalSavings}
        customers={customers}
        settings={settings}
        t={t}
        onClose={() => setCheckoutOpen(false)}
        onCreateCustomer={async (cust) => {
          await saveCustomerLocal(cust);
          void syncEngine.syncNow();
        }}
        onSaveUpiId={async (upiId) => {
          await saveSettingsLocal({ ...settings, upiId }, true);
          void syncEngine.syncNow();
        }}
        onParkPendingPayment={async (pending) => {
          await savePendingPaymentLocal(pending);
          void syncEngine.syncNow();
          showToast(`Waiting for ${formatRupees(pending.upiAmount)} (#${pending.billNumber})`);
        }}
        onConfirmBill={handleConfirmBill}
        onDoneAndClear={() => {
          setCheckoutOpen(false);
          setMobileCartOpen(false);
          setCart([]);
          setDiscount(0);
        }}
      />

      <PendingPaymentModal
        pending={activePendingPayment}
        settings={settings}
        t={t}
        onClose={() => setActivePendingPayment(null)}
        onVerifyPaid={async (pending, bill) => {
          await markPendingPaymentPaidLocal(pending, bill);
          playCheckoutChime(settings.beepEnabled);
          speakBillConfirmation(bill.total, settings.language, settings.voiceConfirmEnabled);
          void syncEngine.syncNow();
        }}
        onMoveToCart={async (pending) => {
          if (cart.length > 0) {
            await handleHoldBill();
          }
          setCart(pending.items);
          setDiscount(pending.discount);
          await cancelPendingPaymentLocal(pending);
          setActivePendingPayment(null);
          void syncEngine.syncNow();
          showToast(`Moved #${pending.billNumber} back to cart`);
        }}
        onCancelPending={async (pending) => {
          await cancelPendingPaymentLocal(pending);
          setActivePendingPayment(null);
          void syncEngine.syncNow();
          showToast(`Cancelled waiting bill #${pending.billNumber}`);
        }}
      />
    </div>
  );
}
