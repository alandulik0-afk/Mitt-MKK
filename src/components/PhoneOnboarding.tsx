import React, { useEffect, useState } from 'react';
import { Phone, ShieldCheck } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatPhoneDisplay, isValidPhone, normalizePhone } from '../utils/phone';
import { MkkLogo } from './MkkLogo';

export const PhoneOnboarding: React.FC = () => {
  const { user, profile, accounts, signOutUser, showToast } = useMkk();
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile?.displayName && !displayName) {
      setDisplayName(profile.displayName);
    }
  }, [profile?.displayName, displayName]);

  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');

    const normalized = normalizePhone(phone);
    if (!isValidPhone(phone)) {
      setError('Ange ett giltigt telefonnummer (8–15 siffror, t.ex. 070-123 45 67).');
      return;
    }

    if (!personalAccount) {
      setError('Ditt MKP-konto håller på att skapas. Vänta ett ögonblick och försök igen.');
      return;
    }

    setBusy(true);
    try {
      const dirRef = doc(db, 'swishDirectory', normalized);
      const existing = await getDoc(dirRef);
      if (existing.exists() && existing.data().ownerId !== user.uid) {
        setError('Det här telefonnumret är redan kopplat till ett annat MKK-konto.');
        setBusy(false);
        return;
      }

      const finalName = (displayName.trim() || profile?.displayName || 'Medborgare').slice(0, 80);
      const formatted = formatPhoneDisplay(normalized);

      if (existing.exists()) {
        await updateDoc(dirRef, {
          displayName: finalName,
          username: profile?.username || 'medborgare',
          accountId: personalAccount.id,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(dirRef, {
          ownerId: user.uid,
          displayName: finalName,
          username: profile?.username || 'medborgare',
          accountId: personalAccount.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'userPrivate', user.uid), {
        phone: formatted,
        updatedAt: serverTimestamp(),
      });

      if (profile && finalName !== profile.displayName) {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: finalName,
          updatedAt: serverTimestamp(),
        });
      }

      showToast(`Telefonnummer ${formatted} kopplades till Swish & MKK ID.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kunde inte spara telefonnummer.';
      if (msg.includes('insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, `swishDirectory/${normalized}`);
      }
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#050914] text-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-3xl bg-[#0b1326] border border-slate-800 p-7 space-y-6">
        <div className="flex items-center justify-between">
          <MkkLogo size={38} showText subtitle="MKK ID · Aktivering" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Ange ditt telefonnummer
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            För att använda MKK och skicka/ta emot pengar via <strong className="text-slate-200">Swish</strong> måste ett telefonnummer vara kopplat till ditt konto.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              Telefonnummer (obligatoriskt)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                inputMode="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="070-123 45 67"
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-[#070d1e] border border-slate-700 focus:border-sky-500 text-base tabular-nums focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Visningsnamn</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ditt namn"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#070d1e] border border-slate-700 focus:border-sky-500 text-sm focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-950/50 border border-red-800/70 p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !personalAccount}
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {busy ? 'Sparar...' : !personalAccount ? 'Förbereder MKP-konto...' : 'Aktivera konto & Swish'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-800">
          <span>Numret visas bara vid exakt Swish-sökning.</span>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="text-slate-400 hover:text-white underline"
          >
            Logga ut
          </button>
        </div>
      </div>
    </div>
  );
};
