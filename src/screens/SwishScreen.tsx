import React, { useEffect, useState } from 'react';
import { CheckCircle2, Phone, QrCode, Send, Users } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatMkp, getTranslations } from '../i18n';
import { executeAtomicTransfer } from '../services/mkpService';
import { formatPhoneDisplay, isValidPhone, normalizePhone } from '../utils/phone';
import type { Business } from '../types';

interface MatchedRecipient {
  ownerId: string;
  displayName: string;
  username: string;
  accountId: string;
  phoneKey: string;
}

export const SwishScreen: React.FC = () => {
  const { user, profile, privateData, accounts, transactions, language, showToast } = useMkk();
  const t = getTranslations(language);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientType, setRecipientType] = useState<'person' | 'business'>('person');
  const [matchedRecipient, setMatchedRecipient] = useState<MatchedRecipient | null>(null);
  const [lookupStatus, setLookupStatus] = useState<'idle' | 'loading' | 'found' | 'not_found'>('idle');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [lastRef, setLastRef] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];
  const swishTxs = transactions.filter((tx) => tx.channel === 'swish' || tx.channel === 'qr');
  const myPhone = privateData?.phone || '';

  useEffect(() => {
    if (!user) return;
    const loadBusinesses = async () => {
      try {
        const bSnap = await getDocs(
          query(collection(db, 'businesses'), where('status', '==', 'active'), limit(30)),
        );
        setBusinesses(bSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) })));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    };
    void loadBusinesses();
  }, [user]);

  // Exact lookup in swishDirectory/{phoneKey} as user types recipient phone number.
  useEffect(() => {
    if (recipientType !== 'person' || !user) {
      setMatchedRecipient(null);
      setLookupStatus('idle');
      return;
    }

    const phoneKey = normalizePhone(recipientQuery);
    if (!isValidPhone(recipientQuery)) {
      setMatchedRecipient(null);
      setLookupStatus('idle');
      return;
    }

    let cancelled = false;
    setLookupStatus('loading');
    const timer = window.setTimeout(async () => {
      try {
        const snap = await getDoc(doc(db, 'swishDirectory', phoneKey));
        if (cancelled) return;
        if (!snap.exists()) {
          setMatchedRecipient(null);
          setLookupStatus('not_found');
          return;
        }
        const data = snap.data() as Omit<MatchedRecipient, 'phoneKey'>;
        setMatchedRecipient({ ...data, phoneKey });
        setLookupStatus('found');
      } catch {
        if (!cancelled) {
          setMatchedRecipient(null);
          setLookupStatus('not_found');
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [recipientQuery, recipientType, user]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !personalAccount) {
      showToast('Privatkonto saknas.', 'error');
      return;
    }
    const val = Number(amount);
    if (!recipientQuery.trim() || !Number.isFinite(val) || val <= 0) {
      showToast('Ange mottagarens telefonnummer och ett giltigt belopp i MKP.', 'error');
      return;
    }

    setBusy(true);
    setLastRef(null);
    try {
      let targetAccountId = '';
      let targetLabel = recipientQuery.trim();

      if (recipientType === 'business') {
        const found = businesses.find(
          (b) =>
            b.name.toLowerCase() === recipientQuery.trim().toLowerCase() ||
            b.orgNumber === recipientQuery.trim(),
        );
        if (!found || !found.accountId) {
          throw new Error('Hittade inget aktivt företag med det namnet eller organisationsnumret.');
        }
        targetAccountId = found.accountId;
        targetLabel = found.name;
      } else {
        const phoneKey = normalizePhone(recipientQuery);
        if (!isValidPhone(recipientQuery)) {
          throw new Error('Ange ett giltigt telefonnummer (8–15 siffror, t.ex. 070-123 45 67).');
        }
        if (normalizePhone(myPhone) === phoneKey) {
          throw new Error('Du kan inte swisha till ditt eget telefonnummer.');
        }
        const snap = await getDoc(doc(db, 'swishDirectory', phoneKey));
        if (!snap.exists()) {
          throw new Error('Inget MKK-konto är kopplat till det telefonnumret.');
        }
        const entry = snap.data() as Omit<MatchedRecipient, 'phoneKey'>;
        targetAccountId = entry.accountId;
        targetLabel = `${entry.displayName} (${formatPhoneDisplay(phoneKey)})`;
      }

      const tx = await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: personalAccount.id,
        toAccountId: targetAccountId,
        amount: val,
        channel: 'swish',
        fromLabel: `${profile?.displayName || 'Jag'} (${myPhone || 'MKK'})`,
        toLabel: targetLabel,
        note: note || 'Swish i MKK',
      });

      setLastRef(`${tx.reference} · ${formatMkp(val)} till ${targetLabel}`);
      setAmount('');
      setNote('');
      showToast('Swish-betalning skickad!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Betalningen misslyckades.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Swish (MKK)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.swishNote}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowQr((v) => !v)}
          className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <QrCode className="w-4 h-4" />
          {showQr ? 'Dölj min QR' : 'Min QR-kod'}
        </button>
      </div>

      {showQr && (
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center gap-3">
          <div className="p-4 bg-white rounded-2xl border border-slate-200">
            <QRCodeSVG
              value={JSON.stringify({
                service: 'MKK_SWISH',
                phone: normalizePhone(myPhone),
                name: profile?.displayName || '',
                accountNumber: personalAccount?.accountNumber || '',
              })}
              size={180}
            />
          </div>
          <div className="text-sm font-semibold">{profile?.displayName || 'Medborgare'}</div>
          <div className="text-xs text-sky-600 dark:text-sky-400 font-mono tabular-nums">
            {myPhone || 'Inget nummer registrerat'}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => void handleSend(e)}
          className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">Skicka MKP</h2>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Ditt Swish-nummer: {myPhone || 'Saknas'}
              </div>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums text-right">
              Saldo: {formatMkp(personalAccount?.balance ?? 0)}
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setRecipientType('person');
                setRecipientQuery('');
              }}
              className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                recipientType === 'person'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
              }`}
            >
              Telefonnummer
            </button>
            <button
              type="button"
              onClick={() => {
                setRecipientType('business');
                setRecipientQuery('');
              }}
              className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                recipientType === 'business'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
              }`}
            >
              Företag
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">
              {recipientType === 'person' ? 'Mottagarens telefonnummer' : 'Företagsnamn eller org.nr'}
            </label>
            <div className="relative">
              {recipientType === 'person' && (
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              )}
              <input
                type={recipientType === 'person' ? 'tel' : 'text'}
                inputMode={recipientType === 'person' ? 'tel' : 'text'}
                value={recipientQuery}
                onChange={(e) => setRecipientQuery(e.target.value)}
                placeholder={recipientType === 'person' ? '070-123 45 67' : 't.ex. Nordik Design AB'}
                className={`w-full min-h-[46px] pr-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums focus:outline-none focus:border-blue-500 ${
                  recipientType === 'person' ? 'pl-10' : 'pl-3.5'
                }`}
              />
            </div>

            {recipientType === 'person' && lookupStatus === 'loading' && (
              <p className="text-xs text-slate-500">Söker mottagare...</p>
            )}
            {recipientType === 'person' && lookupStatus === 'found' && matchedRecipient && (
              <div className="text-xs text-blue-600 dark:text-sky-400 font-medium inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Mottagare: {matchedRecipient.displayName} (@{matchedRecipient.username})
              </div>
            )}
            {recipientType === 'person' && lookupStatus === 'not_found' && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Inget registrerat MKK-konto hittades för det numret.
              </p>
            )}
          </div>

          <div>
            <label className="text-xs text-slate-500 dark:text-slate-400">Belopp (MKP)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="100"
              className="w-full mt-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-base font-semibold tabular-nums focus:outline-none focus:border-blue-500"
            />
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Meddelande (valfritt)"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-500"
          />

          <button
            type="submit"
            disabled={busy || (recipientType === 'person' && lookupStatus === 'not_found')}
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            Skicka med Swish
          </button>

          {lastRef && (
            <div className="rounded-xl bg-blue-50 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800 p-3 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>{lastRef}</span>
            </div>
          )}
        </form>

        <div className="lg:col-span-5 space-y-4">
          {recipientType === 'business' && (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                Registrerade företag
              </h3>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {businesses.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">Inga aktiva företag ännu.</p>
                ) : (
                  businesses.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setRecipientQuery(b.name)}
                      className="w-full py-2.5 flex items-center justify-between text-left hover:text-blue-600 dark:hover:text-sky-400"
                    >
                      <span className="text-sm font-medium truncate">{b.name}</span>
                      <span className="text-xs font-mono text-slate-500">{b.orgNumber}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
            <h3 className="font-display text-sm font-semibold">Senaste Swish-händelser</h3>
            {swishTxs.length === 0 ? (
              <p className="text-xs text-slate-500">Inga Swish-betalningar ännu.</p>
            ) : (
              swishTxs.slice(0, 8).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-200/60 dark:border-slate-800 last:border-0"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-medium truncate">{tx.toLabel}</div>
                    <div className="text-slate-500">{tx.reference}</div>
                  </div>
                  <span className="font-semibold tabular-nums whitespace-nowrap">{formatMkp(tx.amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
