import React, { useEffect, useState } from 'react';
import {
  Baby,
  Briefcase,
  Building2,
  Calendar,
  CreditCard,
  FileCheck2,
  IdCard,
  KeyRound,
  LogOut,
  Newspaper,
  Phone,
  Plus,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  Wallet,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { Emergency112Screen } from '../screens/Emergency112Screen';
import { JobsScreen } from '../screens/JobsScreen';
import { LICENSE_SHORT } from '../utils/licenses';
import type { CodeSessionSnapshot, LicenseType } from '../types';
import { MkkLogo } from './MkkLogo';

type CodeTab =
  | 'overview'
  | 'bank'
  | 'family'
  | 'police'
  | 'emergency112'
  | 'insurance'
  | 'jobs'
  | 'business'
  | 'news'
  | 'calendar'
  | 'profile';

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
  const { codeSession, logoutCodeSession, toast, showToast } = useMkk();
  const [tab, setTab] = useState<CodeTab>('overview');
  const [displayName, setDisplayName] = useState(codeSession?.displayName || '');
  const [snapshot, setSnapshot] = useState<CodeSessionSnapshot>(
    codeSession?.snapshot ?? {
      phone: '',
      membershipTier: 'standard',
      memberNumber: '',
      totalBalance: 0,
      accounts: [],
      cards: [],
      children: [],
      policeReports: [],
      insuranceCases: [],
      events: [],
      transactions: [],
    },
  );
  const [news, setNews] = useState<FeedNewsItem[]>([]);
  const [businesses, setBusinesses] = useState<FeedBusinessItem[]>([]);

  // Bank & Swish forms
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<'savings' | 'personal' | 'business' | 'cash'>('savings');
  const [swishPhone, setSwishPhone] = useState('');
  const [swishAmount, setSwishAmount] = useState('');
  const [swishNote, setSwishNote] = useState('');
  const [cardLabel, setCardLabel] = useState('');

  // Child form
  const [childName, setChildName] = useState('');
  const [childAgeGroup, setChildAgeGroup] = useState<'child' | 'youth'>('child');
  const [childLicense, setChildLicense] = useState<LicenseType>('none');
  const [childIdCard, setChildIdCard] = useState(true);
  const [childPin, setChildPin] = useState('');
  const [childGuardian1, setChildGuardian1] = useState(codeSession?.displayName || '');
  const [childGuardian1Phone, setChildGuardian1Phone] = useState(codeSession?.snapshot?.phone || '');
  const [issuedChild, setIssuedChild] = useState<{ displayName: string; childCode: string; pin: string } | null>(null);

  // Police / Insurance / Calendar forms
  const [polTitle, setPolTitle] = useState('');
  const [polCategory, setPolCategory] = useState('Anmälan');
  const [polDesc, setPolDesc] = useState('');
  const [insTitle, setInsTitle] = useState('');
  const [insType, setInsType] = useState<'sick_leave' | 'vab' | 'application'>('application');
  const [insDesc, setInsDesc] = useState('');
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDate, setEvtDate] = useState('');
  const [evtTime, setEvtTime] = useState('18:00');
  const [evtLocation, setEvtLocation] = useState('');

  // Profile / MKK-kod form
  const [profName, setProfName] = useState(codeSession?.displayName || '');
  const [profPhone, setProfPhone] = useState(codeSession?.snapshot?.phone || '');
  const [profNewCode, setProfNewCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!codeSession) return;
    setDisplayName(codeSession.displayName);
    setProfName(codeSession.displayName);
    setProfPhone(codeSession.snapshot.phone || '');
    setChildGuardian1((prev) => prev || codeSession.displayName);
    setChildGuardian1Phone((prev) => prev || codeSession.snapshot.phone || '');

    void fetch('/api/mkk/auth/code-feed', {
      headers: { Authorization: `Bearer ${codeSession.token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            account?: { displayName?: string };
            snapshot?: CodeSessionSnapshot | null;
            news?: FeedNewsItem[];
            businesses?: FeedBusinessItem[];
          } | null,
        ) => {
          if (!data) return;
          if (data.account?.displayName) {
            setDisplayName(data.account.displayName);
            setProfName(data.account.displayName);
          }
          if (data.snapshot) {
            setSnapshot(data.snapshot);
            setProfPhone(data.snapshot.phone || '');
            setChildGuardian1Phone((prev) => prev || data.snapshot?.phone || '');
          }
          if (Array.isArray(data.news)) setNews(data.news);
          if (Array.isArray(data.businesses)) setBusinesses(data.businesses);
        },
      )
      .catch(() => null);
  }, [codeSession]);

  if (!codeSession) return null;

  const authedPost = async (url: string, body: Record<string, unknown>) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${codeSession.token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      snapshot?: CodeSessionSnapshot;
      account?: { displayName?: string };
      childCode?: string;
      pin?: string;
      displayName?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Kunde inte spara ändringen.');
    }
    if (data.snapshot) setSnapshot(data.snapshot);
    if (data.account?.displayName) setDisplayName(data.account.displayName);
    return data;
  };

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ett fel inträffade.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: CodeTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Översikt', icon: IdCard },
    { id: 'bank', label: 'Bank & Swish', icon: CreditCard },
    { id: 'family', label: 'Barn', icon: Baby },
    { id: 'police', label: 'Polis', icon: Shield },
    { id: 'emergency112', label: '112', icon: Siren },
    { id: 'insurance', label: 'Försäkr.', icon: FileCheck2 },
    { id: 'jobs', label: 'Jobb', icon: Briefcase },
    { id: 'business', label: 'Företag', icon: Building2 },
    { id: 'news', label: 'News', icon: Newspaper },
    { id: 'calendar', label: 'Kalender', icon: Calendar },
    { id: 'profile', label: 'Profil & Kod', icon: Settings },
  ];

  const policeReports = snapshot.policeReports ?? [];
  const insuranceCases = snapshot.insuranceCases ?? [];
  const events = snapshot.events ?? [];
  const transactions = snapshot.transactions ?? [];

  return (
    <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 h-[56px] px-4 sm:px-6 flex items-center justify-between bg-[#070d1e]/95 backdrop-blur-md border-b border-slate-800/80">
        <MkkLogo size={30} showText subtitle="MKK-kod · Synkad" />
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
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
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
                Inloggad och synkad med e-post och MKK-kod
              </p>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white">Hej, {displayName}!</h1>
              <p className="text-xs text-slate-400 font-mono">
                {codeSession.mkkNumber || codeSession.email}
                {snapshot.phone ? ` · ${snapshot.phone}` : ''}
              </p>
            </div>

            <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-[#102048] to-[#070d1e] border border-sky-400/30 p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between text-xs text-sky-100">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  Samlat MKP-saldo
                </span>
                <span className="font-mono">{snapshot.memberNumber || codeSession.mkkNumber}</span>
              </div>
              <div className="font-display font-bold text-4xl tabular-nums text-white">
                {formatMkp(snapshot.totalBalance)}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-sky-100/90 pt-2 border-t border-white/15">
                <span>{snapshot.accounts.length} konto(n)</span>
                <span>{snapshot.cards.length} kort</span>
                <span>{snapshot.children.length} barnkonto(n)</span>
                {snapshot.phone && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3" />
                    Swish: {snapshot.phone}
                  </span>
                )}
              </div>
            </section>

            <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  ['bank', 'Bank & Swish', CreditCard],
                  ['family', 'Barnkonton', Baby],
                  ['emergency112', '112 AI-chatt', Siren],
                  ['profile', 'Profil & Kod', Settings],
                ] as const
              ).map(([target, label, Icon]) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => setTab(target)}
                  className="rounded-2xl bg-[#0b1326] border border-slate-800 hover:border-sky-500/40 p-4 text-left space-y-2 transition-colors"
                >
                  <Icon className="w-5 h-5 text-sky-400" />
                  <div className="text-xs font-semibold text-white">{label}</div>
                </button>
              ))}
            </section>

            {snapshot.children.length > 0 && (
              <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-white inline-flex items-center gap-2">
                  <Baby className="w-4 h-4 text-sky-400" />
                  Dina barnkonton
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {snapshot.children.map((ch) => (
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

            <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-white inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  Medlemskap
                </h2>
                <span className="text-xs text-sky-400 capitalize font-semibold">
                  {snapshot.membershipTier || 'standard'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Allt du gör här sparas och synkas direkt via servern med din MKK-kod – ingen Google-inloggning behövs.
              </p>
            </section>
          </>
        )}

        {tab === 'bank' && (
          <div className="space-y-5">
            {/* Swish transfer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(async () => {
                  await authedPost('/api/mkk/auth/code-transfer', {
                    recipientPhone: swishPhone,
                    amount: Number(swishAmount),
                    note: swishNote,
                  });
                  setSwishPhone('');
                  setSwishAmount('');
                  setSwishNote('');
                  showToast('Swish skickad och synkad!', 'success');
                });
              }}
              className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold text-white inline-flex items-center gap-2">
                <Send className="w-4 h-4 text-sky-400" />
                Skicka Swish (via telefonnummer)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  value={swishPhone}
                  onChange={(e) => setSwishPhone(e.target.value)}
                  placeholder="Mottagarens tel.nr"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={swishAmount}
                  onChange={(e) => setSwishAmount(e.target.value)}
                  placeholder="Belopp (MKP)"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  value={swishNote}
                  onChange={(e) => setSwishNote(e.target.value)}
                  placeholder="Meddelande (valfritt)"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white"
              >
                Skicka Swish
              </button>
            </form>

            {/* Accounts */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-white">Dina MKP-konton</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAction(async () => {
                      await authedPost('/api/mkk/auth/code-account', { name: newAccName, accountType: newAccType });
                      setNewAccName('');
                      showToast('Konto skapat och synkat.', 'success');
                    });
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    placeholder="Nytt konto"
                    required
                    className="w-36 min-h-[36px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-xs text-white"
                  />
                  <select
                    value={newAccType}
                    onChange={(e) => setNewAccType(e.target.value as 'savings' | 'personal' | 'business' | 'cash')}
                    className="min-h-[36px] px-2 rounded-xl bg-[#070d1e] border border-slate-700 text-xs text-white"
                  >
                    <option value="savings">Sparkonto</option>
                    <option value="personal">Privat</option>
                    <option value="business">Företag</option>
                    <option value="cash">Kontant</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[36px] px-3 rounded-xl bg-blue-600 text-xs font-semibold text-white inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Skapa
                  </button>
                </form>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {snapshot.accounts.map((acc) => (
                  <div key={`${acc.accountNumber}-${acc.name}`} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm text-white">{acc.name}</span>
                      <span className="text-[11px] text-sky-400 uppercase">{acc.accountType}</span>
                    </div>
                    <div className="font-mono text-xs text-slate-400">{acc.accountNumber}</div>
                    <div className="font-display font-bold text-2xl tabular-nums text-white">{formatMkp(acc.balance)}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* Cards */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-white">Dina kort</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAction(async () => {
                      await authedPost('/api/mkk/auth/code-card', { action: 'create', cardLabel });
                      setCardLabel('');
                      showToast('Digitalt kort skapat.', 'success');
                    });
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={cardLabel}
                    onChange={(e) => setCardLabel(e.target.value)}
                    placeholder="Kortnamn"
                    className="w-36 min-h-[36px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[36px] px-3 rounded-xl bg-blue-600 text-xs font-semibold text-white inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nytt kort
                  </button>
                </form>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {snapshot.cards.map((card) => (
                  <div
                    key={`${card.last4}-${card.cardLabel}`}
                    className="rounded-2xl bg-gradient-to-br from-blue-900/60 to-[#0b1326] border border-sky-500/30 p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{card.cardLabel}</span>
                      <span className={card.status === 'active' ? 'text-emerald-400' : 'text-amber-400'}>
                        {card.status === 'active' ? 'Aktivt' : 'Fryst'}
                      </span>
                    </div>
                    <div className="font-mono text-base tracking-[0.15em] text-sky-100">{card.maskedNumber}</div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleAction(async () => {
                          await authedPost('/api/mkk/auth/code-card', { action: 'toggle', last4: card.last4 });
                          showToast('Kortstatus uppdaterad.', 'info');
                        })
                      }
                      className="text-xs text-sky-300 hover:underline"
                    >
                      {card.status === 'frozen' ? 'Aktivera kort' : 'Frys kort'}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Transactions */}
            {transactions.length > 0 && (
              <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-white">Senaste transaktioner</h2>
                <div className="space-y-2 text-xs">
                  {transactions.slice(0, 15).map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-3 py-2 border-b border-slate-800/70 last:border-0">
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">
                          {tx.fromLabel} → {tx.toLabel}
                        </div>
                        {tx.note && <div className="text-slate-400 truncate">{tx.note}</div>}
                      </div>
                      <div className="font-mono font-semibold text-sky-400 shrink-0">{formatMkp(tx.amount)}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === 'family' && (
          <div className="space-y-5">
            {issuedChild && (
              <div className="rounded-2xl bg-blue-950/60 border border-sky-500/50 p-5 space-y-2 text-xs">
                <div className="font-semibold text-sm text-white">
                  Barnkonto skapat för {issuedChild.displayName} (spara uppgifterna!)
                </div>
                <div className="font-mono text-sky-200">
                  Barnkod: <strong>{issuedChild.childCode}</strong> · PIN-kod: <strong>{issuedChild.pin}</strong>
                </div>
                <button type="button" onClick={() => setIssuedChild(null)} className="text-sky-400 hover:underline">
                  Stäng
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(async () => {
                  const res = await authedPost('/api/mkk/auth/code-child', {
                    displayName: childName,
                    ageGroup: childAgeGroup,
                    licenseType: childLicense,
                    idCardActive: childIdCard,
                    pin: childPin,
                    guardian1Name: childGuardian1,
                    guardian1Phone: childGuardian1Phone,
                  });
                  if (res.childCode && res.pin) {
                    setIssuedChild({
                      displayName: res.displayName || childName,
                      childCode: res.childCode,
                      pin: res.pin,
                    });
                  }
                  setChildName('');
                  setChildPin('');
                  showToast('Barnkonto skapat och synkat (utan kortterminal).', 'success');
                });
              }}
              className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-white">
                Skapa barnkonto (ingen kortterminal)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                  placeholder="Barnets namn"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <select
                  value={childAgeGroup}
                  onChange={(e) => setChildAgeGroup(e.target.value === 'youth' ? 'youth' : 'child')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                >
                  <option value="child">Barn</option>
                  <option value="youth">Ungdom</option>
                </select>
                <select
                  value={childLicense}
                  onChange={(e) => setChildLicense(e.target.value as LicenseType)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                >
                  <option value="none">Inget körkort / förarbevis</option>
                  <option value="a_traktor">A-traktor</option>
                  <option value="moped_klass_2">Moped klass 2</option>
                  <option value="am">AM-körkort</option>
                </select>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={childPin}
                  onChange={(e) => setChildPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="PIN-kod (tom = slumpas)"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white font-mono"
                />
                <input
                  value={childGuardian1}
                  onChange={(e) => setChildGuardian1(e.target.value)}
                  placeholder="Målsmans namn"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  value={childGuardian1Phone}
                  onChange={(e) => setChildGuardian1Phone(e.target.value)}
                  placeholder="Målsmans telefon"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={childIdCard} onChange={(e) => setChildIdCard(e.target.checked)} />
                Skapa digitalt ID-kort till barnet
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  Skapa barnkonto
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {snapshot.children.map((ch) => (
                <div key={ch.childCode} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1">
                  <div className="flex items-center justify-between">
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
          </div>
        )}

        {tab === 'police' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(async () => {
                  await authedPost('/api/mkk/auth/code-police', {
                    title: polTitle,
                    category: polCategory,
                    description: polDesc,
                  });
                  setPolTitle('');
                  setPolDesc('');
                  showToast('Polisanmälan sparad och synkad.', 'success');
                });
              }}
              className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold text-white">Ny polisanmälan (simulering)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={polTitle}
                  onChange={(e) => setPolTitle(e.target.value)}
                  placeholder="Rubrik"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  value={polCategory}
                  onChange={(e) => setPolCategory(e.target.value)}
                  placeholder="Kategori"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
              </div>
              <textarea
                value={polDesc}
                onChange={(e) => setPolDesc(e.target.value)}
                rows={3}
                placeholder="Beskriv vad som har hänt..."
                required
                className="w-full p-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
              />
              <button type="submit" disabled={busy} className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-xs font-semibold text-white">
                Skicka anmälan
              </button>
            </form>
            <div className="space-y-2.5">
              {policeReports.map((r) => (
                <div key={r.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{r.title}</span>
                    <span className="text-sky-400">{r.category}</span>
                  </div>
                  <p className="text-xs text-slate-300">{r.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'emergency112' && (
          <Emergency112Screen embedded overrideName={displayName} overridePhone={snapshot.phone} />
        )}

        {tab === 'insurance' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(async () => {
                  await authedPost('/api/mkk/auth/code-insurance', {
                    title: insTitle,
                    caseType: insType,
                    description: insDesc,
                  });
                  setInsTitle('');
                  setInsDesc('');
                  showToast('Ärende skickat till Försäkringskassan.', 'success');
                });
              }}
              className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold text-white">Försäkringskassan (simulering)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={insTitle}
                  onChange={(e) => setInsTitle(e.target.value)}
                  placeholder="Ärenderubrik"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <select
                  value={insType}
                  onChange={(e) => setInsType(e.target.value as 'sick_leave' | 'vab' | 'application')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                >
                  <option value="application">Ansökan</option>
                  <option value="sick_leave">Sjukskrivning</option>
                  <option value="vab">VAB</option>
                </select>
              </div>
              <textarea
                value={insDesc}
                onChange={(e) => setInsDesc(e.target.value)}
                rows={3}
                placeholder="Beskriv ditt ärende..."
                required
                className="w-full p-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
              />
              <button type="submit" disabled={busy} className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-xs font-semibold text-white">
                Skicka ärende
              </button>
            </form>
            <div className="space-y-2.5">
              {insuranceCases.map((c) => (
                <div key={c.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{c.title}</span>
                    <span className="text-sky-400 uppercase">{c.caseType}</span>
                  </div>
                  <p className="text-xs text-slate-300">{c.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'jobs' && (
          <JobsScreen
            embedded
            overrideUid={codeSession.uid}
            overrideName={displayName}
            overrideEmail={codeSession.email}
            overridePhone={snapshot.phone}
            bearerToken={codeSession.token}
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

        {tab === 'calendar' && (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(async () => {
                  await authedPost('/api/mkk/auth/code-event', {
                    title: evtTitle,
                    eventDate: evtDate,
                    eventTime: evtTime,
                    location: evtLocation,
                  });
                  setEvtTitle('');
                  setEvtLocation('');
                  showToast('Händelse sparad i kalendern.', 'success');
                });
              }}
              className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold text-white">Ny kalenderhändelse</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  placeholder="Titel"
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  value={evtLocation}
                  onChange={(e) => setEvtLocation(e.target.value)}
                  placeholder="Plats (valfritt)"
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  type="date"
                  value={evtDate}
                  onChange={(e) => setEvtDate(e.target.value)}
                  required
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
                <input
                  type="time"
                  value={evtTime}
                  onChange={(e) => setEvtTime(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
                />
              </div>
              <button type="submit" disabled={busy} className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-xs font-semibold text-white">
                Lägg till
              </button>
            </form>
            <div className="space-y-2.5">
              {events.map((ev) => (
                <div key={ev.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-white">{ev.title}</div>
                    {ev.location && <div className="text-slate-400">{ev.location}</div>}
                  </div>
                  <div className="font-mono text-sky-400 shrink-0">
                    {ev.eventDate} {ev.eventTime}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'profile' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAction(async () => {
                await authedPost('/api/mkk/auth/code-profile', {
                  displayName: profName,
                  phone: profPhone,
                  newCode: profNewCode,
                });
                setProfNewCode('');
                showToast('Profil och MKK-kod sparades och synkades!', 'success');
              });
            }}
            className="rounded-2xl bg-[#0b1326] border border-slate-800 p-6 space-y-4 max-w-xl"
          >
            <h2 className="font-display text-lg font-semibold text-white">Profil, Swish-nummer &amp; MKK-kod</h2>
            <div>
              <label className="text-xs text-slate-400">Namn</label>
              <input
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                required
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400">Telefonnummer (för Swish)</label>
              <input
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                placeholder="070-123 45 67"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400">Ny MKK-kod (lämna tom för att behålla nuvarande)</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={profNewCode}
                onChange={(e) => setProfNewCode(e.target.value.replace(/\D/g, ''))}
                placeholder="4–8 siffror"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm text-white font-mono"
              />
            </div>
            <button type="submit" disabled={busy} className="min-h-[42px] px-5 rounded-xl bg-blue-600 text-xs font-semibold text-white">
              Spara ändringar
            </button>
          </form>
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
