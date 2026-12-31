import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, SmartphoneNfc, Wifi } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMkk } from '../context/MkkContext';
import { formatMkp } from '../i18n';
import { executeAtomicTransfer } from '../services/mkpService';

interface NfcChallenge {
  cardTokenId: string;
  amount: number;
  terminalCode: string;
  nonce: string;
  expiresAt: number;
  signature: string;
  idempotencyKey: string;
}

export const NfcScreen: React.FC = () => {
  const { user, accounts, cards, showToast } = useMkk();
  const [webNfcSupported, setWebNfcSupported] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [terminalCode, setTerminalCode] = useState('MKK-TERM-01');
  const [amount, setAmount] = useState('120');
  const [scanLog, setScanLog] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<NfcChallenge | null>(null);
  const [receipt, setReceipt] = useState<{ reference: string; receiptHash: string; amount: number } | null>(null);

  useEffect(() => {
    setWebNfcSupported(typeof window !== 'undefined' && 'NDEFReader' in window);
  }, []);

  const activeCards = cards.filter((c) => c.status === 'active' && c.contactlessEnabled);
  const chosenCard = activeCards.find((c) => c.id === selectedCardId) ?? activeCards[0];
  const sourceAccount = accounts.find((a) => a.id === chosenCard?.accountId) ?? accounts.find((a) => a.accountType === 'personal');

  const handleRealWebNfcRead = async () => {
    if (!('NDEFReader' in window)) {
      setScanLog('Den här enheten/webbläsaren exponerar inte Android Web NFC (NDEFReader). Använd tokenverifierad betalning nedan.');
      return;
    }
    try {
      setScanLog('Håll MKK NFC-kortet mot telefonens baksida...');
      const NdefCtor = (window as unknown as { NDEFReader: new () => { scan: () => Promise<void>; onreading: ((e: { serialNumber?: string }) => void) | null } }).NDEFReader;
      const ndef = new NdefCtor();
      await ndef.scan();
      ndef.onreading = (event) => {
        setScanLog(`NFC-tagg identifierad (serienr: ${event.serialNumber || 'krypterad'}). Redo för serververifiering.`);
      };
    } catch (err) {
      setScanLog(err instanceof Error ? err.message : 'Kunde inte starta NFC-läsaren.');
    }
  };

  const handleRequestChallenge = async () => {
    if (!chosenCard) {
      showToast('Du behöver ett aktivt NFC-kort först.', 'error');
      return;
    }
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      showToast('Ange ett giltigt belopp.', 'error');
      return;
    }
    if (val > chosenCard.dailyLimit) {
      showToast(`Beloppet överskrider kortets dagsgräns (${formatMkp(chosenCard.dailyLimit)}).`, 'error');
      return;
    }

    setBusy(true);
    setReceipt(null);
    try {
      const res = await fetch('/api/mkk/nfc/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardTokenId: chosenCard.nfcTokenId,
          amount: val,
          terminalCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kunde inte skapa NFC-session.');
      setChallenge(data as NfcChallenge);
      showToast('Signerad NFC-token skapad på servern.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'NFC-fel.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmVerifiedPayment = async () => {
    if (!user || !challenge || !sourceAccount) return;
    setBusy(true);
    try {
      const verifyRes = await fetch('/api/mkk/nfc/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(challenge),
      });
      const verifyData = (await verifyRes.json()) as {
        verified?: boolean;
        idempotencyKey?: string;
        receiptHash?: string;
        error?: string;
      };
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(verifyData.error || 'Servern nekade NFC-betalningen.');
      }

      const tx = await executeAtomicTransfer({
        actorUid: user.uid,
        fromAccountId: sourceAccount.id,
        amount: challenge.amount,
        channel: 'nfc',
        fromLabel: `${sourceAccount.accountName} (${chosenCard?.last4 || 'NFC'})`,
        toLabel: `Terminal ${challenge.terminalCode}`,
        note: `Kontaktlös NFC-betalning · ${challenge.cardTokenId.slice(0, 12)}`,
        idempotencyKey: verifyData.idempotencyKey,
        receiptHash: verifyData.receiptHash,
      });

      setReceipt({ reference: tx.reference, receiptHash: tx.receiptHash, amount: challenge.amount });
      setChallenge(null);
      showToast('Kontaktlös NFC-betalning godkänd!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'NFC-betalning misslyckades.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">NFC-betalningar &amp; Terminal</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Korttokeniserad arkitektur med server-side HMAC-signering och skydd mot dubbelbetalning.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-600/15 text-blue-600 dark:text-sky-400 flex items-center justify-center">
                <SmartphoneNfc className="w-6 h-6" />
              </div>
              <div>
                <div className="font-semibold text-sm">Android NFC-stöd</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {webNfcSupported ? 'Web NFC tillgängligt på enheten' : 'Web NFC saknas i denna webbläsare (serververifierad token aktiv)'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRealWebNfcRead()}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Läs kort
            </button>
          </div>

          {scanLog && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300">
              {scanLog}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="text-xs text-slate-500 dark:text-slate-400">Välj aktivt kontaktlöst kort</label>
              <select
                value={chosenCard?.id || ''}
                onChange={(e) => setSelectedCardId(e.target.value)}
                className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
              >
                {activeCards.length === 0 && <option value="">Inga aktiva NFC-kort</option>}
                {activeCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cardLabel} ({c.maskedNumber}) · Gräns {formatMkp(c.dailyLimit)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Terminalkod</label>
                <input
                  value={terminalCode}
                  onChange={(e) => setTerminalCode(e.target.value)}
                  className="w-full mt-1 min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Belopp (MKP)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full mt-1 min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
                />
              </div>
            </div>

            {!challenge ? (
              <button
                type="button"
                disabled={busy || !chosenCard}
                onClick={() => void handleRequestChallenge()}
                className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                Skapa signerad NFC-session
              </button>
            ) : (
              <div className="rounded-xl bg-blue-950/30 border border-blue-500/40 p-4 space-y-3">
                <div className="text-xs text-sky-300 font-semibold">Signerad HMAC-SHA256 challenge redo</div>
                <div className="text-xs text-slate-300 font-mono break-all">
                  Nonce: {challenge.nonce}
                </div>
                <div className="flex justify-between text-sm font-semibold">
                  <span>{challenge.terminalCode}</span>
                  <span className="tabular-nums">{formatMkp(challenge.amount)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setChallenge(null)}
                    className="min-h-[42px] rounded-xl border border-slate-700 text-xs font-semibold"
                  >
                    Avbryt
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmVerifiedPayment()}
                    className="min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Wifi className="w-4 h-4 rotate-90" />
                    Verifiera &amp; betala
                  </button>
                </div>
              </div>
            )}

            {receipt && (
              <div className="rounded-xl bg-blue-50 dark:bg-sky-950/40 border border-blue-200 dark:border-sky-800 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <div className="font-semibold text-sm">Betalning bekräftad ({formatMkp(receipt.amount)})</div>
                  <div>Referens: <span className="font-mono">{receipt.reference}</span></div>
                  <div className="break-all">Hash: <span className="font-mono">{receipt.receiptHash}</span></div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* QR fallback panel */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center space-y-4 h-fit">
          <h2 className="font-display text-base font-semibold">Kontaktlös QR-alternativ</h2>
          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <QRCodeSVG
              value={JSON.stringify({
                type: 'MKK_NFC_TERMINAL',
                terminal: terminalCode,
                amount: Number(amount) || 0,
                currency: 'MKP',
              })}
              size={168}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
            Saknar enheten NFC kan betalning genomföras via QR-kod och samma serververifierade idempotensskydd.
          </p>
        </div>
      </div>
    </div>
  );
};
