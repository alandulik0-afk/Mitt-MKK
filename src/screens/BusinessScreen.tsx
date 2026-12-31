import React, { useEffect, useState } from 'react';
import { Building2, Plus, QrCode, Terminal as TerminalIcon, Trash2, Users } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { createMkpAccount, executeAtomicTransfer, makeId, randomDigits } from '../services/mkpService';
import type { Business, BusinessStaff, Terminal } from '../types';

export const BusinessScreen: React.FC = () => {
  const { user, profile, accounts, transactions, showToast } = useMkk();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [staff, setStaff] = useState<BusinessStaff[]>([]);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [tab, setTab] = useState<'overview' | 'terminal' | 'staff'>('overview');
  const [busy, setBusy] = useState(false);

  // Create business form
  const [bName, setBName] = useState('');
  const [bCat, setBCat] = useState('Tjänster');
  const [bDesc, setBDesc] = useState('');

  // Terminal charge form
  const [chargeAmount, setChargeAmount] = useState('250');
  const [chargeMethod, setChargeMethod] = useState<'nfc' | 'qr' | 'card' | 'cash'>('nfc');
  const [chargeNote, setChargeNote] = useState('');
  const [newTermName, setNewTermName] = useState('');

  // Staff form
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffRole, setStaffRole] = useState<'manager' | 'cashier'>('cashier');

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(
      query(collection(db, 'businesses'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }));
        setBusinesses(list);
        if (list.length > 0) {
          setSelectedId((prev) => prev || list[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'businesses'),
    );
    return unsub;
  }, [user]);

  const activeBiz = businesses.find((b) => b.id === selectedId) ?? businesses[0];
  const activeBizId = activeBiz?.id || '';
  const bizAccount = accounts.find((a) => a.id === activeBiz?.accountId);

  useEffect(() => {
    if (!activeBizId || !user) {
      setStaff([]);
      setTerminals([]);
      return;
    }
    const u1 = onSnapshot(
      collection(db, 'businesses', activeBizId, 'staff'),
      (snap) => setStaff(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessStaff, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, `businesses/${activeBizId}/staff`),
    );
    const u2 = onSnapshot(
      query(collection(db, 'terminals'), where('ownerId', '==', user.uid)),
      (snap) =>
        setTerminals(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Terminal, 'id'>) }))
            .filter((t) => t.businessId === activeBizId),
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'terminals'),
    );
    return () => {
      u1();
      u2();
    };
  }, [activeBizId, user]);

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (bName.trim().length < 2 || bCat.trim().length < 2) {
      showToast('Företagsnamn och bransch måste vara minst 2 tecken.', 'error');
      return;
    }
    setBusy(true);
    try {
      const bizId = makeId('biz');
      const accId = await createMkpAccount({
        ownerId: user.uid,
        businessId: bizId,
        accountName: `${bName.trim()} Företag`,
        accountType: 'business',
        initialBalance: 0,
      });
      await setDoc(doc(db, 'businesses', bizId), {
        ownerId: user.uid,
        name: bName.trim().slice(0, 80),
        orgNumber: `559${randomDigits(3)}-${randomDigits(4)}`,
        category: bCat.trim(),
        description: bDesc.trim().slice(0, 400),
        accountId: accId,
        taxStatus: 'registered',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'businesses', bizId, 'staff', user.uid), {
        businessId: bizId,
        memberName: profile?.displayName || 'Ägare',
        username: profile?.username || 'owner',
        role: 'owner',
        canRefund: true,
        canManageTerminal: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setBName('');
      setBDesc('');
      setSelectedId(bizId);
      showToast('Företag och företagskonto registrerat.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'businesses');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTerminal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeBiz) return;
    if (newTermName.trim().length < 2) {
      showToast('Terminalnamnet måste vara minst 2 tecken.', 'error');
      return;
    }
    const id = makeId('trm');
    try {
      await setDoc(doc(db, 'terminals', id), {
        businessId: activeBiz.id,
        ownerId: user.uid,
        name: newTermName.trim().slice(0, 64),
        terminalCode: `MKK-${randomDigits(4)}`,
        mode: 'nfc',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewTermName('');
      showToast('Betalterminal skapad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `terminals/${id}`);
    }
  };

  const handleRecordSale = async () => {
    if (!user || !activeBiz || !activeBiz.accountId) return;
    const val = Number(chargeAmount);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('Ange ett giltigt belopp.', 'error');
      return;
    }
    setBusy(true);
    try {
      await executeAtomicTransfer({
        actorUid: user.uid,
        toAccountId: activeBiz.accountId,
        amount: val,
        channel: chargeMethod === 'card' ? 'bank' : chargeMethod,
        fromLabel: `Kund (${chargeMethod.toUpperCase()})`,
        toLabel: activeBiz.name,
        note: chargeNote || `Terminalförsäljning (${chargeMethod.toUpperCase()})`,
      });
      setChargeNote('');
      showToast(`Försäljning på ${formatMkp(val)} bokförd!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte bokföra försäljning.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz || !staffName.trim()) return;
    const id = makeId('stf');
    try {
      await setDoc(doc(db, 'businesses', activeBiz.id, 'staff', id), {
        businessId: activeBiz.id,
        memberName: staffName.trim().slice(0, 80),
        username: staffUsername.trim().replace(/^@/, ''),
        role: staffRole,
        canRefund: staffRole === 'manager',
        canManageTerminal: staffRole === 'manager',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStaffName('');
      setStaffUsername('');
      showToast('Personal tillagd.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${activeBiz.id}/staff/${id}`);
    }
  };

  const bizTxs = activeBiz
    ? transactions.filter((t) => t.toAccountId === activeBiz.accountId || t.fromAccountId === activeBiz.accountId)
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">MKK Företag &amp; MKP Företag</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Registrera företag, hantera företagskonton, betalterminaler (NFC/QR/kort/kontanter), personal och försäljning.
        </p>
      </div>

      {/* Register new business */}
      {businesses.length === 0 ? (
        <form
          onSubmit={(e) => void handleRegisterBusiness(e)}
          className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 max-w-xl space-y-4"
        >
          <h2 className="font-display text-lg font-semibold inline-flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-600 dark:text-sky-400" />
            Registrera ditt första MKK-företag
          </h2>
          <input
            value={bName}
            onChange={(e) => setBName(e.target.value)}
            placeholder="Företagsnamn"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <input
            value={bCat}
            onChange={(e) => setBCat(e.target.value)}
            placeholder="Bransch / kategori"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <textarea
            value={bDesc}
            onChange={(e) => setBDesc(e.target.value)}
            placeholder="Kort företagsbeskrivning"
            rows={3}
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !bName.trim()}
            className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Registrera företag
          </button>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {businesses.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedId(b.id)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border transition-colors ${
                  activeBiz?.id === b.id
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-white dark:bg-[#0b1326] border-slate-200 dark:border-slate-800'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0b1326] w-fit">
            {(
              [
                { k: 'overview', label: 'Översikt' },
                { k: 'terminal', label: 'Betalterminal' },
                { k: 'staff', label: 'Personal' },
              ] as const
            ).map((item) => (
              <button
                key={item.k}
                type="button"
                onClick={() => setTab(item.k)}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold ${
                  tab === item.k
                    ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {activeBiz && tab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500 font-mono">Org.nr {activeBiz.orgNumber}</div>
                      <h2 className="font-display text-xl font-bold mt-0.5">{activeBiz.name}</h2>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{activeBiz.category}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Företagssaldo</div>
                      <div className="font-display font-bold text-2xl tabular-nums">
                        {formatMkp(bizAccount?.balance ?? 0)}
                      </div>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{activeBiz.description || 'Ingen beskrivning angiven.'}</p>
                </div>

                <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold">Försäljningshistorik</h3>
                  {bizTxs.length === 0 ? (
                    <p className="text-xs text-slate-500">Inga företagsbetalningar registrerade ännu.</p>
                  ) : (
                    bizTxs.slice(0, 12).map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800 last:border-0 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium truncate">{tx.fromLabel}</div>
                          <div className="text-xs text-slate-500">{tx.channel.toUpperCase()} · {tx.reference}</div>
                        </div>
                        <span className="font-semibold tabular-nums text-blue-600 dark:text-sky-400">
                          +{formatMkp(tx.amount)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => void handleRegisterBusiness(e)}
                className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
              >
                <h3 className="font-display text-sm font-semibold">Registrera ytterligare företag</h3>
                <input
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Nytt företagsnamn"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  value={bCat}
                  onChange={(e) => setBCat(e.target.value)}
                  placeholder="Kategori"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !bName.trim()}
                  className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Skapa företag
                </button>
              </form>
            </div>
          )}

          {activeBiz && tab === 'terminal' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
                  <TerminalIcon className="w-4 h-4 text-sky-400" />
                  Ta betalt i terminal
                </h2>
                <div className="grid grid-cols-4 gap-2">
                  {(['nfc', 'qr', 'card', 'cash'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setChargeMethod(m)}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold uppercase ${
                        chargeMethod === m
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="1"
                  value={chargeAmount}
                  onChange={(e) => setChargeAmount(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-xl font-bold tabular-nums"
                />
                <input
                  value={chargeNote}
                  onChange={(e) => setChargeNote(e.target.value)}
                  placeholder="Order / beskrivning"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRecordSale()}
                  className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
                >
                  Bokför betalning ({formatMkp(Number(chargeAmount) || 0)})
                </button>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-500">Registrerade terminaler ({terminals.length})</div>
                  {terminals.map((trm) => (
                    <div key={trm.id} className="flex items-center justify-between text-sm py-1.5">
                      <span>{trm.name}</span>
                      <span className="font-mono text-xs text-slate-500">{trm.terminalCode} · {trm.mode.toUpperCase()}</span>
                    </div>
                  ))}
                  <form onSubmit={(e) => void handleAddTerminal(e)} className="flex gap-2 pt-2">
                    <input
                      value={newTermName}
                      onChange={(e) => setNewTermName(e.target.value)}
                      placeholder="Ny terminal (t.ex. Kassa 1)"
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold"
                    >
                      Lägg till
                    </button>
                  </form>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center gap-3 h-fit">
                <QrCode className="w-5 h-5 text-sky-400" />
                <div className="text-sm font-semibold">Kundens QR-betalning</div>
                <div className="p-4 bg-white rounded-2xl border border-slate-200">
                  <QRCodeSVG
                    value={JSON.stringify({
                      business: activeBiz.orgNumber,
                      accountId: activeBiz.accountId,
                      amount: Number(chargeAmount) || 0,
                      currency: 'MKP',
                    })}
                    size={168}
                  />
                </div>
                <div className="text-xs text-slate-500">{activeBiz.name} · {formatMkp(Number(chargeAmount) || 0)}</div>
              </div>
            </div>
          )}

          {activeBiz && tab === 'staff' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  Personal &amp; roller
                </h2>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {staff.map((stf) => (
                    <div key={stf.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium">{stf.memberName}</div>
                        <div className="text-xs text-slate-500">
                          @{stf.username || 'personal'} · {stf.role} {stf.canRefund ? '· Återbetalning' : ''}
                        </div>
                      </div>
                      {stf.role !== 'owner' && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteDoc(doc(db, 'businesses', activeBiz.id, 'staff', stf.id))
                              .then(() => showToast('Personal borttagen.', 'info'))
                              .catch(() => showToast('Kunde inte ta bort personal.', 'error'))
                          }
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => void handleAddStaff(e)}
                className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
              >
                <h3 className="font-display text-sm font-semibold">Lägg till personal</h3>
                <input
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Namn"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value)}
                  placeholder="@anvandarnamn"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as 'manager' | 'cashier')}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                >
                  <option value="cashier">Kassapersonal</option>
                  <option value="manager">Ansvarig / Manager</option>
                </select>
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  Lägg till anställd
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
};
