import React, { useEffect, useState } from 'react';
import {
  Baby,
  Building2,
  CreditCard,
  IdCard,
  KeyRound,
  LogOut,
  Newspaper,
  Phone,
  ShieldCheck,
  Siren,
  Wallet,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { Emergency112Screen } from '../screens/Emergency112Screen';
import { LICENSE_SHORT } from '../utils/licenses';
import type { CodeSessionSnapshot, LicenseType } from '../types';
import { MkkLogo } from './MkkLogo';

type CodeTab = 'overview' | 'bank' | 'emergency112' | 'business' | 'news' | 'membership';

interface FeedNewsItem {
  id: string;
  title: string;
  summary: string;
  category: string;
  authorName: string;
  imageUrl?: string;
}

interface FeedBusinessItem {
  id: string;
  name: string;
  category: string;
  description: string;
  status: string;
}

export const CodeSessionView: React.FC = () => {
  const { codeSession, logoutCodeSession, signIn, toast } = useMkk();
  const [tab, setTab] = useState<CodeTab>('overview');
  const [snapshot, setSnapshot] = useState<CodeSessionSnapshot | null>(codeSession?.snapshot ?? null);
  const [news, setNews] = useState<FeedNewsItem[]>([]);
  const [businesses, setBusinesses] = useState<FeedBusinessItem[]>([]);

  useEffect(() => {
    if (!codeSession) return;
    setSnapshot(codeSession.snapshot);
    void fetch('/api/mkk/auth/code-feed', {
      headers: { Authorization: `Bearer ${codeSession.token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            snapshot?: CodeSessionSnapshot | null;
            news?: FeedNewsItem[];
            businesses?: FeedBusinessItem[];
          } | null,
        ) => {
          if (!data) return;
          if (data.snapshot) setSnapshot(data.snapshot);
          if (Array.isArray(data.news)) setNews(data.news);
          if (Array.isArray(data.businesses)) setBusinesses(data.businesses);
        },
      )
      .catch(() => null);
  }, [codeSession]);

  if (!codeSession) return null;

  const data = snapshot ?? codeSession.snapshot;

  const tabs: { id: CodeTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Översikt', icon: IdCard },
    { id: 'bank', label: 'Konto & Kort', icon: CreditCard },
    { id: 'emergency112', label: '112', icon: Siren },
    { id: 'business', label: 'Företag', icon: Building2 },
    { id: 'news', label: 'News', icon: Newspaper },
    { id: 'membership', label: 'Medlem', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 h-[56px] px-4 sm:px-6 flex items-center justify-between bg-[#070d1e]/95 backdrop-blur-md border-b border-slate-800/80">
        <MkkLogo size={30} showText subtitle="MKK-kod session" />
        <button
          type="button"
          onClick={logoutCodeSession}
          className="min-h-[38px] px-3.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Lås / Logga ut
        </button>
      </header>

      <nav className="sticky top-[56px] z-10 bg-[#050914]/95 backdrop-blur-md border-b border-slate-800/70 overflow-x-auto">
        <div className="max-w-4xl mx-auto px-3 py-2 flex gap-1.5 min-w-max">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0b1326] text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-6 space-y-5">
        {tab === 'overview' && (
          <>
            <div className="space-y-1">
              <p className="text-xs text-sky-400 font-medium inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Inloggad direkt med e-post och MKK-kod
              </p>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                Hej, {codeSession.displayName}!
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                {codeSession.mkkNumber || codeSession.email}
                {data.phone ? ` · ${data.phone}` : ''}
              </p>
            </div>

            <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-[#102048] to-[#070d1e] border border-sky-400/30 p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between text-xs text-sky-100">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  Samlat MKP-saldo
                </span>
                <span className="font-mono">{data.memberNumber || codeSession.mkkNumber}</span>
              </div>
              <div className="font-display font-bold text-4xl tabular-nums text-white">
                {formatMkp(data.totalBalance)}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-sky-100/90 pt-2 border-t border-white/15">
                <span>{data.accounts.length} konto(n)</span>
                <span>{data.cards.length} kort</span>
                {data.phone && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3" />
                    Swish: {data.phone}
                  </span>
                )}
              </div>
            </section>

            {data.children.length > 0 && (
              <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-white inline-flex items-center gap-2">
                  <Baby className="w-4 h-4 text-sky-400" />
                  Dina barnkonton
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.children.map((ch) => (
                    <div key={ch.childCode} className="rounded-xl bg-[#070d1e] border border-slate-800 p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-white">{ch.displayName}</span>
                        <span className="font-mono text-xs text-sky-400">{formatMkp(ch.balance)}</span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono">{ch.childCode}</div>
                      <div className="text-[11px] text-slate-400">
                        {ch.idCardActive ? 'ID-kort aktivt' : 'ID-kort pausat'}
                        {ch.licenseType && ch.licenseType !== 'none'
                          ? ` · ${LICENSE_SHORT[ch.licenseType as LicenseType] || ch.licenseType}`
                          : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
              <span>
                Du är inne utan Google-inloggning. Här ser du ditt senast synkade saldo, konton, kort, barnkonton, Företag, News och kan använda 112 AI-chatten.
              </span>
              <button
                type="button"
                onClick={() => void signIn()}
                className="text-sky-400 hover:underline font-medium shrink-0"
              >
                Anslut Google för full realtidssynk
              </button>
            </section>
          </>
        )}

        {tab === 'bank' && (
          <div className="space-y-5">
            <section className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-white">Dina MKP-konton</h2>
              {data.accounts.length === 0 ? (
                <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-sm text-slate-400">
                  Inga synkade konton ännu. Logga in med Google en gång och öppna appen för att synka kontouppgifter till din MKK-kod.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.accounts.map((acc) => (
                    <div key={`${acc.accountNumber}-${acc.name}`} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm text-white">{acc.name}</span>
                        <span className="text-[11px] text-sky-400 uppercase">{acc.accountType}</span>
                      </div>
                      <div className="font-mono text-xs text-slate-400">{acc.accountNumber}</div>
                      <div className="font-display font-bold text-2xl tabular-nums text-white">
                        {formatMkp(acc.balance)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-white">Dina kort</h2>
              {data.cards.length === 0 ? (
                <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-sm text-slate-400">
                  Inga synkade kort ännu.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.cards.map((card) => (
                    <div
                      key={`${card.last4}-${card.cardLabel}`}
                      className="rounded-2xl bg-gradient-to-br from-blue-900/60 to-[#0b1326] border border-sky-500/30 p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">{card.cardLabel}</span>
                        <span className={card.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>
                          {card.status === 'active' ? 'Aktivt' : 'Fryst / spärrat'}
                        </span>
                      </div>
                      <div className="font-mono text-base tracking-[0.15em] text-sky-100">{card.maskedNumber}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'emergency112' && (
          <Emergency112Screen
            embedded
            overrideName={codeSession.displayName}
            overridePhone={data.phone}
          />
        )}

        {tab === 'business' && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-white">MKK Företag</h2>
            {businesses.length === 0 ? (
              <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-sm text-slate-400">
                Inga registrerade företag hämtade ännu.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {businesses.map((b) => (
                  <div key={b.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1.5">
                    <div className="font-semibold text-sm text-white">{b.name}</div>
                    <div className="text-xs text-sky-400">{b.category}</div>
                    {b.description && <p className="text-xs text-slate-400">{b.description}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'news' && (
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-white">MKK News</h2>
            {news.length === 0 ? (
              <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-sm text-slate-400">
                Inga nyheter publicerade ännu.
              </div>
            ) : (
              <div className="space-y-3">
                {news.map((n) => (
                  <article key={n.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-1.5">
                    <div className="text-[11px] uppercase text-sky-400 font-semibold">{n.category}</div>
                    <h3 className="font-display text-base font-semibold text-white">{n.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{n.summary}</p>
                    <div className="text-[11px] text-slate-500">Av {n.authorName}</div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'membership' && (
          <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-6 space-y-3">
            <h2 className="font-display text-lg font-semibold text-white inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-sky-400" />
              Mitt MKK Medlemskap
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-[#070d1e] border border-slate-800 p-4">
                <div className="text-xs text-slate-400">Nivå</div>
                <div className="font-semibold text-white capitalize mt-0.5">{data.membershipTier || 'standard'}</div>
              </div>
              <div className="rounded-xl bg-[#070d1e] border border-slate-800 p-4">
                <div className="text-xs text-slate-400">Medlemsnummer</div>
                <div className="font-mono font-semibold text-white mt-0.5">{data.memberNumber || '—'}</div>
              </div>
            </div>
          </section>
        )}
      </main>

      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg ${
            toast.kind === 'error'
              ? 'bg-red-900 text-red-100 border border-red-700'
              : toast.kind === 'success'
                ? 'bg-emerald-900 text-emerald-100 border border-emerald-700'
                : 'bg-slate-900 text-slate-100 border border-slate-700'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
