import React, { useState } from 'react';
import { Check, Newspaper, ShieldAlert } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { makeId } from '../services/mkpService';
import { GENERATED_IMAGES, type MkkAlert, type NewsArticle } from '../types';

export const AlertScreen: React.FC = () => {
  const { user, profile, alerts, isAdmin, staffRole, showToast } = useMkk();
  const canSend = isAdmin || (staffRole?.active && (staffRole.department === 'alerts' || staffRole.department === 'super'));

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<MkkAlert['category']>('security');
  const [priority, setPriority] = useState<MkkAlert['priority']>('high');
  const [ackedIds, setAckedIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canSend) return;
    if (title.trim().length < 2 || message.trim().length < 4) {
      showToast('Fyll i rubrik (minst 2 tecken) och meddelande (minst 4 tecken).', 'error');
      return;
    }
    setBusy(true);
    const id = makeId('alr');
    try {
      await setDoc(doc(db, 'alerts', id), {
        authorId: user.uid,
        authorName: profile?.displayName || 'MKK Administration',
        title: title.trim().slice(0, 100),
        message: message.trim().slice(0, 800),
        category,
        priority,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setMessage('');
      showToast('Varning publicerad i MKK Alert.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `alerts/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAck = async (alertId: string) => {
    if (!user) return;
    try {
      await setDoc(doc(db, 'alerts', alertId, 'acks', user.uid), {
        alertId,
        uid: user.uid,
        acknowledgedAt: serverTimestamp(),
      });
      setAckedIds((prev) => ({ ...prev, [alertId]: true }));
      showToast('Läsbekräftelse sparad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `alerts/${alertId}/acks/${user.uid}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <ShieldAlert className="w-6 h-6 text-sky-400" />
          MKK Alert
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Viktiga meddelanden, säkerhetsvarningar och läsbekräftelser. Endast behöriga administratörer kan skicka varningar.
        </p>
      </div>

      {canSend && (
        <form
          onSubmit={(e) => void handleBroadcast(e)}
          className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <h2 className="font-display text-base font-semibold">Skicka ny varning</h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rubrik"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MkkAlert['category'])}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="security">Säkerhet</option>
              <option value="weather">Väder</option>
              <option value="service">Drift / Tjänst</option>
              <option value="community">Kommun</option>
              <option value="info">Information</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as MkkAlert['priority'])}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="low">Låg prioritet</option>
              <option value="normal">Normal</option>
              <option value="high">Hög</option>
              <option value="critical">Kritisk</option>
            </select>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Varningsmeddelande..."
            rows={3}
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Publicera varning
          </button>
        </form>
      )}

      <div className="space-y-3">
        {alerts.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
            Inga aktiva varningar just nu.
          </div>
        ) : (
          alerts.map((a) => (
            <div
              key={a.id}
              className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    {a.category} · {a.priority === 'critical' ? 'Kritisk' : a.priority === 'high' ? 'Hög' : a.priority === 'normal' ? 'Normal' : 'Låg'} · {a.authorName}
                  </div>
                  <h3 className="font-semibold text-base mt-0.5">{a.title}</h3>
                </div>
                <button
                  type="button"
                  disabled={Boolean(ackedIds[a.id])}
                  onClick={() => void handleAck(a.id)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  {ackedIds[a.id] ? 'Bekräftad' : 'Bekräfta läst'}
                </button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{a.message}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const NewsScreen: React.FC = () => {
  const { user, profile, news, isAdmin, staffRole, showToast } = useMkk();
  const canEdit = isAdmin || (staffRole?.active && (staffRole.department === 'editor' || staffRole.department === 'super'));

  const [selected, setSelected] = useState<NewsArticle | null>(null);
  const [filter, setFilter] = useState<string>('alla');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NewsArticle['category']>('kommun');
  const [busy, setBusy] = useState(false);

  const visible = news.filter(
    (n) => n.published && (filter === 'alla' || n.category === filter),
  );

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canEdit || title.trim().length < 2 || summary.trim().length < 4 || body.trim().length < 10) {
      showToast('Fyll i rubrik (minst 2 tecken), sammanfattning (minst 4 tecken) och artikeltext (minst 10 tecken).', 'error');
      return;
    }
    setBusy(true);
    const id = makeId('nws');
    try {
      await setDoc(doc(db, 'news', id), {
        authorId: user.uid,
        authorName: profile?.displayName || 'MKK Redaktion',
        title: title.trim().slice(0, 120),
        summary: summary.trim().slice(0, 300),
        body: body.trim().slice(0, 4000),
        category,
        imageUrl: GENERATED_IMAGES.newsCivic,
        important: false,
        published: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setSummary('');
      setBody('');
      showToast('Artikel publicerad i MKK News.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `news/${id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Newspaper className="w-6 h-6 text-sky-400" />
          MKK News
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Nyheter och viktiga meddelanden från MarsvinsKattkommunen.</p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {['alla', 'kommun', 'ekonomi', 'sakerhet', 'foretag', 'kultur'].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold capitalize ${
              filter === c
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {canEdit && (
        <form
          onSubmit={(e) => void handlePublish(e)}
          className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <h2 className="font-display text-base font-semibold">Publicera artikel</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Artikelrubrik"
              className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as NewsArticle['category'])}
              className="min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="kommun">Kommun</option>
              <option value="ekonomi">Ekonomi</option>
              <option value="sakerhet">Säkerhet</option>
              <option value="foretag">Företag</option>
              <option value="kultur">Kultur</option>
            </select>
          </div>
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Kort ingress"
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Artikeltext..."
            rows={4}
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
          >
            Publicera
          </button>
        </form>
      )}

      {selected ? (
        <article className="rounded-2xl overflow-hidden bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800">
          {selected.imageUrl && (
            <img
              src={selected.imageUrl}
              alt={selected.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-72 object-cover"
            />
          )}
          <div className="p-6 space-y-4">
            <div className="text-xs text-slate-500">
              {selected.category} · {selected.authorName}
            </div>
            <h2 className="font-display text-2xl font-bold">{selected.title}</h2>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{selected.summary}</p>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">{selected.body}</p>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Tillbaka till alla nyheter
            </button>
          </div>
        </article>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.length === 0 ? (
            <div className="col-span-full rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga publicerade artiklar ännu.
            </div>
          ) : (
            visible.map((article) => (
              <button
                key={article.id}
                type="button"
                onClick={() => setSelected(article)}
                className="text-left rounded-2xl overflow-hidden bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 transition-colors flex flex-col"
              >
                {article.imageUrl && (
                  <img
                    src={article.imageUrl}
                    alt={article.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-40 object-cover bg-slate-900"
                  />
                )}
                <div className="p-4 space-y-1.5 flex-1">
                  <div className="text-xs text-slate-500">
                    {article.category} · {article.authorName}
                  </div>
                  <h3 className="font-semibold text-base leading-snug">{article.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">{article.summary}</p>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
