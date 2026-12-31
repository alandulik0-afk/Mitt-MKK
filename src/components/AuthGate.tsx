import React, { useState } from 'react';
import {
  ArrowLeft,
  Baby,
  Building2,
  CheckCircle2,
  CreditCard,
  KeyRound,
  MessageSquare,
  UserPlus,
} from 'lucide-react';
import { useMkk, type SavedCodeHint } from '../context/MkkContext';
import { GENERATED_IMAGES } from '../types';
import { MkkLogo } from './MkkLogo';
import { PWAInstallButton } from './PWAInstallButton';

type AuthMode = 'menu' | 'mkkCode' | 'child';

export const AuthGate: React.FC<{ initialMode?: AuthMode }> = ({ initialMode = 'menu' }) => {
  const {
    signIn,
    signOutUser,
    user,
    mkkCodeRecord,
    isLocked,
    savedCodeHint,
    lastChildHint,
    unlockWithMkkCode,
    loginWithSavedMkkCode,
    forgetSavedCodeHint,
    loginChild,
    authError,
    language,
  } = useMkk();

  const [mode, setMode] = useState<AuthMode>(
    isLocked ? 'mkkCode' : initialMode !== 'menu' ? initialMode : savedCodeHint && !user ? 'mkkCode' : 'menu',
  );
  const [mkkIdentifier, setMkkIdentifier] = useState('');
  const [useOtherAccount, setUseOtherAccount] = useState(false);
  const [mkkInput, setMkkInput] = useState('');
  const [verifiedAccount, setVerifiedAccount] = useState<SavedCodeHint | null>(null);

  const [childCode, setChildCode] = useState(lastChildHint?.childCode || '');
  const [childSecret, setChildSecret] = useState('');
  const [childLoginType, setChildLoginType] = useState<'pin' | 'mkkCode'>(
    lastChildHint?.hasMkkCode ? 'mkkCode' : 'pin',
  );
  const [localError, setLocalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleMkkCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSubmitting(true);

    if (user && mkkCodeRecord) {
      const res = await unlockWithMkkCode(mkkInput);
      setSubmitting(false);
      if (!res.ok) {
        setLocalError(res.error || 'Felaktig MKK-kod.');
        return;
      }
      setMkkInput('');
      return;
    }

    const identifier = useOtherAccount || !savedCodeHint ? mkkIdentifier.trim() : '';
    const res = await loginWithSavedMkkCode(identifier, mkkInput);
    setSubmitting(false);
    if (!res.ok || !res.account) {
      setLocalError(res.error || 'Kunde inte logga in med MKK-koden.');
      return;
    }
    setVerifiedAccount(res.account);
    setMkkInput('');
  };

  const handleChildSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSubmitting(true);
    const res = await loginChild(childCode, childSecret, childLoginType);
    setSubmitting(false);
    if (!res.ok) {
      setLocalError(res.error || 'Inloggningen misslyckades.');
      return;
    }
    setChildSecret('');
  };

  return (
    <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col lg:grid lg:grid-cols-12">
      {/* Left visual anchor */}
      <div className="relative lg:col-span-7 overflow-hidden min-h-[240px] lg:min-h-dvh flex flex-col justify-between p-6 lg:p-12">
        <img
          src={GENERATED_IMAGES.bankHero}
          alt="Mitt MKK metallkort"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050914] via-[#050914]/65 to-[#050914]/40" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <MkkLogo size={42} showText subtitle="MarsvinsKattkommunen" />
          <PWAInstallButton language={language} compact />
        </div>

        <div className="relative z-10 max-w-xl space-y-4 mt-8 lg:mt-0">
          <h1 className="font-display font-bold text-3xl lg:text-5xl tracking-tight text-white [text-wrap:balance]">
            Välkommen till Mitt MKK.
          </h1>
          <p className="text-sm lg:text-base text-slate-300 leading-relaxed max-w-lg">
            Banken, Marsvinspay (MKP), NFC-betalningar, Swish, barn- och ungdomskonton, företag, kommunala tjänster och kommunikation på samma säkra plattform.
          </p>
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-center p-6 sm:p-10 lg:p-14 bg-[#070d1e] border-t lg:border-t-0 lg:border-l border-slate-800/80">
        <div className="w-full max-w-md mx-auto space-y-7">
          {mode === 'menu' && (
            <>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
                  Logga in i Mitt MKK
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Välj om du vill skapa ett konto, logga in med din sparade MKK-kod eller öppna Barn / ungdom.
                </p>
              </div>

              <div className="space-y-3 text-sm text-slate-300">
                <div className="flex items-center gap-3 py-2 border-b border-slate-800/70">
                  <CreditCard className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Marsvinspay (MKP), NFC-kort &amp; Swish</span>
                </div>
                <div className="flex items-center gap-3 py-2 border-b border-slate-800/70">
                  <Baby className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Mitt MKK till barn och ungdom med föräldra-PIN</span>
                </div>
                <div className="flex items-center gap-3 py-2 border-b border-slate-800/70">
                  <Building2 className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Polisen, Skatteverket, Försäkringskassan &amp; Företag</span>
                </div>
                <div className="flex items-center gap-3 py-2">
                  <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>MKK Chat, News, Store, Alert &amp; Medlemskap</span>
                </div>
              </div>

              {(authError || localError) && (
                <div className="rounded-xl bg-red-950/50 border border-red-800/70 p-3 text-xs text-red-200">
                  {authError || localError}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => void signIn()}
                  className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
                >
                  <UserPlus className="w-4 h-4" />
                  Skapa konto / Fortsätt med Google
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLocalError('');
                    setVerifiedAccount(null);
                    setMode('mkkCode');
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-[#0b1326] hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <KeyRound className="w-4 h-4 text-sky-400" />
                  Logga in med MKK-kod
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLocalError('');
                    setMode('child');
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-[#0b1326] hover:bg-slate-800 border border-sky-500/40 text-sky-200 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Baby className="w-4 h-4 text-sky-400" />
                  Barn / ungdom
                </button>
              </div>
            </>
          )}

          {mode === 'mkkCode' && (
            <>
              <div className="space-y-2">
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalError('');
                      setVerifiedAccount(null);
                      setMode('menu');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline mb-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Tillbaka
                  </button>
                )}
                <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
                  Logga in med MKK-kod
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  {user && mkkCodeRecord
                    ? 'Ange din sparade MKK-kod för att låsa upp Mitt MKK.'
                    : savedCodeHint && !useOtherAccount
                      ? `Välkommen tillbaka, ${savedCodeHint.displayName}. Ange din sparade MKK-kod.`
                      : 'Ange din e-post eller ditt MKK-nummer och din sparade MKK-kod.'}
                </p>
              </div>

              {verifiedAccount && !user ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-4 text-xs text-emerald-100 flex items-start gap-2.5 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      Din MKK-kod är godkänd för <strong>{verifiedAccount.displayName}</strong>
                      {verifiedAccount.mkkNumber ? ` (${verifiedAccount.mkkNumber})` : ''}. Tryck nedan för att öppna ditt säkra bank- och medborgarkonto.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signIn()}
                    className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm"
                  >
                    Öppna {verifiedAccount.displayName} med Google
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerifiedAccount(null)}
                    className="w-full min-h-[40px] rounded-xl text-xs text-slate-400 hover:text-slate-200"
                  >
                    Tillbaka
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleMkkCodeSubmit(e)} className="space-y-4">
                  {!(user && mkkCodeRecord) && (useOtherAccount || !savedCodeHint) && (
                    <div>
                      <label className="text-xs text-slate-400">E-post eller MKK-nummer</label>
                      <input
                        value={mkkIdentifier}
                        onChange={(e) => setMkkIdentifier(e.target.value)}
                        placeholder="namn@exempel.se eller MKK-123456"
                        autoComplete="username"
                        className="w-full mt-1.5 min-h-[46px] px-4 rounded-xl bg-[#0b1326] border border-slate-700 text-white text-sm focus:outline-none focus:border-sky-500"
                        required
                      />
                    </div>
                  )}

                  {!(user && mkkCodeRecord) && savedCodeHint && !useOtherAccount && (
                    <div className="rounded-xl bg-[#0b1326] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{savedCodeHint.displayName}</div>
                        <div className="text-slate-400 font-mono truncate">
                          {savedCodeHint.mkkNumber || savedCodeHint.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUseOtherAccount(true);
                          setLocalError('');
                        }}
                        className="text-sky-400 hover:underline shrink-0"
                      >
                        Byt konto
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="text-xs text-slate-400">Din sparade MKK-kod (4–8 siffror)</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      autoFocus
                      maxLength={8}
                      value={mkkInput}
                      onChange={(e) => setMkkInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full mt-1.5 min-h-[50px] px-4 rounded-xl bg-[#0b1326] border border-slate-700 text-white text-center text-xl tracking-[0.4em] font-mono focus:outline-none focus:border-sky-500"
                      required
                    />
                  </div>

                  {localError && (
                    <div className="rounded-xl bg-red-950/60 border border-red-800/70 p-3 text-xs text-red-200">
                      {localError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm"
                  >
                    {submitting ? 'Kontrollerar...' : 'Logga in med MKK-kod'}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLocalError('');
                        setMode('child');
                      }}
                      className="text-sky-400 hover:underline"
                    >
                      Barn / ungdom
                    </button>
                    {user && mkkCodeRecord ? (
                      <button
                        type="button"
                        onClick={() => void signOutUser()}
                        className="text-slate-400 hover:text-slate-200"
                      >
                        Logga ut / Byt konto
                      </button>
                    ) : (
                      <div className="flex items-center gap-3">
                        {savedCodeHint && (
                          <button
                            type="button"
                            onClick={() => {
                              forgetSavedCodeHint();
                              setUseOtherAccount(false);
                              setMkkIdentifier('');
                            }}
                            className="text-slate-400 hover:text-slate-200"
                          >
                            Glöm enhet
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void signIn()}
                          className="text-sky-400 hover:underline"
                        >
                          Google-inloggning
                        </button>
                      </div>
                    )}
                  </div>
                </form>
              )}
            </>
          )}

          {mode === 'child' && (
            <>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setLocalError('');
                    setMode('menu');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Tillbaka
                </button>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
                  Mitt MKK · Barn / ungdom
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Ange barnkoden och PIN-koden du fick av din förälder, eller logga in med din sparade MKK-kod.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0b1326] border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setChildLoginType('pin');
                    setLocalError('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    childLoginType === 'pin' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  PIN från förälder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChildLoginType('mkkCode');
                    setLocalError('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    childLoginType === 'mkkCode' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Min MKK-kod
                </button>
              </div>

              <form onSubmit={(e) => void handleChildSubmit(e)} className="space-y-4">
                <div>
                  <label className="text-xs text-slate-400">Barnkod</label>
                  <input
                    value={childCode}
                    onChange={(e) => setChildCode(e.target.value.toUpperCase())}
                    placeholder="BARN-1234"
                    className="w-full mt-1 min-h-[46px] px-4 rounded-xl bg-[#0b1326] border border-slate-700 text-white font-mono text-base tracking-wider uppercase focus:outline-none focus:border-sky-500"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">
                    {childLoginType === 'pin' ? 'PIN-kod från förälder' : 'Din sparade MKK-kod'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={childSecret}
                    onChange={(e) => setChildSecret(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••••"
                    className="w-full mt-1 min-h-[48px] px-4 rounded-xl bg-[#0b1326] border border-slate-700 text-white text-center text-xl tracking-[0.35em] font-mono focus:outline-none focus:border-sky-500"
                    required
                  />
                </div>

                {localError && (
                  <div className="rounded-xl bg-red-950/60 border border-red-800/70 p-3 text-xs text-red-200">
                    {localError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm"
                >
                  {submitting ? 'Loggar in...' : 'Logga in som barn / ungdom'}
                </button>
              </form>
            </>
          )}

          <p className="text-xs text-slate-500 leading-relaxed">
            MKP är en intern digital valuta i Mitt MKK-systemet. Myndighetsfunktionerna är MKK-simuleringar och inte officiella statliga system.
          </p>
        </div>
      </div>
    </div>
  );
};
