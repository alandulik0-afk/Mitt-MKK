import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { MkkLogo } from './MkkLogo';

interface MkkCodeSetupModalProps {
  onClose?: () => void;
  title?: string;
  subtitle?: string;
}

export const MkkCodeSetupModal: React.FC<MkkCodeSetupModalProps> = ({
  onClose,
  title = 'Skapa din MKK-kod',
  subtitle = 'Välj en personlig kod (4–8 siffror). Koden sparas säkert och används nästa gång du loggar in i Mitt MKK.',
}) => {
  const { saveMkkCode } = useMkk();
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = code.replace(/\D/g, '');
    const cleanConfirm = confirm.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 8) {
      setError('Din MKK-kod måste bestå av 4–8 siffror (rekommenderat 6 siffror).');
      return;
    }
    if (clean !== cleanConfirm) {
      setError('Koderna matchar inte. Försök igen.');
      return;
    }

    setSaving(true);
    const res = await saveMkkCode(clean);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Kunde inte spara MKK-koden.');
      return;
    }
    if (onClose) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#050914]/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#0b1326] border border-slate-800 text-slate-50 p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <MkkLogo size={36} showText />
          <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-sky-400">
            <KeyRound className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">{title}</h1>
          <p className="text-sm text-slate-400 leading-relaxed">{subtitle}</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Ny MKK-kod (4–8 siffror)</label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="••••••"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#070d1e] border border-slate-700 text-white text-center text-xl tracking-[0.4em] font-mono focus:outline-none focus:border-sky-500"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Bekräfta MKK-kod</label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))}
              placeholder="••••••"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#070d1e] border border-slate-700 text-white text-center text-xl tracking-[0.4em] font-mono focus:outline-none focus:border-sky-500"
              required
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-950/60 border border-red-800/70 p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="flex items-start gap-2.5 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>Koden hashas säkert på servern med scrypt och sparas aldrig i klartext.</span>
          </div>

          <div className="flex gap-2.5 pt-1">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm font-medium hover:bg-slate-800/60"
              >
                Avbryt
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {saving ? 'Sparar...' : 'Spara MKK-kod'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
