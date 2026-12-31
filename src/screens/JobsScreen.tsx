import React, { useEffect, useState } from 'react';
import { Briefcase, CheckCircle2, Clock, Send, ShieldCheck, XCircle } from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import type { JobApplication } from '../types';

const JOB_DEPARTMENTS = [
  { department: 'Polisen', roles: ['Polisassistent', 'Trafikpolis', 'Utredare'] },
  { department: '112 / SOS', roles: ['Larmoperatör 112', 'Räddningsledare'] },
  { department: 'MKK Bank & Marsvinspay', roles: ['Bankrådgivare', 'Kundtjänst', 'Säkerhetsspecialist'] },
  { department: 'Skatteverket', roles: ['Skattehandläggare', 'Ekonom'] },
  { department: 'Försäkringskassan', roles: ['Handläggare', 'Familjeadministratör'] },
  { department: 'MKK News', roles: ['Reporter', 'Redaktör', 'Fotograf'] },
  { department: 'MKK Store', roles: ['Butiksmedarbetare', 'Lageransvarig'] },
  { department: 'MKK Företag & Kommun', roles: ['IT-tekniker', 'Projektledare', 'Kommunvärd'] },
];

const STATUS_META: Record<JobApplication['status'], { label: string; color: string }> = {
  submitted: { label: 'Inskickad', color: 'text-sky-500' },
  reviewing: { label: 'Under granskning', color: 'text-amber-500' },
  approved: { label: 'Godkänd', color: 'text-emerald-500' },
  rejected: { label: 'Avslagen', color: 'text-red-500' },
};

interface JobsScreenProps {
  embedded?: boolean;
  overrideUid?: string;
  overrideName?: string;
  overrideEmail?: string;
  overridePhone?: string;
  bearerToken?: string;
}

export const JobsScreen: React.FC<JobsScreenProps> = ({
  embedded = false,
  overrideUid,
  overrideName,
  overrideEmail,
  overridePhone,
  bearerToken,
}) => {
  const { user, profile, privateData, isAdmin, showToast } = useMkk();
  const ownerId = overrideUid || user?.uid || '';

  const [applicantName, setApplicantName] = useState(overrideName || profile?.displayName || '');
  const [email, setEmail] = useState(overrideEmail || user?.email || privateData?.email || '');
  const [phone, setPhone] = useState(overridePhone || privateData?.phone || '');
  const [department, setDepartment] = useState(JOB_DEPARTMENTS[0].department);
  const [position, setPosition] = useState(JOB_DEPARTMENTS[0].roles[0]);
  const [experience, setExperience] = useState('');
  const [motivation, setMotivation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [myApps, setMyApps] = useState<JobApplication[]>([]);
  const [allApps, setAllApps] = useState<JobApplication[]>([]);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!applicantName && (overrideName || profile?.displayName)) {
      setApplicantName(overrideName || profile?.displayName || '');
    }
    if (!email && (overrideEmail || user?.email || privateData?.email)) {
      setEmail(overrideEmail || user?.email || privateData?.email || '');
    }
    if (!phone && (overridePhone || privateData?.phone)) {
      setPhone(overridePhone || privateData?.phone || '');
    }
  }, [applicantName, email, phone, overrideName, overrideEmail, overridePhone, profile?.displayName, user?.email, privateData?.email, privateData?.phone]);

  const loadApplications = async () => {
    if (!ownerId && !bearerToken) return;
    const headers: Record<string, string> = {};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const mineUrl = bearerToken ? '/api/mkk/jobs/mine' : `/api/mkk/jobs/mine?ownerId=${encodeURIComponent(ownerId)}`;
    const mineRes = await fetch(mineUrl, { headers }).catch(() => null);
    if (mineRes?.ok) {
      const data = (await mineRes.json()) as { applications?: JobApplication[] };
      setMyApps(data.applications || []);
    }
    if (isAdmin && !embedded) {
      const allRes = await fetch('/api/mkk/jobs/all').catch(() => null);
      if (allRes?.ok) {
        const data = (await allRes.json()) as { applications?: JobApplication[] };
        setAllApps(data.applications || []);
      }
    }
  };

  useEffect(() => {
    void loadApplications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownerId, bearerToken, isAdmin]);

  const handleSelectDept = (deptName: string) => {
    setDepartment(deptName);
    const match = JOB_DEPARTMENTS.find((d) => d.department === deptName);
    if (match && match.roles.length > 0) {
      setPosition(match.roles[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (applicantName.trim().length < 2) {
      showToast('Ange ditt namn.', 'error');
      return;
    }
    if (motivation.trim().length < 10) {
      showToast('Skriv en kort motivering (minst 10 tecken).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
      const res = await fetch('/api/mkk/jobs/apply', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ownerId,
          applicantName: applicantName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          department,
          position: position.trim(),
          experience: experience.trim(),
          motivation: motivation.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; application?: JobApplication; error?: string };
      if (!res.ok || !data.application) {
        showToast(data.error || 'Kunde inte skicka jobbansökan.', 'error');
        return;
      }
      setMyApps((prev) => [data.application!, ...prev]);
      if (isAdmin && !embedded) setAllApps((prev) => [data.application!, ...prev]);
      setExperience('');
      setMotivation('');
      showToast(`Jobbansökan skickad (${data.application.caseNumber})!`, 'success');
    } catch {
      showToast('Kunde inte nå servern.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: JobApplication['status']) => {
    try {
      const res = await fetch('/api/mkk/jobs/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status, reviewerNote: reviewNotes[id] || '' }),
      });
      const data = (await res.json()) as { ok?: boolean; application?: JobApplication; error?: string };
      if (!res.ok || !data.application) {
        showToast(data.error || 'Kunde inte uppdatera ansökan.', 'error');
        return;
      }
      setAllApps((prev) => prev.map((a) => (a.id === id ? data.application! : a)));
      setMyApps((prev) => prev.map((a) => (a.id === id ? data.application! : a)));
      showToast(`Status ändrad till ${STATUS_META[status].label}.`, 'success');
    } catch {
      showToast('Kunde inte nå servern.', 'error');
    }
  };

  const currentRoles = JOB_DEPARTMENTS.find((d) => d.department === department)?.roles ?? [];

  return (
    <div className={embedded ? 'space-y-5' : 'space-y-6 max-w-4xl'}>
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Briefcase className="w-6 h-6 text-sky-400" />
          Jobbansökan i Mitt MKK
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Sök tjänst hos Polisen, 112, Banken, Skatteverket, Försäkringskassan, News, Store eller kommunens företag.
        </p>
      </div>

      {/* Quick department cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {JOB_DEPARTMENTS.map((d) => {
          const active = department === d.department;
          return (
            <button
              key={d.department}
              type="button"
              onClick={() => handleSelectDept(d.department)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-white dark:bg-[#0b1326] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-sky-500/40'
              }`}
            >
              <div className="text-xs font-semibold leading-tight">{d.department}</div>
              <div className={`text-[11px] mt-0.5 truncate ${active ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'}`}>
                {d.roles[0]}
              </div>
            </button>
          );
        })}
      </div>

      {/* Application form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
      >
        <h2 className="font-display text-base font-semibold">Skicka ansökan</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="text-xs text-slate-500">Fullständigt namn *</label>
            <input
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              required
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Telefonnummer (Swish)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="070-123 45 67"
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">E-post</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Avdelning *</label>
            <select
              value={department}
              onChange={(e) => handleSelectDept(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              {JOB_DEPARTMENTS.map((d) => (
                <option key={d.department} value={d.department}>
                  {d.department}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs text-slate-500">Tjänst / roll *</label>
            <div className="flex flex-wrap gap-2 mt-1 mb-2">
              {currentRoles.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPosition(r)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                    position === r
                      ? 'bg-sky-600 text-white border-sky-500'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              placeholder="Eller skriv egen roll..."
              required
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="text-xs text-slate-500">Tidigare erfarenhet (valfritt)</label>
          <textarea
            value={experience}
            onChange={(e) => setExperience(e.target.value)}
            rows={2}
            placeholder="Berätta kort vad du gjort tidigare..."
            className="w-full mt-1 p-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-slate-500">Varför vill du jobba här? *</label>
          <textarea
            value={motivation}
            onChange={(e) => setMotivation(e.target.value)}
            rows={3}
            required
            placeholder="Skriv en kort motivering (minst 10 tecken)..."
            className="w-full mt-1 p-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2"
        >
          <Send className="w-4 h-4" />
          {submitting ? 'Skickar...' : 'Skicka jobbansökan'}
        </button>
      </form>

      {/* User's submitted applications */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold">Mina jobbansökningar</h2>
        {myApps.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
            Du har inte skickat in någon jobbansökan ännu.
          </div>
        ) : (
          <div className="space-y-3">
            {myApps.map((app) => {
              const st = STATUS_META[app.status];
              return (
                <div
                  key={app.id}
                  className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm">
                        {app.position} · <span className="text-sky-500">{app.department}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">{app.caseNumber}</div>
                    </div>
                    <span className={`text-xs font-semibold ${st.color}`}>{st.label}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{app.motivation}</p>
                  {app.reviewerNote && (
                    <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] p-2.5 text-xs text-slate-600 dark:text-slate-300">
                      <strong>Kommentar:</strong> {app.reviewerNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Admin review panel */}
      {isAdmin && !embedded && (
        <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-400" />
            Admin: Alla inkomna jobbansökningar ({allApps.length})
          </h2>
          {allApps.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga ansökningar att granska ännu.
            </div>
          ) : (
            <div className="space-y-3">
              {allApps.map((app) => (
                <div
                  key={app.id}
                  className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm">
                        {app.applicantName} — {app.position} ({app.department})
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {app.caseNumber} {app.phone ? `· ${app.phone}` : ''} {app.email ? `· ${app.email}` : ''}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold ${STATUS_META[app.status].color}`}>
                      {STATUS_META[app.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{app.motivation}</p>
                  {app.experience && (
                    <p className="text-xs text-slate-500">Erfarenhet: {app.experience}</p>
                  )}
                  <input
                    value={reviewNotes[app.id] ?? app.reviewerNote ?? ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [app.id]: e.target.value }))}
                    placeholder="Kommentar till sökande (valfritt)..."
                    className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(app.id, 'reviewing')}
                      className="min-h-[34px] px-3 rounded-lg border border-amber-500/50 text-amber-500 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Granskas
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(app.id, 'approved')}
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Godkänn
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateStatus(app.id, 'rejected')}
                      className="min-h-[34px] px-3 rounded-lg border border-red-500/50 text-red-500 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Avslå
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
