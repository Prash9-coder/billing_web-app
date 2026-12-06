import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { NavShell } from './components/NavShell.jsx';
import { db, ensureShopSettings, saveSettingsLocal } from './db/localDb.js';
import { TRANSLATIONS } from './i18n/translations.js';
import { CatalogPage } from './pages/CatalogPage.jsx';
import { DownloadAppPage } from './pages/DownloadAppPage.jsx';
import { KhataPage } from './pages/KhataPage.jsx';
import { PosPage } from './pages/PosPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { syncEngine } from './sync/syncEngine.js';

export function App() {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/download') {
      return 'download';
    }
    return 'pos';
  });
  const [installPrompt, setInstallPrompt] = useState(() =>
    typeof window !== 'undefined' ? window.__kbInstallPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [syncStatus, setSyncStatus] = useState({
    state: 'offline',
    activeDevices: 1,
    pendingCount: 0,
    lastSyncedAt: 0
  });

  useEffect(() => {
    void ensureShopSettings().then(() => syncEngine.start());
    const unsub = syncEngine.subscribe(setSyncStatus);

    if (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsInstalled(true);
    }

    if (window.__kbInstallPrompt) {
      setInstallPrompt(window.__kbInstallPrompt);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      window.__kbInstallPrompt = e;
      setInstallPrompt(e);
    };
    const onKbReady = () => {
      if (window.__kbInstallPrompt) {
        setInstallPrompt(window.__kbInstallPrompt);
      }
    };
    const onAppInstalled = () => {
      window.__kbInstallPrompt = null;
      setIsInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('kb-install-ready', onKbReady);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('kb-app-installed', onAppInstalled);

    return () => {
      unsub();
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('kb-install-ready', onKbReady);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('kb-app-installed', onAppInstalled);
    };
  }, []);

  if (!settings) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-xl font-black text-white">
            ₹
          </div>
          <p className="mt-3 text-sm font-bold text-slate-600">Loading KiranaBill POS...</p>
        </div>
      </div>
    );
  }

  const t = TRANSLATIONS[settings.language];

  const handleToggleLanguage = async () => {
    const next = {
      ...settings,
      language: settings.language === 'en' ? 'te' : 'en'
    };
    await saveSettingsLocal(next, false);
  };

  const handleTriggerInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setIsInstalled(true);
      setInstallPrompt(null);
    }
  };

  return (
    <NavShell
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab);
        if (typeof window !== 'undefined') {
          const targetPath = tab === 'download' ? '/download' : '/';
          if (window.location.pathname !== targetPath) {
            window.history.replaceState(null, '', targetPath + window.location.search);
          }
        }
      }}
      settings={settings}
      onToggleLanguage={handleToggleLanguage}
      syncStatus={syncStatus}
      t={t}
      showInstallBanner={!isInstalled}
      onGoToDownload={() => setActiveTab('download')}
    >
      {activeTab === 'pos' && <PosPage settings={settings} t={t} />}
      {activeTab === 'catalog' && <CatalogPage settings={settings} t={t} />}
      {activeTab === 'khata' && <KhataPage settings={settings} t={t} />}
      {activeTab === 'reports' && <ReportsPage settings={settings} t={t} />}
      {activeTab === 'download' && (
        <DownloadAppPage
          settings={settings}
          t={t}
          installPrompt={installPrompt}
          isInstalled={isInstalled}
          onTriggerInstall={handleTriggerInstall}
        />
      )}
      {activeTab === 'settings' && (
        <SettingsPage settings={settings} syncStatus={syncStatus} t={t} />
      )}
    </NavShell>
  );
}

export default App;
