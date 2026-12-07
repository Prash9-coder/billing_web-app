import {
  BarChart3,
  BookOpen,
  Download,
  Globe,
  History,
  Lock,
  Package,
  RefreshCw,
  ScanBarcode,
  Settings,
  Unlock,
  Wifi,
  WifiOff
} from 'lucide-react';

export function NavShell({
  activeTab,
  onSelectTab,
  settings,
  onToggleLanguage,
  syncStatus,
  t,
  showInstallBanner,
  onGoToDownload,
  ownerUnlocked,
  onToggleOwnerLock,
  children
}) {
  const navItems = [
    { id: 'pos', label: t.navPos, icon: ScanBarcode },
    { id: 'history', label: t.navHistory, icon: History },
    { id: 'catalog', label: t.navCatalog, icon: Package },
    { id: 'khata', label: t.navKhata, icon: BookOpen },
    { id: 'reports', label: t.navReports, icon: BarChart3 },
    { id: 'settings', label: t.navSettings, icon: Settings }
  ];

  const syncBadgeColor =
    syncStatus.state === 'connected'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : syncStatus.state === 'syncing'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur-xs lg:px-5">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-sm font-black text-white">
              ₹
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-slate-900">
                {settings.language === 'te' && settings.shopNameTe
                  ? settings.shopNameTe
                  : settings.shopName}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                {settings.deviceName} • Code: {settings.shopCode} • v2.1
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onGoToDownload}
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-extrabold transition ${
                activeTab === 'download'
                  ? 'bg-teal-700 text-white'
                  : showInstallBanner
                    ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title={t.navDownload}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{showInstallBanner ? 'Install App' : t.navDownload}</span>
            </button>

            {settings.ownerPin && (
              <button
                type="button"
                onClick={onToggleOwnerLock}
                className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                  ownerUnlocked
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
                title={ownerUnlocked ? 'Lock Owner PIN' : 'Unlock Owner PIN'}
              >
                {ownerUnlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{ownerUnlocked ? 'Owner' : 'Staff'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              title={syncStatus.errorMessage || '2-Device Sync Status'}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition hover:opacity-90 ${syncBadgeColor}`}
            >
              {syncStatus.state === 'connected' ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-600" />
              ) : syncStatus.state === 'syncing' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-600" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span className="hidden sm:inline">
                {syncStatus.state === 'connected'
                  ? `${syncStatus.activeDevices > 1 ? `${syncStatus.activeDevices} Devices Live` : t.syncConnected}`
                  : syncStatus.state === 'syncing'
                    ? t.syncSyncing
                    : `${t.syncOffline}${syncStatus.pendingCount > 0 ? ` (${syncStatus.pendingCount})` : ''}`}
              </span>
              <span className="sm:hidden">
                {syncStatus.state === 'connected'
                  ? `${syncStatus.activeDevices} Live`
                  : `${syncStatus.pendingCount || 'Off'}`}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLanguage}
              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
              title="Switch English / తెలుగు"
            >
              <Globe className="h-3.5 w-3.5 text-teal-700" />
              <span>{settings.language === 'en' ? 'తెలుగు' : 'EN'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-4 px-3 py-3 lg:px-5 lg:py-4">
        <aside className="hidden w-52 shrink-0 flex-col gap-1 lg:flex">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-bold transition ${
                activeTab === id
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSelectTab('download')}
            className={`mt-2 flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-bold transition ${
              activeTab === 'download'
                ? 'bg-teal-700 text-white shadow-sm'
                : 'border border-dashed border-slate-300 text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>{t.navDownload}</span>
          </button>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-xs lg:hidden">
        <div className="grid grid-cols-6 gap-0.5">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-bold transition ${
                activeTab === id ? 'bg-teal-50 text-teal-700' : 'text-slate-500'
              }`}
            >
              <Icon className="mb-0.5 h-4 w-4" />
              <span className="max-w-full truncate px-0.5">{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
