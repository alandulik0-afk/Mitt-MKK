import React, { useEffect, useState } from 'react';
import {
  Baby,
  CarFront,
  Copy,
  CreditCard,
  IdCard,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { executeAtomicTransfer, makeId, randomDigits } from '../services/mkpService';
import { LICENSE_LABELS, LICENSE_SHORT } from '../utils/licenses';
import type { ChildAccount, LicenseType } from '../types';

export const FamilyScreen: React.FC = () => {
  const { user, profile, privateData, accounts, childAccounts, childHasMkkCodeMap, syncChildToServer, showToast } = useMkk();

  const [displayName, setDisplayName] = useState('');
  const [birthYear, setBirthYear] = useState('2012');
  const [ageGroup, setAgeGroup] = useState<'child' | 'youth'>('child');
  const [phone, setPhone] = useState('');
  const [guardian1Name, setGuardian1Name] = useState(profile?.displayName || '');
  const [guardian1Phone, setGuardian1Phone] = useState(privateData?.phone || '');
  const [guardian2Name, setGuardian2Name] = useState('');
  const [guardian2Phone, setGuardian2Phone] = useState('');
  const [issueIdCard, setIssueIdCard] = useState(true);
  const [licenseType, setLicenseType] = useState<LicenseType>('none');
  const [weeklyAllowance, setWeeklyAllowance] = useState('100');
  const [spendingLimit, setSpendingLimit] = useState('200');
  const [customPin, setCustomPin] = useState('');
  const [creating, setCreating] = useState(false);

  // One-time display of newly created or reset PIN (never stored in plaintext).
  const [issuedSecret, setIssuedSecret] = useState<{ childName: string; childCode: string; pin: string } | null>(null);
  const [transferAmount, setTransferAmount] = useState<Record<string, string>>({});

  useEffect(() => {
    if (profile?.displayName) {
      setGuardian1Name((prev) => prev || profile.displayName);
    }
  }, [profile?.displayName]);

  useEffect(() => {
    if (privateData?.phone) {
      setGuardian1Phone((prev) => prev || privateData.phone);
    }
  }, [privateData?.phone]);

  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];

  const handleCreateChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!displayName.trim()) {
      showToast('Ange barnets eller ungdomens namn.', 'error');
      return;
    }
    const g1 = (guardian1Name || profile?.displayName || '').trim();
    if (!g1) {
      showToast('Fyll i minst en målmans namn.', 'error');
      return;
    }

    const pin = customPin.replace(/\D/g, '') || randomDigits(6);
    if (pin.length < 4 || pin.length > 8) {
      showToast('PIN-koden måste vara 4–8 siffror (eller lämna tom för slumpad kod).', 'error');
      return;
    }

    setCreating(true);
    try {
      const hashRes = await fetch('/api/mkk/auth/hash-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pin }),
      });
      const hashData = (await hashRes.json()) as { salt?: string; hash?: string; error?: string };
      if (!hashRes.ok || !hashData.salt || !hashData.hash) {
        showToast(hashData.error || 'Kunde inte kryptera PIN-koden.', 'error');
        return;
      }

      const childId = makeId('cld');
      const childCode = `BARN-${randomDigits(4)}`;
      const parsedYear = Math.max(1950, Math.min(2030, Math.floor(Number(birthYear) || 2012)));
      const idCardNumber = issueIdCard ? `ID-${randomDigits(6)}` : '';
      const licenseNumber = licenseType !== 'none' ? `KK-${randomDigits(6)}` : '';
      const cardLast4 = randomDigits(4);
      const cardMaskedNumber = `5390 •••• •••• ${cardLast4}`;
      const weekly = Math.max(0, Math.min(1_000_000, Number(weeklyAllowance) || 0));
      const limit = Math.max(0, Math.min(1_000_000, Number(spendingLimit) || 0));
      const parentName = g1.slice(0, 80);

      const newChildData = {
        ownerId: user.uid,
        parentName,
        guardian1Name: g1.slice(0, 80),
        guardian1Phone: guardian1Phone.trim().slice(0, 32),
        guardian2Name: guardian2Name.trim().slice(0, 80),
        guardian2Phone: guardian2Phone.trim().slice(0, 32),
        birthYear: parsedYear,
        idCardNumber,
        idCardActive: issueIdCard,
        licenseType,
        licenseNumber,
        cardLast4,
        cardMaskedNumber,
        cardStatus: 'active' as const,
        childCode,
        displayName: displayName.trim().slice(0, 80),
        ageGroup,
        phone: phone.trim().slice(0, 32),
        pinHash: hashData.hash,
        pinSalt: hashData.salt,
        mkkCodeHash: '',
        mkkCodeSalt: '',
        balance: 0,
        weeklyAllowance: weekly,
        spendingLimit: limit,
        status: 'active' as const,
      };

      await setDoc(doc(db, 'childAccounts', childId), {
        ...newChildData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await syncChildToServer({ id: childId, ...newChildData });

      setIssuedSecret({ childName: displayName.trim(), childCode, pin });
      setDisplayName('');
      setPhone('');
      setGuardian2Name('');
      setGuardian2Phone('');
      setLicenseType('none');
      setCustomPin('');
      showToast('Barnkonto med kort skapat! Ge barnkoden och PIN-koden till barnet.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte skapa barnkonto.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateLicense = async (child: ChildAccount, nextType: LicenseType) => {
    const nextNumber = nextType === 'none' ? '' : child.licenseNumber || `KK-${randomDigits(6)}`;
    try {
      await updateDoc(doc(db, 'childAccounts', child.id), {
        licenseType: nextType,
        licenseNumber: nextNumber,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, licenseType: nextType, licenseNumber: nextNumber });
      showToast(
        nextType === 'none'
          ? 'Körkort / förarbevis borttaget.'
          : `${LICENSE_SHORT[nextType]} tillagt på ${child.displayName}.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte uppdatera körkort / förarbevis.', 'error');
    }
  };

  const handleToggleIdCard = async (child: ChildAccount) => {
    const nextActive = !(child.idCardActive !== false && Boolean(child.idCardNumber));
    const nextNumber = nextActive ? child.idCardNumber || `ID-${randomDigits(6)}` : child.idCardNumber || '';
    try {
      await updateDoc(doc(db, 'childAccounts', child.id), {
        idCardActive: nextActive,
        idCardNumber: nextNumber,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, idCardActive: nextActive, idCardNumber: nextNumber });
      showToast(nextActive ? 'Digitalt ID-kort aktiverat.' : 'ID-kort pausat.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte uppdatera ID-kort.', 'error');
    }
  };

  const handleToggleCardStatus = async (child: ChildAccount) => {
    const nextCardStatus = child.cardStatus === 'frozen' ? 'active' : 'frozen';
    try {
      await updateDoc(doc(db, 'childAccounts', child.id), {
        cardStatus: nextCardStatus,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, cardStatus: nextCardStatus });
      showToast(nextCardStatus === 'active' ? 'Barnkortet är aktivt igen.' : 'Barnkortet har frysts.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte ändra kortstatus.', 'error');
    }
  };

  const handleResetPin = async (child: ChildAccount) => {
    const newPin = randomDigits(6);
    try {
      const hashRes = await fetch('/api/mkk/auth/hash-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: newPin }),
      });
      const hashData = (await hashRes.json()) as { salt?: string; hash?: string; error?: string };
      if (!hashRes.ok || !hashData.salt || !hashData.hash) {
        showToast(hashData.error || 'Kunde inte skapa ny PIN.', 'error');
        return;
      }

      await updateDoc(doc(db, 'childAccounts', child.id), {
        pinHash: hashData.hash,
        pinSalt: hashData.salt,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, pinHash: hashData.hash, pinSalt: hashData.salt });
      setIssuedSecret({ childName: child.displayName, childCode: child.childCode, pin: newPin });
      showToast('Ny PIN-kod skapad.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte återställa PIN-kod.', 'error');
    }
  };

  const handleToggleStatus = async (child: ChildAccount) => {
    const nextStatus = child.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'childAccounts', child.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, status: nextStatus });
      showToast(nextStatus === 'active' ? 'Barnkontot återaktiverades.' : 'Barnkontot pausades.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte ändra kontostatus.', 'error');
    }
  };

  const handleDeleteChild = async (child: ChildAccount) => {
    try {
      await deleteDoc(doc(db, 'childAccounts', child.id));
      await fetch(`/api/mkk/child/sync/${encodeURIComponent(child.childCode)}`, { method: 'DELETE' }).catch(() => null);
      showToast('Barnkontot togs bort.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte ta bort barnkontot.', 'error');
    }
  };

  const handleSendAllowance = async (child: ChildAccount) => {
    if (!user || !personalAccount) {
      showToast('Inget personligt bankkonto hittades.', 'error');
      return;
    }
    const raw = Number(transferAmount[child.id] || child.weeklyAllowance || 0);
    if (!Number.isFinite(raw) || raw <= 0) {
      showToast('Ange ett belopp större än 0 MKP.', 'error');
      return;
    }
    try {
      await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: personalAccount.id,
        toAccountId: '',
        amount: raw,
        channel: 'bank',
        note: `Veckopeng / påfyllning till ${child.displayName} (${child.childCode})`,
        fromLabel: profile?.displayName || 'Förälder',
        toLabel: `${child.displayName} (Barnkonto)`,
      });
      const nextBalance = Math.round(((Number(child.balance) || 0) + raw) * 100) / 100;
      await updateDoc(doc(db, 'childAccounts', child.id), {
        balance: nextBalance,
        updatedAt: serverTimestamp(),
      });
      await syncChildToServer({ ...child, balance: nextBalance });
      setTransferAmount((prev) => ({ ...prev, [child.id]: '' }));
      showToast(`Skickade ${formatMkp(raw)} till ${child.displayName}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte skicka MKP.', 'error');
    }
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(() => showToast(`${label} kopierad.`, 'success'));
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Baby className="w-6 h-6 text-sky-400" />
          Mitt MKK Barn &amp; ungdom
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Fyll i målsmans uppgifter, skapa digitalt ID-kort, barnkort och eventuellt körkort/förarbevis (t.ex. A-traktor eller moped klass 2). Barnet får ingen kortterminal.
        </p>
      </div>

      {issuedSecret && (
        <div className="rounded-2xl bg-blue-950/60 border border-sky-500/50 p-5 space-y-3 text-slate-100">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Inloggningsuppgifter för {issuedSecret.childName} (visas bara en gång)
              </h2>
              <p className="text-xs text-sky-200/80 mt-0.5">
                Av säkerhetsskäl sparas inte PIN-koden i klartext. Lämna barnkod och PIN-kod direkt till barnet.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIssuedSecret(null)}
              className="text-xs text-sky-300 hover:underline shrink-0"
            >
              Stäng
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#070d1e] border border-slate-700 p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400">Barnkod</div>
                <div className="font-mono text-lg font-bold tracking-wider">{issuedSecret.childCode}</div>
              </div>
              <button
                type="button"
                onClick={() => copyText(issuedSecret.childCode, 'Barnkod')}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-800 text-sky-400"
                aria-label="Kopiera barnkod"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#070d1e] border border-slate-700 p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400">PIN-kod från förälder</div>
                <div className="font-mono text-lg font-bold tracking-[0.25em]">{issuedSecret.pin}</div>
              </div>
              <button
                type="button"
                onClick={() => copyText(issuedSecret.pin, 'PIN-kod')}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-800 text-sky-400"
                aria-label="Kopiera PIN-kod"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create child form */}
      <form
        onSubmit={(e) => void handleCreateChild(e)}
        className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
          <Plus className="w-4 h-4 text-sky-400" />
          Skapa Mitt MKK-konto till barn / ungdom
        </h2>

        {/* Barnets uppgifter */}
        <div className="space-y-3">
          <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">Barnets uppgifter &amp; behörighet</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs text-slate-500">Barnets namn *</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="T.ex. Alma"
                required
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Födelseår</label>
              <input
                type="number"
                min={1990}
                max={2026}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Åldersgrupp</label>
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value === 'youth' ? 'youth' : 'child')}
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="child">Barn</option>
                <option value="youth">Ungdom</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500">Körkort / förarbevis (simulering)</label>
              <select
                value={licenseType}
                onChange={(e) => setLicenseType(e.target.value as LicenseType)}
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="none">Inget körkort / förarbevis</option>
                <option value="a_traktor">A-traktor (AM-traktor)</option>
                <option value="moped_klass_2">Moped klass 2 (Förarbevis)</option>
                <option value="am">AM-körkort (Moped klass 1)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500">Barnets telefon (valfritt)</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="070-000 00 00"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Egen PIN-kod (tom = slumpas)</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={customPin}
                onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Slumpas 6 siffror"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm font-mono"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={issueIdCard}
              onChange={(e) => setIssueIdCard(e.target.checked)}
              className="rounded border-slate-400"
            />
            Skapa digitalt Mitt MKK ID-kort till barnet (simulering)
          </label>
        </div>

        {/* Målsmans uppgifter */}
        <div className="space-y-3 pt-3 border-t border-slate-200/70 dark:border-slate-800">
          <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Målsmans uppgifter (så mamma eller pappa ser barnet på startsidan)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs text-slate-500">Målsman 1 (mamma / pappa) *</label>
              <input
                value={guardian1Name}
                onChange={(e) => setGuardian1Name(e.target.value)}
                placeholder="Namn på vårdnadshavare"
                required
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Telefon till målsman 1</label>
              <input
                type="tel"
                value={guardian1Phone}
                onChange={(e) => setGuardian1Phone(e.target.value)}
                placeholder="070-123 45 67"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Målsman 2 (valfritt)</label>
              <input
                value={guardian2Name}
                onChange={(e) => setGuardian2Name(e.target.value)}
                placeholder="Andra förälderns namn"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Telefon till målsman 2 (valfritt)</label>
              <input
                type="tel"
                value={guardian2Phone}
                onChange={(e) => setGuardian2Phone(e.target.value)}
                placeholder="070-987 65 43"
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
          </div>
        </div>

        {/* Ekonomi */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-slate-200/70 dark:border-slate-800">
          <div>
            <label className="text-xs text-slate-500">Veckopeng (MKP)</label>
            <input
              type="number"
              min={0}
              value={weeklyAllowance}
              onChange={(e) => setWeeklyAllowance(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Köpgräns per dag på barnkort (MKP)</label>
            <input
              type="number"
              min={0}
              value={spendingLimit}
              onChange={(e) => setSpendingLimit(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-500 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            Skapar automatiskt ett digitalt MKP-barnkort (ingen kortterminal).
          </div>
          <button
            type="submit"
            disabled={creating}
            className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold"
          >
            {creating ? 'Skapar...' : 'Skapa barnkonto'}
          </button>
        </div>
      </form>

      {/* Existing child accounts */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-semibold">Dina kopplade barnkonton</h2>
        {childAccounts.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
            Du har inte skapat några barn- eller ungdomskonton ännu.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {childAccounts.map((child) => (
              <div
                key={child.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold">{child.displayName}</h3>
                      <span
                        className={`text-[11px] font-semibold ${
                          child.status === 'active' ? 'text-emerald-500' : 'text-amber-500'
                        }`}
                      >
                        {child.status === 'active' ? 'Aktiv' : 'Pausad'}
                      </span>
                      {child.idCardActive !== false && child.idCardNumber && (
                        <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                          ID-kort
                        </span>
                      )}
                      {child.licenseType && child.licenseType !== 'none' && (
                        <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          {LICENSE_SHORT[child.licenseType]}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      {child.childCode} · {child.ageGroup === 'youth' ? 'Ungdom' : 'Barn'}
                      {child.birthYear ? ` · Född ${child.birthYear}` : ''}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Målsman: {child.guardian1Name || child.parentName}
                      {child.guardian1Phone ? ` (${child.guardian1Phone})` : ''}
                      {child.guardian2Name ? ` · ${child.guardian2Name}` : ''}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Saldo</div>
                    <div className="font-display font-bold text-xl tabular-nums">{formatMkp(child.balance)}</div>
                  </div>
                </div>

                {/* Kort, ID-kort & Körkort row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] p-3 space-y-1">
                    <div className="text-slate-500 inline-flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-sky-400" />
                      Barnkort (ej terminal)
                    </div>
                    <div className="font-mono font-semibold">
                      •••• {child.cardLast4 || '0000'} · {child.cardStatus === 'frozen' ? 'Fryst' : 'Aktivt'}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleCardStatus(child)}
                      className="text-[11px] text-sky-500 hover:underline"
                    >
                      {child.cardStatus === 'frozen' ? 'Aktivera kort' : 'Frys kort'}
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] p-3 space-y-1">
                    <div className="text-slate-500 inline-flex items-center gap-1.5">
                      <IdCard className="w-3.5 h-3.5 text-sky-400" />
                      ID-kort (simulering)
                    </div>
                    <div className="font-mono font-semibold">
                      {child.idCardActive !== false && child.idCardNumber ? child.idCardNumber : 'Ej utfärdat'}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleIdCard(child)}
                      className="text-[11px] text-sky-500 hover:underline"
                    >
                      {child.idCardActive !== false && child.idCardNumber ? 'Pausa ID-kort' : 'Skapa ID-kort'}
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] p-3 space-y-1">
                    <div className="text-slate-500 inline-flex items-center gap-1.5">
                      <CarFront className="w-3.5 h-3.5 text-sky-400" />
                      Körkort / förarbevis
                    </div>
                    <select
                      value={child.licenseType || 'none'}
                      onChange={(e) => void handleUpdateLicense(child, e.target.value as LicenseType)}
                      aria-label={`Körkort för ${child.displayName}`}
                      className="w-full bg-transparent border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-medium"
                    >
                      {(Object.keys(LICENSE_LABELS) as LicenseType[])
                        .filter((k) => k !== 'b_kort')
                        .map((k) => (
                          <option key={k} value={k}>
                            {LICENSE_SHORT[k] || 'Inget'}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <input
                      type="number"
                      min={1}
                      placeholder={String(child.weeklyAllowance || 50)}
                      value={transferAmount[child.id] ?? ''}
                      onChange={(e) => setTransferAmount((prev) => ({ ...prev, [child.id]: e.target.value }))}
                      className="w-28 min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendAllowance(child)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Skicka MKP
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleResetPin(child)}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Ny PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleStatus(child)}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    {child.status === 'active' ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                    {child.status === 'active' ? 'Pausa' : 'Aktivera'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteChild(child)}
                    className="min-h-[38px] px-3 rounded-xl border border-red-500/40 text-red-500 text-xs font-medium inline-flex items-center gap-1.5"
                    aria-label="Ta bort barnkonto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5" />
                  {childHasMkkCodeMap[child.id] || child.mkkCodeHash
                    ? 'Barnet har sparat sin egen MKK-kod.'
                    : 'Barnet loggar in med PIN från förälder tills egen MKK-kod skapas.'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
