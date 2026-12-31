import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Send, Siren } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { makeId, pushNotification, randomDigits } from '../services/mkpService';

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

export interface EmergencySummary {
  incidentType: string;
  location: string;
  peopleInvolved: string;
  injuries: string;
  ongoingDanger: string;
  callerName: string;
  callerPhone: string;
  neededServices: string;
  priority: string;
  advice: string;
}

const STARTER_OPTIONS = [
  'Trafikolycka',
  'Sjukdomsfall / skada',
  'Brand',
  'Pågående brott',
];

export const Emergency112Screen: React.FC<{ embedded?: boolean; overrideName?: string; overridePhone?: string }> = ({
  embedded = false,
  overrideName,
  overridePhone,
}) => {
  const { user, profile, privateData, showToast } = useMkk();
  const citizenName = overrideName || profile?.displayName || '';
  const citizenPhone = overridePhone || privateData?.phone || '';

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: '112 i Mitt MKK (simulering — vid verklig fara ring alltid riktiga 112). Vad har hänt, och var befinner du dig?',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [sentToCitizen, setSentToCitizen] = useState(false);
  const [caseNumber, setCaseNumber] = useState('');
  const [summary, setSummary] = useState<EmergencySummary>({
    incidentType: '',
    location: '',
    peopleInvolved: '',
    injuries: '',
    ongoingDanger: '',
    callerName: citizenName,
    callerPhone: citizenPhone,
    neededServices: '',
    priority: 'Prio 1',
    advice: '',
  });
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendToCitizenRecord = async (finalSummary: EmergencySummary) => {
    const num = caseNumber || `112-${randomDigits(5)}`;
    setCaseNumber(num);
    const fullText = [
      `Ärende: ${num} (Mitt MKK 112-simulering)`,
      `Händelse: ${finalSummary.incidentType || '—'}`,
      `Plats/adress: ${finalSummary.location || '—'}`,
      `Inblandade: ${finalSummary.peopleInvolved || '—'}`,
      `Skadeläge: ${finalSummary.injuries || '—'}`,
      `Pågående fara: ${finalSummary.ongoingDanger || '—'}`,
      `Uppringare: ${finalSummary.callerName || citizenName || '—'} (${finalSummary.callerPhone || citizenPhone || '—'})`,
      `Resursbehov: ${finalSummary.neededServices || '—'}`,
      `Prioritet: ${finalSummary.priority || 'Prio 1'}`,
      finalSummary.advice ? `Råd: ${finalSummary.advice}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (user) {
      try {
        await pushNotification(
          user.uid,
          'alert',
          `112-anmälan mottagen (${num})`,
          `${finalSummary.incidentType} · ${finalSummary.location} · ${finalSummary.neededServices}`,
        );
        const reportId = makeId('pol');
        await setDoc(doc(db, 'policeReports', reportId), {
          reporterId: user.uid,
          reporterName: (finalSummary.callerName || citizenName || 'Medborgare').slice(0, 80),
          caseNumber: num,
          category: '112_nodfall',
          title: (finalSummary.incidentType || '112 Nödanmälan').slice(0, 100),
          description: fullText.slice(0, 1200),
          location: (finalSummary.location || '').slice(0, 120),
          incidentDate: new Date().toISOString().slice(0, 10),
          status: 'received',
          officerNotes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Still mark receipt delivered locally in chat if Firestore write fails.
      }
    }

    setSentToCitizen(true);
    showToast(`112-sammanfattning (${num}) skickad till Medborgaren!`, 'success');
  };

  const handleSend = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || sending) return;
    setError('');
    setInput('');
    const nextMessages: ChatMsg[] = [...messages, { role: 'user', text: clean }];
    setMessages(nextMessages);
    setSending(true);

    try {
      const res = await fetch('/api/mkk/112/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages,
          citizenName,
          citizenPhone,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        complete?: boolean;
        summary?: EmergencySummary;
        error?: string;
      };
      if (!res.ok || !data.reply) {
        setError(data.error || 'Kunde inte nå 112 AI-operatören.');
        return;
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply! }]);
      if (data.summary) {
        setSummary(data.summary);
        if (data.complete && !sentToCitizen) {
          setComplete(true);
          await sendToCitizenRecord(data.summary);
        } else if (data.complete) {
          setComplete(true);
        }
      }
    } catch {
      setError('Kunde inte ansluta till Mitt MKK 112-servern.');
    } finally {
      setSending(false);
    }
  };

  const copySummary = () => {
    const text = [
      `Mitt MKK 112-anmälan ${caseNumber || ''}`.trim(),
      `Händelse: ${summary.incidentType}`,
      `Plats: ${summary.location}`,
      `Inblandade: ${summary.peopleInvolved}`,
      `Skadeläge: ${summary.injuries}`,
      `Pågående fara: ${summary.ongoingDanger}`,
      `Uppringare: ${summary.callerName} (${summary.callerPhone})`,
      `Resursbehov: ${summary.neededServices}`,
      `Prioritet: ${summary.priority}`,
      `Råd: ${summary.advice}`,
    ].join('\n');
    void navigator.clipboard?.writeText(text).then(() => showToast('112-sammanfattningen kopierades.', 'success'));
  };

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-5 max-w-4xl'}>
      {!embedded && (
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
            <Siren className="w-6 h-6 text-red-500" />
            112 Anmälan (AI-operatör)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Chatta med Mitt MKK:s AI-operatör som samlar in samma uppgifter som riktiga 112 och skickar en komplett sammanfattning till Medborgaren.
          </p>
        </div>
      )}

      <div className="rounded-2xl bg-red-950/60 border border-red-500/40 px-4 py-3 text-xs text-red-100 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
        <span>
          <strong>Viktigt:</strong> Detta är en <strong>simulering i Mitt MKK</strong>. Vid verklig nödsituation eller fara för liv, ring alltid riktiga <strong>112</strong> direkt.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chat panel */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 flex flex-col min-h-[420px] max-h-[68dvh] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-sm font-semibold">
              <Siren className="w-4 h-4 text-red-500" />
              112 AI-operatör
            </div>
            <span className="text-[11px] text-slate-500">Mitt MKK</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-md'
                      : 'bg-slate-100 dark:bg-[#070d1e] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-md'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-3.5 py-2 text-xs text-slate-400 bg-slate-100 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800">
                  112-operatören skriver...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length === 1 && (
            <div className="px-4 pb-2 flex flex-wrap gap-1.5">
              {STARTER_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => void handleSend(opt)}
                  className="min-h-[32px] px-3 rounded-lg bg-slate-100 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-700 text-xs font-medium hover:border-red-500/60"
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mx-4 mb-2 rounded-xl bg-red-950/60 border border-red-800/70 p-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Beskriv vad som hänt, adress, skadeläge..."
              className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-red-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white inline-flex items-center justify-center"
              aria-label="Skicka meddelande"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>

        {/* Live 112 Protocol / Citizen Summary */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 self-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">112-protokoll</h2>
            {sentToCitizen && (
              <span className="text-[11px] font-semibold text-emerald-500 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Skickad
              </span>
            )}
          </div>
          {caseNumber && (
            <div className="font-mono text-xs text-sky-500">Ärendenr: {caseNumber}</div>
          )}

          <dl className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
            {[
              ['Vad har hänt', summary.incidentType],
              ['Plats / adress', summary.location],
              ['Inblandade', summary.peopleInvolved],
              ['Skadeläge', summary.injuries],
              ['Pågående fara', summary.ongoingDanger],
              ['Uppringare', summary.callerName || citizenName],
              ['Telefonnummer', summary.callerPhone || citizenPhone],
              ['Resursbehov', summary.neededServices],
              ['Prioritet', summary.priority],
            ].map(([label, val]) => (
              <div key={label} className="py-2 flex items-start justify-between gap-3">
                <dt className="text-slate-500 shrink-0">{label}</dt>
                <dd className="text-right font-medium text-slate-900 dark:text-slate-100">{val || '—'}</dd>
              </div>
            ))}
          </dl>

          {summary.advice && (
            <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong className="text-slate-900 dark:text-white">Råd:</strong> {summary.advice}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {!sentToCitizen && (summary.incidentType || summary.location) && (
              <button
                type="button"
                onClick={() => void sendToCitizenRecord(summary)}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Skicka till Medborgaren
              </button>
            )}
            {(complete || sentToCitizen || summary.incidentType) && (
              <button
                type="button"
                onClick={copySummary}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                Kopiera
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
