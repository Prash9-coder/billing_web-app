import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, X } from 'lucide-react';
import { NavShell } from './components/NavShell.jsx';
import { GlobalVoiceBanner, VoiceInput } from './components/VoiceInput.jsx';
import { db, ensureShopSettings, saveSettingsLocal } from './db/localDb.js';
import { TRANSLATIONS } from './i18n/translations.js';
import { BillHistoryPage } from './pages/BillHistoryPage.jsx';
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
  const [pinSessionUnlocked, setPinSessionUnlocked] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [pendingTabAfterUnlock, setPendingTabAfterUnlock] = useState(null);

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
          <p className="mt-3 text-sm font-bold text-slate-600">Loading Kalyani Kirana POS...</p>
        </div>
      </div>
    );
  }

  const t = TRANSLATIONS[settings.language];
  const hasPin = Boolean(settings.ownerPin && settings.ownerPin.length === 4);
  const ownerUnlocked = !hasPin || (!settings.staffMode && !pinModalOpen) || pinSessionUnlocked;

  const navigateTab = (tab) => {
    if (tab === 'settings' && hasPin && !ownerUnlocked) {
      setPendingTabAfterUnlock('settings');
      setPinInput('');
      setPinError(false);
      setPinModalOpen(true);
      return;
    }
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const targetPath = tab === 'download' ? '/download' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath + window.location.search);
      }
    }
  };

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

  const handleToggleOwnerLock = () => {
    if (ownerUnlocked) {
      setPinSessionUnlocked(false);
      if (!settings.staffMode) {
        void saveSettingsLocal({ ...settings, staffMode: true }, false);
      }
      if (activeTab === 'settings') setActiveTab('pos');
    } else {
      setPinInput('');
      setPinError(false);
      setPinModalOpen(true);
    }
  };

  const handlePinSubmit = (e) => {
    e.preventDefault();
    if (pinInput === settings.ownerPin) {
      setPinSessionUnlocked(true);
      setPinModalOpen(false);
      setPinInput('');
      setPinError(false);
      if (pendingTabAfterUnlock) {
        setActiveTab(pendingTabAfterUnlock);
        setPendingTabAfterUnlock(null);
      }
    } else {
      setPinError(true);
    }
  };

  return (
    <>
      <NavShell
        activeTab={activeTab}
        onSelectTab={navigateTab}
        settings={settings}
        onToggleLanguage={handleToggleLanguage}
        syncStatus={syncStatus}
        t={t}
        showInstallBanner={!isInstalled}
        onGoToDownload={() => navigateTab('download')}
        ownerUnlocked={ownerUnlocked}
        onToggleOwnerLock={handleToggleOwnerLock}
      >
        {activeTab === 'pos' && (
          <PosPage settings={settings} t={t} ownerUnlocked={ownerUnlocked} />
        )}
        {activeTab === 'history' && (
          <BillHistoryPage
            settings={settings}
            t={t}
            ownerUnlocked={ownerUnlocked}
            onRequestUnlock={() => {
              setPinInput('');
              setPinError(false);
              setPinModalOpen(true);
            }}
          />
        )}
        {activeTab === 'catalog' && (
          <CatalogPage settings={settings} t={t} ownerUnlocked={ownerUnlocked} />
        )}
        {activeTab === 'khata' && <KhataPage settings={settings} t={t} />}
        {activeTab === 'reports' && (
          <ReportsPage
            settings={settings}
            t={t}
            ownerUnlocked={ownerUnlocked}
            onRequestUnlock={() => {
              setPinInput('');
              setPinError(false);
              setPinModalOpen(true);
            }}
          />
        )}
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

      {pinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs">
          <form
            onSubmit={handlePinSubmit}
            className="w-full max-w-xs space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-teal-700">
                <Lock className="h-5 w-5" />
                <h3 className="font-extrabold text-slate-900">{t.ownerLockedMsg}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinModalOpen(false);
                  setPendingTabAfterUnlock(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <VoiceInput
              type="password"
              inputMode="numeric"
              voiceKind="digits"
              voiceLabel="Owner PIN"
              maxLength={4}
              autoFocus
              required
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                setPinError(false);
              }}
              placeholder="Enter 4-digit Owner PIN"
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center font-mono text-xl font-bold tracking-[0.5em]"
            />
            {pinError && (
              <p className="text-center text-xs font-bold text-rose-600">Incorrect PIN</p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-teal-700 py-3 text-sm font-extrabold text-white hover:bg-teal-800"
            >
              {t.unlockOwner}
            </button>
          </form>
        </div>
      )}
      <GlobalVoiceBanner />
    </>
  );
}

export default App;
