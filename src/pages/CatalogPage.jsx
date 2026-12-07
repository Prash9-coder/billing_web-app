import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Camera,
  Clock,
  Download,
  Edit3,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal.jsx';
import { QuickAddProductModal } from '../components/QuickAddProductModal.jsx';
import { VoiceInput } from '../components/VoiceInput.jsx';
import {
  bulkImportProductsLocal,
  db,
  deleteProductLocal,
  loadStarterCatalog,
  saveProductLocal
} from '../db/localDb.js';
import { syncEngine } from '../sync/syncEngine.js';
import {
  formatRupees,
  getExpiryStatus,
  parseProductsCsv,
  productsToCsv,
  roundStock
} from '../utils/billing.js';

export function CatalogPage({ settings, t, ownerUnlocked = true }) {
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [initialBarcode, setInitialBarcode] = useState(undefined);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [banner, setBanner] = useState(null);
  const fileInputRef = useRef(null);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const lowStockCount = useMemo(
    () => activeProducts.filter((p) => p.stock <= p.lowStockThreshold).length,
    [activeProducts]
  );

  const expiringCount = useMemo(
    () =>
      activeProducts.filter((p) => {
        const exp = getExpiryStatus(p.expiryDate);
        return exp && (exp.status === 'expired' || exp.status === 'soon');
      }).length,
    [activeProducts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (filter === 'low' && p.stock > p.lowStockThreshold) return false;
      if (filter === 'loose' && !p.isLoose) return false;
      if (filter === 'expiring') {
        const exp = getExpiryStatus(p.expiryDate);
        if (!exp || exp.status === 'ok') return false;
      }
      if (!q) return true;
      const hay = `${p.name} ${p.nameTe ?? ''} ${p.aliases ?? ''} ${p.barcode ?? ''} ${p.category}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeProducts, filter, search]);

  const handleExportCsv = () => {
    const csv = productsToCsv(activeProducts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kiranabill-products-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseProductsCsv(text);
    if (parsed.length > 0) {
      await bulkImportProductsLocal(parsed);
      void syncEngine.syncNow();
      setBanner(`Imported ${parsed.length} items successfully.`);
    } else {
      setBanner('No valid product rows found in CSV.');
    }
    e.target.value = '';
  };

  const handleQuickRestock = async (product, addQty) => {
    await saveProductLocal({
      ...product,
      stock: roundStock(product.stock + addQty)
    });
    void syncEngine.syncNow();
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">{t.navCatalog}</h1>
          <p className="text-xs text-slate-500">
            {activeProducts.length} items • {lowStockCount} {t.lowStock.toLowerCase()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Camera className="h-4 w-4 text-teal-700" />
            Scan Barcode
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" />
            {t.importCsv}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleImportCsv}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setInitialBarcode(undefined);
              setModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            {t.addProduct}
          </button>
        </div>
      </div>

      {banner && (
        <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-900">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <VoiceInput
            type="text"
            voiceKind="search"
            voiceLang={settings.language === 'te' ? 'te-IN' : 'en-IN'}
            voiceLabel="Search Stock"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `${t.allItems} (${activeProducts.length})` },
            { id: 'low', label: `${t.lowStock} (${lowStockCount})` },
            { id: 'expiring', label: `${t.expiringSoon} (${expiringCount})` },
            { id: 'loose', label: 'Loose / Quick' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {filtered.map((p) => {
          const isLow = p.stock <= p.lowStockThreshold;
          const exp = getExpiryStatus(p.expiryDate);
          return (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
            >
              <div className="min-w-[200px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Package className="h-4 w-4 shrink-0 text-teal-700" />
                  <span className="font-bold text-slate-900">
                    {settings.language === 'te' && p.nameTe ? p.nameTe : p.name}
                  </span>
                  {p.isLoose && (
                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      QUICK
                    </span>
                  )}
                  {p.packQty > 1 && p.packPrice > 0 && (
                    <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                      {p.packQty} = {formatRupees(p.packPrice)}
                    </span>
                  )}
                  {isLow && (
                    <span className="flex items-center gap-0.5 rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      <AlertTriangle className="h-3 w-3" />
                      {p.stock <= 0 ? t.outOfStock : t.lowStock}
                    </span>
                  )}
                  {exp && exp.status !== 'ok' && (
                    <span
                      className={`flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        exp.status === 'expired'
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-200 text-amber-950'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {exp.status === 'expired' ? 'Expired' : `Exp ${exp.daysLeft}d`}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {p.category} • {formatRupees(p.price)}/{p.unit}
                  {p.mrp && p.mrp > p.price ? ` (MRP ${formatRupees(p.mrp)})` : ''}
                  {p.barcode ? ` • Barcode: ${p.barcode}` : ''}
                  {p.expiryDate ? ` • Exp: ${p.expiryDate}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                    isLow ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {p.stock} {p.unit}
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickRestock(p, 10)}
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  title="Quick restock +10"
                >
                  +10
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(p);
                    setInitialBarcode(undefined);
                    setModalOpen(true);
                  }}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  aria-label="Edit item"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteProductLocal(p.id);
                    void syncEngine.syncNow();
                  }}
                  className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  aria-label="Delete item"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">No items match this filter.</p>
            <button
              type="button"
              onClick={async () => {
                const count = await loadStarterCatalog(true);
                void syncEngine.syncNow();
                setBanner(`Loaded ${count} starter kirana items.`);
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white"
            >
              <Sparkles className="h-4 w-4" />
              {t.loadStarterItems}
            </button>
          </div>
        )}
      </div>

      <QuickAddProductModal
        open={modalOpen}
        initialProduct={editingProduct}
        initialBarcode={initialBarcode}
        ownerUnlocked={ownerUnlocked}
        onClose={() => {
          setModalOpen(false);
          setEditingProduct(null);
          setInitialBarcode(undefined);
        }}
        onSave={async (prod) => {
          await saveProductLocal(prod);
          void syncEngine.syncNow();
        }}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        defaultContinuous={false}
        onScan={(code) => {
          const found = activeProducts.find((p) => p.barcode === code);
          if (found) {
            setEditingProduct(found);
            setInitialBarcode(undefined);
            setScannerOpen(false);
            setModalOpen(true);
            return { matched: true, label: found.name };
          }
          setEditingProduct(null);
          setInitialBarcode(code);
          setScannerOpen(false);
          setModalOpen(true);
          return { matched: false };
        }}
      />
    </div>
  );
}
