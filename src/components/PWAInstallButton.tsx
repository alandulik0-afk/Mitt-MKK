import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { LanguageCode } from '../types';
import { getTranslations } from '../i18n';
import { ApkDownloadContent, type BeforeInstallPromptEvent } from './ApkDownloadModal';

export const useOnlineStatus = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
};

export const PWAInstallButton: React.FC<{ language: LanguageCode; compact?: boolean }> = ({
  language,
  compact = false,
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const handleBefore = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBefore);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBefore);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowModal(false);
    }
  };

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[38px] px-3 text-xs' : 'min-h-[42px] px-4 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        {language === 'sv' ? 'Ladda ner APK / App' : language === 'pl' ? 'Pobierz APK / App' : 'Download APK / App'}
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ladda ner Mitt MKK som APK"
        >
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <ApkDownloadContent
              deferredPrompt={deferredPrompt}
              onInstallPwa={handleInstall}
              onClose={() => setShowModal(false)}
            />
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ language: LanguageCode }> = ({ language }) => {
  const isOnline = useOnlineStatus();
  const t = getTranslations(language);
  if (isOnline) return null;
  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium shadow-lg whitespace-nowrap">
      {t.offlineBanner}
    </div>
  );
};

