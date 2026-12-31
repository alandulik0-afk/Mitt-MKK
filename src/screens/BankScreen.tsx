import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Lock,
  Plus,
  Receipt,
  Unlock,
  Wallet,
  Wifi,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import {
  createMkpAccount,
  executeAtomicTransfer,
  issueMkpCard,
  updateCardSettings,
} from '../services/mkpService';
import { CASH_DENOMINATIONS, type MkpTransaction } from '../types';

type TabKey = 'accounts' | 'cards' | 'atm' | 'ledger';

export const BankScreen: React.FC<{ initialTab?: TabKey }> = ({ initialTab = 'accounts' }) => {
  const { user, profile, accounts, cards, transactions, showToast, setRoute } = useMkk();
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [busy, setBusy] = useState(false);

  // Account creation form
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<'personal' | 'savings' | 'business'>('savings');

  // Transfer form
  const [fromAccId, setFromAccId] = useState('');
  const [toAccId, setToAccId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  // Card issuance
  const [cardLabel, setCardLabel] = useState('Marsvinspay NFC');
  const [cardType, setCardType] = useState<'digital' | 'physical_nfc' | 'business'>('physical_nfc');
  const [chipDesign, setChipDesign] = useState<'midnight' | 'sapphire' | 'obsidian'>('midnight');
  const [dailyLimit, setDailyLimit] = useState('5000');

  // ATM / Cash denominations
  const [atmMode, setAtmMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [selectedReceipt, setSelectedReceipt] = useState<MkpTransaction | null>(null);

  const activeAccounts = accounts.filter((a) => a.status !== 'closed');
  const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? activeAccounts[0];
  const cashAccount = accounts.find((a) => a.accountType === 'cash');

  const denomTotal = useMemo(() => {
    return CASH_DENOMINATIONS.reduce((sum, d) => sum + d.value * (denomCounts[d.key] || 0), 0);
  }, [denomCounts]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newAccName.trim()) return;
    setBusy(true);
    try {
      await createMkpAccount({
        ownerId: user.uid,
        accountName: newAccName,
        accountType: newAccType,
        initialBalance: 0,
      });
      setNewAccName('');
      showToast('Nytt MKP-konto skapades.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte skapa konto.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const val = Number(amount);
    const sourceId = fromAccId || personalAccount?.id || '';
    if (!sourceId || !Number.isFinite(val) || val <= 0) {
      showToast('Välj konto och giltigt belopp.', 'error');
      return;
    }
    const source = accounts.find((a) => a.id === sourceId);
    const target = accounts.find((a) => a.id === toAccId);
    if (!target || target.id === sourceId) {
      showToast('Välj ett annat mottagarkonto.', 'error');
      return;
    }
    setBusy(true);
    try {
      await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: sourceId,
        toAccountId: target.id,
        amount: val,
        channel: 'bank',
        fromLabel: source?.accountName || 'MKP-konto',
        toLabel: target.accountName,
        note: note || 'Intern överföring',
      });
      setAmount('');
      setNote('');
      showToast('Överföring genomförd.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Överföringen misslyckades.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDepositOrWithdraw = async (mode: 'deposit' | 'withdraw') => {
    if (!user || !personalAccount) return;
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('Ange ett giltigt belopp i MKP.', 'error');
      return;
    }
    setBusy(true);
    try {
      await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: mode === 'withdraw' ? personalAccount.id : undefined,
        toAccountId: mode === 'deposit' ? personalAccount.id : undefined,
        amount: val,
        channel: mode === 'deposit' ? 'deposit' : 'withdraw',
        fromLabel: mode === 'deposit' ? 'MKP Insättning' : personalAccount.accountName,
        toLabel: mode === 'deposit' ? personalAccount.accountName : 'MKP Uttag',
        note: mode === 'deposit' ? 'Insättning via MKK Banken' : 'Uttag via MKK Banken',
      });
      setAmount('');
      showToast(mode === 'deposit' ? 'Insättning bokförd.' : 'Uttag bokfört.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte utföra transaktionen.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !personalAccount) return;
    setBusy(true);
    try {
      await issueMkpCard({
        ownerId: user.uid,
        accountId: personalAccount.id,
        cardLabel: cardLabel || 'Marsvinspay Kort',
        cardType,
        chipDesign,
        dailyLimit: Number(dailyLimit) || 5000,
      });
      showToast('Nytt MKP-bankkort utfärdat.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Kunde inte skapa kort.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAtmSubmit = async () => {
    if (!user || !personalAccount || !cashAccount) {
      showToast('Kontantkassa eller privatkonto saknas.', 'error');
      return;
    }
    if (denomTotal <= 0) {
      showToast('Välj minst en sedelvalör.', 'error');
      return;
    }
    setBusy(true);
    try {
      const cashDelta: Record<string, number> = {};
      for (const d of CASH_DENOMINATIONS) {
        const cnt = denomCounts[d.key] || 0;
        if (cnt > 0) cashDelta[d.key] = atmMode === 'withdraw' ? cnt : -cnt;
      }

      if (atmMode === 'deposit') {
        await executeAtomicTransfer({
          actorUid: user.uid,
          fromAccountId: cashAccount.id,
          toAccountId: personalAccount.id,
          amount: denomTotal,
          channel: 'atm',
          fromLabel: 'MKP Kontanter',
          toLabel: personalAccount.accountName,
          note: 'Bankomatinsättning',
          cashDelta,
        });
      } else {
        await executeAtomicTransfer({
          actorUid: user.uid,
          fromAccountId: personalAccount.id,
          toAccountId: cashAccount.id,
          amount: denomTotal,
          channel: 'atm',
          fromLabel: personalAccount.accountName,
          toLabel: 'MKP Kontanter',
          note: 'Bankomatuttag',
          cashDelta,
        });
      }
      setDenomCounts({});
      showToast(atmMode === 'deposit' ? 'Kontanter insatta via bankomat.' : 'Kontanter uttagna via bankomat.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bankomattransaktionen misslyckades.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Banken &amp; Marsvinspay</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Centralt MKP-kontosystem med digitala och NFC-utrustade bankkort, bankomater och kvitton.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRoute('nfc')}
          className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
        >
          <Wifi className="w-4 h-4 rotate-90" />
          Öppna NFC-betalning
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0b1326] overflow-x-auto">
        {(
          [
            { k: 'accounts', label: 'Konton' },
            { k: 'cards', label: 'Bankkort' },
            { k: 'atm', label: 'Kontanter & Bankomat' },
            { k: 'ledger', label: 'Kontoutdrag' },
          ] as const
        ).map((item) => (
          <button
            key={item.k}
            type="button"
            onClick={() => setTab(item.k)}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === item.k
                ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            {activeAccounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {acc.accountType === 'personal'
                      ? 'Privatkonto'
                      : acc.accountType === 'savings'
                        ? 'Sparkonto'
                        : acc.accountType === 'business'
                          ? 'Företagskonto'
                          : 'Kontanter'}{' '}
                    · {acc.accountNumber}
                  </div>
                  <div className="font-semibold text-base truncate mt-0.5">{acc.accountName}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-bold text-xl tabular-nums">{formatMkp(acc.balance)}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {acc.status === 'active' ? 'Aktivt' : 'Spärrat'}
                  </div>
                </div>
              </div>
            ))}

            {/* Create new account */}
            <form
              onSubmit={(e) => void handleCreateAccount(e)}
              className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-sm font-semibold">Öppna nytt MKP-konto</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  placeholder="Kontonamn (t.ex. Buffert)"
                  className="sm:col-span-2 min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-500"
                />
                <select
                  value={newAccType}
                  onChange={(e) => setNewAccType(e.target.value as 'personal' | 'savings' | 'business')}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                >
                  <option value="savings">Sparkonto</option>
                  <option value="personal">Privatkonto</option>
                  <option value="business">Företagskonto</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy || !newAccName.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Skapa konto
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-4">
            {/* Deposit / Withdraw / Internal Transfer */}
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h2 className="font-display text-base font-semibold">Insättning, uttag &amp; överföring</h2>
              <form onSubmit={(e) => void handleTransfer(e)} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-500 dark:text-slate-400">Från konto</label>
                  <select
                    value={fromAccId || personalAccount?.id || ''}
                    onChange={(e) => setFromAccId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                  >
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountName} ({formatMkp(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-500 dark:text-slate-400">Till konto (intern överföring)</label>
                  <select
                    value={toAccId}
                    onChange={(e) => setToAccId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                  >
                    <option value="">Välj mottagarkonto...</option>
                    {activeAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountName} ({a.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-500 dark:text-slate-400">Belopp (MKP)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="250"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums focus:outline-none focus:border-blue-500"
                  />
                </div>

                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Meddelande / referens"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-500"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDepositOrWithdraw('deposit')}
                    className="min-h-[42px] px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <ArrowDownLeft className="w-4 h-4" />
                    Sätt in
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDepositOrWithdraw('withdraw')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                    Ta ut
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy || !toAccId}
                  className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  Genomför överföring
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {tab === 'cards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
            {cards.map((card) => {
              const bgClass =
                card.chipDesign === 'sapphire'
                  ? 'from-[#0f2964] via-[#0b1736] to-[#050914]'
                  : card.chipDesign === 'obsidian'
                    ? 'from-[#182032] via-[#0b0f1b] to-[#04060c]'
                    : 'from-[#0b1d45] via-[#091228] to-[#050914]';
              return (
                <div
                  key={card.id}
                  className={`rounded-2xl bg-gradient-to-br ${bgClass} border border-slate-700/70 text-white p-5 space-y-5`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[11px] text-sky-300">
                        {card.cardType === 'physical_nfc'
                          ? 'Fysiskt NFC-kort'
                          : card.cardType === 'business'
                            ? 'Företagskort'
                            : 'Digitalt kort'}
                      </div>
                      <div className="font-display font-semibold text-base">{card.cardLabel}</div>
                    </div>
                    <Wifi className={`w-5 h-5 rotate-90 ${card.contactlessEnabled ? 'text-sky-400' : 'text-slate-600'}`} />
                  </div>

                  {/* Chip illustration */}
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-7 rounded-md bg-gradient-to-br from-slate-200 to-slate-400/80 border border-slate-300/60" />
                    <span className="text-xs font-medium text-slate-300">
                      {card.status === 'active' ? 'Aktivt' : card.status === 'frozen' ? 'Fryst' : 'Spärrat'}
                    </span>
                  </div>

                  <div className="font-mono text-sm tracking-widest tabular-nums">{card.maskedNumber}</div>

                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>{profile?.displayName || 'MKK'}</span>
                    <span className="tabular-nums">Giltigt {card.expiry}</span>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void updateCardSettings(card.id, {
                          status: card.status === 'active' ? 'frozen' : 'active',
                        })
                          .then(() => showToast('Kortstatus uppdaterad.', 'success'))
                          .catch(() => showToast('Kunde inte uppdatera kortstatus.', 'error'))
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      {card.status === 'active' ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      {card.status === 'active' ? 'Spärra' : 'Aktivera'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateCardSettings(card.id, {
                          contactlessEnabled: !card.contactlessEnabled,
                        })
                          .then(() => showToast('Kontaktlös inställning sparad.', 'success'))
                          .catch(() => showToast('Kunde inte uppdatera NFC-inställning.', 'error'))
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium"
                    >
                      NFC: {card.contactlessEnabled ? 'På' : 'Av'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={(e) => void handleIssueCard(e)}
            className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
          >
            <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              Beställ nytt MKP-kort
            </h2>
            <input
              value={cardLabel}
              onChange={(e) => setCardLabel(e.target.value)}
              placeholder="Kortnamn"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <select
              value={cardType}
              onChange={(e) => setCardType(e.target.value as 'digital' | 'physical_nfc' | 'business')}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="physical_nfc">Fysiskt bankkort med NFC-chip</option>
              <option value="digital">Digitalt kort i appen</option>
              <option value="business">Företagskort</option>
            </select>
            <select
              value={chipDesign}
              onChange={(e) => setChipDesign(e.target.value as 'midnight' | 'sapphire' | 'obsidian')}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="midnight">Midnight Blue</option>
              <option value="sapphire">Sapphire</option>
              <option value="obsidian">Obsidian</option>
            </select>
            <input
              type="number"
              min="100"
              max="500000"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              placeholder="Daglig beloppsgräns (MKP)"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
            >
              Utfärda kort
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Endast tokeniserat NFC-ID lagras – aldrig okrypterade kortnummer eller CVV-koder.
            </p>
          </form>
        </div>
      )}

      {tab === 'atm' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
                <Banknote className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                MKP Kontanter &amp; Bankomat
              </h2>
              <span className="text-sm font-semibold tabular-nums">
                Kassa: {formatMkp(cashAccount?.balance ?? 0)}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAtmMode('deposit')}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                  atmMode === 'deposit'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
                }`}
              >
                Sätt in kontanter
              </button>
              <button
                type="button"
                onClick={() => setAtmMode('withdraw')}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold ${
                  atmMode === 'withdraw'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
                }`}
              >
                Ta ut sedlar
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {CASH_DENOMINATIONS.map((d) => {
                const owned = Number((cashAccount as unknown as Record<string, number> | undefined)?.[d.key] ?? 0);
                return (
                  <div
                    key={d.key}
                    className="rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                  >
                    <div className="text-xs font-semibold tabular-nums">{d.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">I kassa: {owned} st</div>
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      value={denomCounts[d.key] || ''}
                      onChange={(e) =>
                        setDenomCounts((prev) => ({
                          ...prev,
                          [d.key]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                        }))
                      }
                      placeholder="0"
                      className="w-full min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-sm font-semibold tabular-nums">Totalt: {formatMkp(denomTotal)}</div>
              <button
                type="button"
                disabled={busy || denomTotal <= 0}
                onClick={() => void handleAtmSubmit()}
                className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold"
              >
                Bekräfta i bankomat
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit">
            <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
              <Wallet className="w-4 h-4 text-sky-400" />
              Kontoöversikt bankomat
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Privatkonto</span>
                <span className="font-semibold tabular-nums">{formatMkp(personalAccount?.balance ?? 0)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-200/70 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Kontantsaldo</span>
                <span className="font-semibold tabular-nums">{formatMkp(cashAccount?.balance ?? 0)}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500 dark:text-slate-400">Kontonummer</span>
                <span className="font-mono text-xs">{personalAccount?.accountNumber || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-display font-semibold text-base">
            Transaktionshistorik &amp; digitala kvitton
          </div>
          {transactions.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Inga transaktioner ännu.</div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {transactions.map((tx) => {
                const outgoing = tx.fromOwnerId === user?.uid && tx.channel !== 'deposit';
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedReceipt(tx)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#111c38] text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {tx.fromLabel} → {tx.toLabel}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tx.channel.toUpperCase()} · {tx.reference} · {tx.status === 'refunded' ? 'Återbetald' : 'Genomförd'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-sm font-semibold tabular-nums ${outgoing ? '' : 'text-blue-600 dark:text-sky-400'}`}>
                        {outgoing ? '−' : '+'}
                        {formatMkp(tx.amount)}
                      </span>
                      <Receipt className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Digital receipt modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="text-center space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Digitalt MKP-kvitto</div>
              <div className="font-display font-bold text-3xl tabular-nums">{formatMkp(selectedReceipt.amount)}</div>
              <div className="text-xs font-mono text-sky-500">{selectedReceipt.reference}</div>
            </div>
            <div className="space-y-2 text-xs border-t border-b border-slate-200 dark:border-slate-800 py-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Från</span>
                <span className="font-medium">{selectedReceipt.fromLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Till</span>
                <span className="font-medium">{selectedReceipt.toLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Kanal</span>
                <span className="uppercase">{selectedReceipt.channel}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Kvittohash</span>
                <span className="font-mono truncate">{selectedReceipt.receiptHash}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedReceipt(null)}
              className="w-full min-h-[42px] rounded-xl bg-blue-600 text-white text-sm font-semibold"
            >
              Stäng kvitto
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
