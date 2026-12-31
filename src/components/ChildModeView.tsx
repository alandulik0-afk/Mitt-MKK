import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CarFront,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  IdCard,
  KeyRound,
  LogOut,
  Newspaper,
  Phone,
  Shield,
  ShieldCheck,
  Siren,
  Wallet,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { Emergency112Screen } from '../screens/Emergency112Screen';
import { LICENSE_LABELS } from '../utils/licenses';
import { MkkLogo } from './MkkLogo';

type ChildTab = 'overview' | 'id' | 'membership' | 'police' | 'emergency112' | 'business' | 'insurance' | 'news';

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

interface PoliceNoteItem {
  id: string;
  title: string;
  description: string;
  createdAt: string;
}

export const ChildModeView: React.FC = () => {
  const { childSession, setChildMkkCode, logoutChild, toast, showToast } = useMkk();
  const [tab, setTab] = useState<ChildTab>('overview');
  const [showCodeForm, setShowCodeForm] = useState(false);
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [news, setNews] = useState<FeedNewsItem[]>([]);
  const [businesses, setBusinesses] = useState<FeedBusinessItem[]>([]);
  const [policeNotes, setPoliceNotes] = useState<PoliceNoteItem[]>([]);
  const [tipTitle, setTipTitle] = useState('');
  const [tipBody, setTipBody] = useState('');
  const [sendingTip, setSendingTip] = useState(false);

  useEffect(() => {
    if (!childSession) return;
    void fetch('/api/mkk/child/feed', {
      headers: { Authorization: `Bearer ${childSession.token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { news?: FeedNewsItem[]; businesses?: FeedBusinessItem[]; policeNotes?: PoliceNoteItem[] } | null) => {
        if (!data) return;
        setNews(data.news || []);
        setBusinesses(data.businesses || []);
        setPoliceNotes(data.policeNotes || []);
      })
      .catch(() => null);
  }, [childSession]);

  if (!childSession) return null;

  const handleSaveCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = code.replace(/\D/g, '');
    const cleanConfirm = confirm.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 8) {
      setError('Din MKK-kod måste vara 4–8 siffror.');
      return;
    }
    if (clean !== cleanConfirm) {
      setError('Koderna matchar inte.');
      return;
    }
    setSaving(true);
    const res = await setChildMkkCode(clean);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Kunde inte spara koden.');
      return;
    }
    setCode('');
    setConfirm('');
    setShowCodeForm(false);
  };

  const handleSendPoliceTip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tipTitle.trim() || !tipBody.trim()) return;
    setSendingTip(true);
    try {
      const res = await fetch('/api/mkk/child/police-note', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${childSession.token}`,
        },
        body: JSON.stringify({ title: tipTitle.trim(), description: tipBody.trim() }),
      });
      const data = (await res.json()) as { note?: PoliceNoteItem; error?: string };
      if (!res.ok || !data.note) {
        showToast(data.error || 'Kunde inte skicka meddelandet.', 'error');
        return;
      }
      setPoliceNotes((prev) => [data.note!, ...prev]);
      setTipTitle('');
      setTipBody('');
      showToast('Ditt tips skickades till MKK Polisen (simulering).', 'success');
    } catch {
      showToast('Kunde inte nå servern.', 'error');
    } finally {
      setSendingTip(false);
    }
  };

  const tabs: { id: ChildTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Kort', icon: CreditCard },
    { id: 'id', label: 'ID & Körkort', icon: IdCard },
    { id: 'membership', label: 'Medlem', icon: ShieldCheck },
    { id: 'police', label: 'Polis', icon: Shield },
    { id: 'emergency112', label: '112', icon: Siren },
    { id: 'business', label: 'Företag', icon: Building2 },
    { id: 'insurance', label: 'Försäkr.', icon: FileCheck2 },
    { id: 'news', label: 'News', icon: Newspaper },
  ];

  return (
    <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 h-[56px] px-4 sm:px-6 flex items-center justify-between bg-[#070d1e]/95 backdrop-blur-md border-b border-slate-800/80">
        <MkkLogo
          size={30}
          showText
          subtitle={childSession.ageGroup === 'youth' ? 'Ungdom' : 'Barn'}
        />
        <button
          type="button"
          onClick={logoutChild}
          className="min-h-[38px] px-3.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Logga ut
        </button>
      </header>

      {/* Navigation tabs — strictly NO card terminal */}
      <nav className="sticky top-[56px] z-10 bg-[#050914]/95 backdrop-blur-md border-b border-slate-800/70 overflow-x-auto">
        <div className="max-w-3xl mx-auto px-3 py-2 flex gap-1.5 min-w-max">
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 space-y-5">
        {tab === 'overview' && (
          <>
            <div className="space-y-1">
              <p className="text-xs text-sky-400 font-medium">
                Mitt MKK {childSession.ageGroup === 'youth' ? 'Ungdom' : 'Barn'} · Målsman: {childSession.guardian1Name || childSession.parentName}
              </p>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                Hej, {childSession.displayName}!
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                Barnkod: {childSession.childCode}
              </p>
            </div>

            {/* Digital MKP Barnkort (NO card terminal) */}
            <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-[#102048] to-[#070d1e] border border-sky-400/30 p-6 space-y-5 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-100 inline-flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4" />
                  Mitt MKK Barnkort
                </span>
                <span className={`text-[11px] font-semibold ${childSession.cardStatus === 'frozen' ? 'text-amber-300' : 'text-emerald-300'}`}>
                  {childSession.cardStatus === 'frozen' ? 'Fryst av förälder' : 'Aktivt'}
                </span>
              </div>
              <div className="font-mono text-xl sm:text-2xl tracking-[0.18em] text-white">
                {childSession.cardMaskedNumber || `5390 •••• •••• ${childSession.cardLast4 || '0000'}`}
              </div>
              <div className="flex items-end justify-between gap-4 pt-1 border-t border-white/15">
                <div>
                  <div className="text-[11px] text-sky-100/80 inline-flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5" />
                    Ditt MKP-saldo
                  </div>
                  <div className="font-display font-bold text-3xl tabular-nums text-white mt-0.5">
                    {formatMkp(childSession.balance)}
                  </div>
                </div>
                <div className="text-right text-xs text-sky-100/90 space-y-0.5">
                  <div className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    Veckopeng: {formatMkp(childSession.weeklyAllowance)}
                  </div>
                  <div>Köpgräns: {formatMkp(childSession.spendingLimit)}/dag</div>
                </div>
              </div>
            </section>

            {/* Guardians card */}
            <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-2.5">
              <h2 className="font-display text-sm font-semibold text-white">Målsmans kontaktuppgifter</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#070d1e] border border-slate-800 p-3">
                  <div className="text-slate-400">Målsman 1</div>
                  <div className="font-semibold text-slate-100 mt-0.5">
                    {childSession.guardian1Name || childSession.parentName}
                  </div>
                  {childSession.guardian1Phone && (
                    <div className="text-sky-400 inline-flex items-center gap-1 mt-1 font-mono">
                      <Phone className="w-3 h-3" />
                      {childSession.guardian1Phone}
                    </div>
                  )}
                </div>
                {childSession.guardian2Name && (
                  <div className="rounded-xl bg-[#070d1e] border border-slate-800 p-3">
                    <div className="text-slate-400">Målsman 2</div>
                    <div className="font-semibold text-slate-100 mt-0.5">{childSession.guardian2Name}</div>
                    {childSession.guardian2Phone && (
                      <div className="text-sky-400 inline-flex items-center gap-1 mt-1 font-mono">
                        <Phone className="w-3 h-3" />
                        {childSession.guardian2Phone}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Own MKK-kod */}
            <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-sky-400" />
                    Din egen MKK-kod
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {childSession.hasMkkCode
                      ? 'Du har skapat en egen MKK-kod som du kan logga in med nästa gång.'
                      : 'Skapa en egen MKK-kod (4–8 siffror) så slipper du be om förälderns PIN-kod varje gång.'}
                  </p>
                </div>
                {childSession.hasMkkCode && (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
              </div>

              {!showCodeForm ? (
                <button
                  type="button"
                  onClick={() => setShowCodeForm(true)}
                  className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
                >
                  {childSession.hasMkkCode ? 'Byt min MKK-kod' : 'Skapa min MKK-kod'}
                </button>
              ) : (
                <form onSubmit={(e) => void handleSaveCode(e)} className="space-y-3 pt-1">
                  <div>
                    <label className="text-xs text-slate-400">Ny MKK-kod (4–8 siffror)</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full mt-1 min-h-[44px] px-4 rounded-xl bg-[#070d1e] border border-slate-700 text-center text-lg tracking-[0.35em] font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Upprepa MKK-kod</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full mt-1 min-h-[44px] px-4 rounded-xl bg-[#070d1e] border border-slate-700 text-center text-lg tracking-[0.35em] font-mono"
                      required
                    />
                  </div>
                  {error && (
                    <div className="rounded-xl bg-red-950/60 border border-red-800/70 p-2.5 text-xs text-red-200">
                      {error}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCodeForm(false);
                        setError('');
                      }}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-700 text-xs font-medium text-slate-300"
                    >
                      Avbryt
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {saving ? 'Sparar...' : 'Spara MKK-kod'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </>
        )}

        {tab === 'id' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
              <IdCard className="w-6 h-6 text-sky-400" />
              Mitt ID-kort &amp; Körkort
            </h1>

            <section className="rounded-3xl bg-gradient-to-br from-[#102048] via-[#0b1326] to-[#070d1e] border border-sky-500/40 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-300">Mitt MKK · Digitalt ID-kort</span>
                <span className="text-[11px] text-slate-300">
                  {childSession.idCardActive && childSession.idCardNumber ? 'Giltigt (simulering)' : 'Ej utfärdat'}
                </span>
              </div>
              <div className="space-y-1">
                <div className="font-display text-2xl font-bold">{childSession.displayName}</div>
                <div className="text-xs text-slate-300">
                  Födelseår: {childSession.birthYear || '—'} · Målsman: {childSession.guardian1Name || childSession.parentName}
                </div>
              </div>
              <div className="font-mono text-sm text-sky-300 pt-2 border-t border-white/10">
                ID-nr: {childSession.idCardNumber || 'Be föräldern aktivera ID-kort'}
              </div>
            </section>

            <section className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3">
              <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
                <CarFront className="w-5 h-5 text-sky-400" />
                Körkort / Förarbevis
              </h2>
              {childSession.licenseType && childSession.licenseType !== 'none' ? (
                <div className="rounded-xl bg-[#070d1e] border border-blue-500/40 p-4 space-y-1">
                  <div className="text-base font-bold text-white">{LICENSE_LABELS[childSession.licenseType]}</div>
                  <div className="font-mono text-xs text-sky-300">
                    Behörighetsnr: {childSession.licenseNumber || 'Registrerat'}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Inget körkort eller förarbevis tillagt ännu. Föräldern kan lägga in A-traktor, moped klass 2 eller AM via Barn &amp; ungdom.
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                ID-kort och körkort/förarbevis i Mitt MKK är interna simuleringar och ersätter inte officiella statliga handlingar.
              </p>
            </section>
          </div>
        )}

        {tab === 'membership' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-sky-400" />
              Medlemskap i Mitt MKK
            </h1>
            <section className="rounded-3xl bg-gradient-to-br from-blue-600/30 via-[#0b1326] to-[#070d1e] border border-blue-500/30 p-6 space-y-3">
              <div className="text-xs font-semibold text-sky-300">
                Mitt MKK {childSession.ageGroup === 'youth' ? 'Ungdomsmedlem' : 'Barnmedlem'}
              </div>
              <div className="font-display text-2xl font-bold">{childSession.displayName}</div>
              <div className="font-mono text-xs text-slate-300">Medlemskod: {childSession.childCode}</div>
              <div className="pt-3 border-t border-white/10 text-xs text-slate-300 space-y-1">
                <p>• Rabatt och förmåner hos anslutna Mitt MKK-butiker och föreningar.</p>
                <p>• Tillgång till trygga nyheter, polisens info och målsmanskontakt.</p>
              </div>
            </section>
          </div>
        )}

        {tab === 'police' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
                <Shield className="w-6 h-6 text-sky-400" />
                MKK Polisen (Barn &amp; ungdom)
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Intern Mitt MKK-simulering — vid verklig nödsituation ring alltid 112.
              </p>
            </div>

            <form onSubmit={(e) => void handleSendPoliceTip(e)} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold">Skicka tips eller trygghetsfråga</h2>
              <input
                value={tipTitle}
                onChange={(e) => setTipTitle(e.target.value)}
                placeholder="Kort rubrik"
                required
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm"
              />
              <textarea
                value={tipBody}
                onChange={(e) => setTipBody(e.target.value)}
                placeholder="Beskriv vad som hänt eller vad du undrar över..."
                rows={3}
                required
                className="w-full p-3 rounded-xl bg-[#070d1e] border border-slate-700 text-sm"
              />
              <button
                type="submit"
                disabled={sendingTip}
                className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {sendingTip ? 'Skickar...' : 'Skicka till MKK Polisen'}
              </button>
            </form>

            {policeNotes.length > 0 && (
              <div className="space-y-2.5">
                <h2 className="font-display text-sm font-semibold">Dina skickade ärenden</h2>
                {policeNotes.map((n) => (
                  <div key={n.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-sky-400 font-mono">
                      <span>{n.id}</span>
                      <span>Mottaget</span>
                    </div>
                    <div className="text-sm font-semibold">{n.title}</div>
                    <p className="text-xs text-slate-300">{n.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'emergency112' && (
          <Emergency112Screen
            embedded
            overrideName={childSession.displayName}
            overridePhone={childSession.guardian1Phone || ''}
          />
        )}

        {tab === 'business' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
                <Building2 className="w-6 h-6 text-sky-400" />
                MKK Företag
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Här kan du se registrerade företag i Mitt MKK. Kortterminal och kassa är avstängt för barn- och ungdomskonton.
              </p>
            </div>
            {businesses.length === 0 ? (
              <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-xs text-slate-400">
                Inga företag har synkats ännu.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {businesses.map((biz) => (
                  <div key={biz.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 p-4 space-y-1.5">
                    <div className="text-xs text-sky-400">{biz.category}</div>
                    <div className="text-base font-semibold text-white">{biz.name}</div>
                    <p className="text-xs text-slate-400 line-clamp-2">{biz.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'insurance' && (
          <div className="space-y-4">
            <div>
              <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
                <FileCheck2 className="w-6 h-6 text-sky-400" />
                MKK Försäkringskassan
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Information för barn och ungdomar (MKK-simulering, inte officiell myndighet).
              </p>
            </div>
            <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 space-y-3 text-xs text-slate-300 leading-relaxed">
              <p><strong className="text-white">Sjukdom eller VAB:</strong> Din målsman ({childSession.guardian1Name || childSession.parentName}) hanterar sjukanmälan och VAB-ansökningar i sitt eget Mitt MKK-konto.</p>
              <p><strong className="text-white">Barn- &amp; studieinfo:</strong> Behöver du ett intyg eller hjälp kontaktar du din målsman direkt från startsidan.</p>
            </div>
          </div>
        )}

        {tab === 'news' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
              <Newspaper className="w-6 h-6 text-sky-400" />
              MKK News
            </h1>
            {news.length === 0 ? (
              <div className="rounded-2xl bg-[#0b1326] border border-slate-800 p-5 text-xs text-slate-400">
                Inga publicerade nyheter ännu.
              </div>
            ) : (
              <div className="space-y-3">
                {news.map((item) => (
                  <article key={item.id} className="rounded-2xl bg-[#0b1326] border border-slate-800 overflow-hidden">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt={item.title} referrerPolicy="no-referrer" className="w-full h-40 object-cover" />
                    )}
                    <div className="p-4 space-y-1">
                      <div className="text-[11px] text-sky-400">{item.category} · {item.authorName}</div>
                      <h2 className="text-base font-semibold text-white">{item.title}</h2>
                      <p className="text-xs text-slate-300 leading-relaxed">{item.summary}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg max-w-[90vw] text-center ${
            toast.kind === 'error'
              ? 'bg-red-600 text-white'
              : toast.kind === 'success'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-950'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
