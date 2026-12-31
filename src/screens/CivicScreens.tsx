import React, { useEffect, useState } from 'react';
import { FileCheck2, Scale, Shield } from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatMkp, getTranslations } from '../i18n';
import { executeAtomicTransfer, makeId, randomDigits } from '../services/mkpService';
import type { InsuranceCase, PoliceReport, TaxRecord } from '../types';

export const PoliceScreen: React.FC = () => {
  const { user, profile, isAdmin, staffRole, language, showToast } = useMkk();
  const t = getTranslations(language);
  const canManage = isAdmin || (staffRole?.active && (staffRole.department === 'police' || staffRole.department === 'super'));

  const [reports, setReports] = useState<PoliceReport[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Stöld / Förlust');
  const [location, setLocation] = useState('');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = canManage
      ? query(collection(db, 'policeReports'), limit(40))
      : query(collection(db, 'policeReports'), where('reporterId', '==', user.uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PoliceReport, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setReports(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'policeReports'),
    );
    return unsub;
  }, [user, canManage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || title.trim().length < 2 || description.trim().length < 5) {
      showToast('Fyll i rubrik (minst 2 tecken) och beskrivning (minst 5 tecken).', 'error');
      return;
    }
    setBusy(true);
    const id = makeId('pol');
    try {
      await setDoc(doc(db, 'policeReports', id), {
        reporterId: user.uid,
        reporterName: profile?.displayName || 'Medborgare',
        caseNumber: `POL-${randomDigits(6)}`,
        category,
        title: title.trim().slice(0, 100),
        description: description.trim().slice(0, 1200),
        location: location.trim().slice(0, 120),
        incidentDate,
        status: 'received',
        officerNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setLocation('');
      setDescription('');
      showToast('Polisanmälan registrerad i MKK.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `policeReports/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (r: PoliceReport, status: PoliceReport['status']) => {
    try {
      await updateDoc(doc(db, 'policeReports', r.id), {
        status,
        officerNotes: `Status uppdaterad till ${status} av ${profile?.displayName || 'personal'}.`,
        updatedAt: serverTimestamp(),
      });
      showToast('Ärendestatus uppdaterad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `policeReports/${r.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Shield className="w-6 h-6 text-blue-600 dark:text-sky-400" />
          MKK Polisen
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.policeNote}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
        >
          <h2 className="font-display text-base font-semibold">Ny anmälan</h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rubrik"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option>Stöld / Förlust</option>
            <option>Bedrägeri</option>
            <option>Skadegörelse</option>
            <option>Trafikärende</option>
            <option>Övrigt</option>
          </select>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Plats"
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <input
              type="date"
              value={incidentDate}
              onChange={(e) => setIncidentDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Beskriv händelsen..."
            rows={4}
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Skicka anmälan
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kontakt MKK Polisen: polisen@marsvinskattkommunen.local
          </p>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-semibold">
            {canManage ? 'Ärendehantering (personal/admin)' : 'Mina anmälningar'}
          </h2>
          {reports.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga registrerade ärenden ännu.
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      {r.caseNumber} · {r.category} · {r.incidentDate}
                    </div>
                    <h3 className="font-semibold text-sm mt-0.5">{r.title}</h3>
                  </div>
                  <span className="text-xs font-medium text-blue-600 dark:text-sky-400 capitalize">
                    {r.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{r.description}</p>
                {r.officerNotes && (
                  <p className="text-xs text-sky-600 dark:text-sky-300 pt-1">Anteckning: {r.officerNotes}</p>
                )}
                {canManage && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    {(['investigating', 'resolved', 'closed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void updateStatus(r, st)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {st === 'investigating' ? 'Utreds' : st === 'resolved' ? 'Löst' : 'Stängd'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const TaxScreen: React.FC = () => {
  const { user, accounts, isAdmin, staffRole, language, showToast } = useMkk();
  const t = getTranslations(language);
  const canManage = isAdmin || (staffRole?.active && (staffRole.department === 'tax' || staffRole.department === 'super'));

  const [records, setRecords] = useState<TaxRecord[]>([]);
  const [gross, setGross] = useState('320000');
  const [deductions, setDeductions] = useState('15000');
  const [taxType, setTaxType] = useState<'personal' | 'business'>('personal');
  const [calcResult, setCalcResult] = useState<{
    municipalTax: number;
    stateTax: number;
    employerFee: number;
    totalTax: number;
    netIncome: number;
    effectiveRate: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];

  useEffect(() => {
    if (!user) return;
    const q = canManage
      ? query(collection(db, 'taxRecords'), limit(40))
      : query(collection(db, 'taxRecords'), where('ownerId', '==', user.uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaxRecord, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'taxRecords'),
    );
    return unsub;
  }, [user, canManage]);

  const handleCalculate = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/mkk/tax/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grossIncome: Number(gross) || 0,
          deductions: Number(deductions) || 0,
          type: taxType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kunde inte beräkna skatt.');
      setCalcResult(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Beräkningsfel.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRecord = async () => {
    if (!user || !calcResult) return;
    const id = makeId('tax');
    try {
      await setDoc(doc(db, 'taxRecords', id), {
        ownerId: user.uid,
        businessId: '',
        recordType: taxType,
        year: new Date().getFullYear(),
        grossIncome: Number(gross) || 0,
        deductions: Number(deductions) || 0,
        municipalTax: calcResult.municipalTax,
        stateTax: calcResult.stateTax,
        employerFee: calcResult.employerFee,
        totalTax: calcResult.totalTax,
        netIncome: calcResult.netIncome,
        status: 'submitted',
        txId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('Skatteberäkning sparad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `taxRecords/${id}`);
    }
  };

  const handlePayTax = async (rec: TaxRecord) => {
    if (!user || !personalAccount) return;
    setBusy(true);
    try {
      const tx = await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: personalAccount.id,
        amount: rec.totalTax,
        channel: 'tax',
        fromLabel: personalAccount.accountName,
        toLabel: 'MKK Skatteverket',
        note: `Skatteinbetalning ${rec.year}`,
      });
      await updateDoc(doc(db, 'taxRecords', rec.id), {
        status: 'paid',
        txId: tx.txId,
        updatedAt: serverTimestamp(),
      });
      showToast('Skatt betalad med MKP.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte betala skatt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Scale className="w-6 h-6 text-blue-600 dark:text-sky-400" />
          MKK Skatteverket
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.simulationNote}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-4 h-fit">
          <h2 className="font-display text-base font-semibold">Skatteberäkning</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTaxType('personal')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold ${
                taxType === 'personal' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-[#070d1e]'
              }`}
            >
              Privatperson
            </button>
            <button
              type="button"
              onClick={() => setTaxType('business')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold ${
                taxType === 'business' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-[#070d1e]'
              }`}
            >
              Företag
            </button>
          </div>
          <div>
            <label className="text-xs text-slate-500">Årsinkomst / vinst (MKP)</label>
            <input
              type="number"
              min="0"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Avdrag (MKP)</label>
            <input
              type="number"
              min="0"
              value={deductions}
              onChange={(e) => setDeductions(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCalculate()}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Beräkna på servern
          </button>

          {calcResult && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
              <div className="flex justify-between"><span>Kommunal/bolagsskatt</span><span className="tabular-nums font-semibold">{formatMkp(calcResult.municipalTax)}</span></div>
              {calcResult.stateTax > 0 && <div className="flex justify-between"><span>Statlig skatt</span><span className="tabular-nums font-semibold">{formatMkp(calcResult.stateTax)}</span></div>}
              {calcResult.employerFee > 0 && <div className="flex justify-between"><span>Arbetsgivaravgift</span><span className="tabular-nums font-semibold">{formatMkp(calcResult.employerFee)}</span></div>}
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2 text-sm font-bold">
                <span>Total skatt ({calcResult.effectiveRate}%)</span>
                <span className="tabular-nums">{formatMkp(calcResult.totalTax)}</span>
              </div>
              <div className="flex justify-between text-blue-600 dark:text-sky-400 font-semibold">
                <span>Netto</span>
                <span className="tabular-nums">{formatMkp(calcResult.netIncome)}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveRecord()}
                className="w-full mt-2 min-h-[40px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 font-semibold"
              >
                Skicka in deklaration
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-semibold">Skattehistorik &amp; betalningar</h2>
          {records.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga deklarationer sparade ännu.
            </div>
          ) : (
            records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs text-slate-500">
                    {rec.recordType === 'business' ? 'Företag' : 'Privatperson'} · {rec.year} · {rec.status}
                  </div>
                  <div className="font-semibold tabular-nums mt-0.5">Skatt: {formatMkp(rec.totalTax)}</div>
                  <div className="text-xs text-slate-500 tabular-nums">Brutto: {formatMkp(rec.grossIncome)} · Netto: {formatMkp(rec.netIncome)}</div>
                </div>
                {rec.status !== 'paid' && rec.ownerId === user?.uid && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePayTax(rec)}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Betala med MKP
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const InsuranceScreen: React.FC = () => {
  const { user, profile, isAdmin, staffRole, language, showToast } = useMkk();
  const t = getTranslations(language);
  const canManage = isAdmin || (staffRole?.active && (staffRole.department === 'insurance' || staffRole.department === 'super'));

  const [cases, setCases] = useState<InsuranceCase[]>([]);
  const [caseType, setCaseType] = useState<InsuranceCase['caseType']>('sick_leave');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [childName, setChildName] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = canManage
      ? query(collection(db, 'insuranceCases'), limit(40))
      : query(collection(db, 'insuranceCases'), where('ownerId', '==', user.uid), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceCase, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setCases(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'insuranceCases'),
    );
    return unsub;
  }, [user, canManage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || title.trim().length < 2 || description.trim().length < 4) {
      showToast('Ange rubrik (minst 2 tecken) och beskrivning (minst 4 tecken).', 'error');
      return;
    }
    setBusy(true);
    const id = makeId('ins');
    try {
      await setDoc(doc(db, 'insuranceCases', id), {
        ownerId: user.uid,
        ownerName: profile?.displayName || 'Medborgare',
        caseType,
        title: title.trim().slice(0, 100),
        description: description.trim().slice(0, 1000),
        startDate,
        endDate,
        childName: childName.trim().slice(0, 80),
        attachmentName: attachmentName.trim().slice(0, 120),
        status: 'submitted',
        decisionNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setDescription('');
      setChildName('');
      setAttachmentName('');
      showToast('Ärende skickat till MKK Försäkringskassan.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `insuranceCases/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (item: InsuranceCase, status: InsuranceCase['status']) => {
    try {
      await updateDoc(doc(db, 'insuranceCases', item.id), {
        status,
        decisionNote: `Beslut: ${status} (${profile?.displayName || 'handläggare'})`,
        updatedAt: serverTimestamp(),
      });
      showToast('Ärendestatus uppdaterad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `insuranceCases/${item.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <FileCheck2 className="w-6 h-6 text-blue-600 dark:text-sky-400" />
          MKK Försäkringskassan
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.simulationNote}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
        >
          <h2 className="font-display text-base font-semibold">Ny anmälan / ansökan</h2>
          <select
            value={caseType}
            onChange={(e) => setCaseType(e.target.value as InsuranceCase['caseType'])}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="sick_leave">Sjukanmälan</option>
            <option value="vab">VAB-anmälan</option>
            <option value="application">Allmän ansökan</option>
          </select>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rubrik"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          {caseType === 'vab' && (
            <input
              value={childName}
              onChange={(e) => setChildName(e.target.value)}
              placeholder="Barnets namn"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <input
            value={attachmentName}
            onChange={(e) => setAttachmentName(e.target.value)}
            placeholder="Dokument / bilaga (filnamn, valfritt)"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Beskrivning..."
            rows={3}
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Skicka in ärende
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-semibold">Ärendehistorik</h2>
          {cases.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga ärenden ännu.
            </div>
          ) : (
            cases.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">
                      {item.caseType === 'sick_leave' ? 'Sjukanmälan' : item.caseType === 'vab' ? 'VAB' : 'Ansökan'} · {item.startDate} – {item.endDate}
                    </div>
                    <h3 className="font-semibold text-sm">{item.title}</h3>
                  </div>
                  <span className="text-xs font-medium text-blue-600 dark:text-sky-400 capitalize">{item.status}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{item.description}</p>
                {item.attachmentName && <p className="text-xs text-slate-500">Bilaga: {item.attachmentName}</p>}
                {item.decisionNote && <p className="text-xs text-sky-500">{item.decisionNote}</p>}
                {canManage && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    {(['reviewing', 'approved', 'rejected'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleDecision(item, st)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                      >
                        {st === 'reviewing' ? 'Granskas' : st === 'approved' ? 'Beviljad' : 'Avslagen'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
