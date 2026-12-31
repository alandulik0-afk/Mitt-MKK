import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileCode2, Smartphone, X } from 'lucide-react';
import { MkkLogo } from './MkkLogo';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface ApkDownloadContentProps {
  deferredPrompt?: BeforeInstallPromptEvent | null;
  onInstallPwa?: () => Promise<void>;
  onClose?: () => void;
}

export const ApkDownloadContent: React.FC<ApkDownloadContentProps> = ({
  deferredPrompt,
  onInstallPwa,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyUrl = () => {
    if (!appUrl) return;
    void navigator.clipboard?.writeText(appUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    });
  };

  const downloadTwaManifest = () => {
    const host = appUrl.replace(/^https?:\/\//, '');
    const config = {
      packageId: 'se.mittmkk.app',
      host,
      name: 'Mitt MKK',
      launcherName: 'Mitt MKK',
      display: 'standalone',
      themeColor: '#050914',
      navigationColor: '#050914',
      navigationColorDark: '#050914',
      backgroundColor: '#050914',
      enableNotifications: true,
      startUrl: '/',
      iconUrl: `${appUrl}/pwa-512x512.png`,
      maskableIconUrl: `${appUrl}/pwa-maskable-512x512.png`,
      splashScreenFadeOutDuration: 300,
      signingKey: {
        path: './android.keystore',
        alias: 'mitt-mkk',
      },
      appVersionName: '1.0.0',
      appVersionCode: 1,
      shortcuts: [],
      generatorApp: 'bubblewrap-cli',
      webManifestUrl: `${appUrl}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      orientation: 'portrait',
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'twa-manifest.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <MkkLogo size={38} />
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-tight">
              Installera Mitt MKK / APK
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Android-app, hemskärmsapp och APK-byggpaket
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Stäng"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Option 1: Direct Android App install (PWA) */}
      <div className="rounded-2xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Smartphone className="w-4 h-4 text-sky-500 shrink-0" />
          Snabbast: Installera direkt på Android
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mitt MKK fungerar som en fullständig Android-app med egen appikon, helskärmsläge och offline-stöd utan att du behöver ladda ner någon fil manuellt.
        </p>
        {deferredPrompt && onInstallPwa ? (
          <button
            type="button"
            onClick={() => void onInstallPwa()}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            Installera Mitt MKK på mobilen
          </button>
        ) : (
          <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
            <li>Öppna appen i <strong>Chrome</strong> på din Android-mobil.</li>
            <li>Tryck på menyn <strong>(⋮)</strong> uppe till höger.</li>
            <li>Välj <strong>Installera app</strong> eller <strong>Lägg till på startskärmen</strong>.</li>
          </ol>
        )}
      </div>

      {/* Option 2: Real signed .apk via PWABuilder / Bubblewrap */}
      <div className="rounded-2xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <FileCode2 className="w-4 h-4 text-sky-500 shrink-0" />
          Skapa en riktig, signerad .apk-fil
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          En riktig binär Android-APK måste kompileras och signeras med Android SDK, så den skapas kostnadsfritt med PWABuilder direkt från appens live-adress:
        </p>
        <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
          <li>Kopiera appens delade adress nedan.</li>
          <li>Öppna <strong>PWABuilder</strong>, klistra in adressen och välj <strong>Android</strong>.</li>
          <li>Tryck på <strong>Download</strong> för att hämta din färdiga <strong>.apk</strong>-fil (eller använd vår färdiga konfigurationsfil med Bubblewrap CLI).</li>
        </ol>

        <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-700 px-3 py-2">
          <span className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate flex-1">
            {appUrl || 'https://...'}
          </span>
          <button
            type="button"
            onClick={copyUrl}
            className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Kopierad' : 'Kopiera'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <a
            href="https://www.pwabuilder.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            Öppna PWABuilder (APK)
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={downloadTwaManifest}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <Download className="w-3.5 h-3.5" />
            Ladda ner twa-manifest.json
          </button>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        Tips för iPhone/iPad: Öppna i Safari, tryck på delningsikonen och välj <strong>Lägg till på hemskärmen</strong>.
      </p>
    </div>
  );
};
