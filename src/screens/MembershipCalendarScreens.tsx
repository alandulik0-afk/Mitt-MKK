import React, { useEffect, useState } from 'react';
import { Bell, Calendar as CalendarIcon, CheckCheck, IdCard, Plus, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  collection,
  deleteDoc,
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
import { makeId } from '../services/mkpService';
import type { CalendarEvent } from '../types';

export const MembershipScreen: React.FC = () => {
  const { profile, membership } = useMkk();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <IdCard className="w-6 h-6 text-sky-400" />
          MKK Medlemskap
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Ditt digitala medlemskort med QR-kod, medlemsnivå och förmåner i MarsvinsKattkommunen.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-3xl bg-gradient-to-br from-[#0f2964] via-[#0b1326] to-[#050914] border border-slate-700/80 text-white p-7 space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs text-sky-300">Digitalt Medlemskort</div>
              <div className="font-display text-2xl font-bold mt-1">{profile?.displayName || 'Medlem'}</div>
              <div className="text-xs text-slate-300 font-mono mt-0.5">{membership?.memberNumber || 'MEM-000000'}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-300">Nivå</div>
              <div className="font-display font-bold text-lg capitalize">{membership?.tier || 'standard'}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 pt-2">
            <div className="p-3 bg-white rounded-2xl shrink-0">
              <QRCodeSVG
                value={JSON.stringify({
                  type: 'MKK_MEMBER',
                  memberNumber: membership?.memberNumber || '',
                  tier: membership?.tier || 'standard',
                })}
                size={132}
              />
            </div>
            <div className="space-y-2 text-sm">
              <div>Poäng: <span className="font-semibold tabular-nums">{membership?.points ?? 0}</span></div>
              <div>Butiksrabatt: <span className="font-semibold tabular-nums">{membership?.discountPercent ?? 5}%</span></div>
              <div>Status: <span className="font-semibold">{membership?.status === 'paused' ? 'Pausad' : 'Aktiv'}</span></div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Medlemsnivåer &amp; förmåner</h2>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-sm">
            <div className="py-3 flex justify-between">
              <div>
                <div className="font-semibold">Standard</div>
                <div className="text-xs text-slate-500">Digitalt medlemskort &amp; grundförmåner</div>
              </div>
              <span className="font-semibold tabular-nums">5% rabatt</span>
            </div>
            <div className="py-3 flex justify-between">
              <div>
                <div className="font-semibold">Silver</div>
                <div className="text-xs text-slate-500">Utökade rabatter &amp; förtur till evenemang</div>
              </div>
              <span className="font-semibold tabular-nums">10% rabatt</span>
            </div>
            <div className="py-3 flex justify-between">
              <div>
                <div className="font-semibold">Guld</div>
                <div className="text-xs text-slate-500">Högsta rabattnivå &amp; prioriterad support</div>
              </div>
              <span className="font-semibold tabular-nums">15% rabatt</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CalendarScreen: React.FC = () => {
  const { user, showToast } = useMkk();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('18:00');
  const [location, setLocation] = useState('');
  const [scope, setScope] = useState<CalendarEvent['scope']>('personal');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(
      query(collection(db, 'events'), where('ownerId', '==', user.uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CalendarEvent, 'id'>) }));
        list.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'events'),
    );
    return u1;
  }, [user]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (title.trim().length < 2) {
      showToast('Titeln måste vara minst 2 tecken.', 'error');
      return;
    }
    const id = makeId('evt');
    try {
      await setDoc(doc(db, 'events', id), {
        ownerId: user.uid,
        title: title.trim().slice(0, 100),
        description: description.trim().slice(0, 400),
        scope,
        eventDate,
        eventTime,
        location: location.trim().slice(0, 120),
        reminderMinutes: 30,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setLocation('');
      setDescription('');
      showToast('Händelse tillagd i kalendern.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <CalendarIcon className="w-6 h-6 text-sky-400" />
          MKK Kalender
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Personliga händelser, påminnelser, MKK-evenemang och medlemsaktiviteter.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
        >
          <h2 className="font-display text-base font-semibold">Ny händelse</h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titel"
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as CalendarEvent['scope'])}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="personal">Personlig</option>
            <option value="community">MKK-evenemang</option>
            <option value="business">Företag</option>
            <option value="member">Medlemsaktivitet</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <input
              type="time"
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Plats"
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Anteckningar..."
            rows={2}
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full min-h-[42px] rounded-xl bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Lägg till i kalender
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {events.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500">
              Inga händelser inlagda ännu.
            </div>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-4"
              >
                <div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {ev.eventDate} · {ev.eventTime} · {ev.scope}
                  </div>
                  <div className="font-semibold text-sm mt-0.5">{ev.title}</div>
                  {ev.location && <div className="text-xs text-slate-500">{ev.location}</div>}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void deleteDoc(doc(db, 'events', ev.id)).catch(() =>
                      showToast('Kunde inte ta bort händelsen.', 'error'),
                    )
                  }
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const NotificationsScreen: React.FC = () => {
  const { notifications, showToast } = useMkk();

  const markRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markRead(n.id)));
    showToast('Alla notiser markerade som lästa.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <Bell className="w-6 h-6 text-sky-400" />
          MKK Notiser
        </h1>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-4 h-4" />
            Markera alla lästa
          </button>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800">
        {notifications.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">Inga notiser ännu.</div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void markRead(n.id)}
              className={`w-full p-4 text-left flex items-start justify-between gap-3 transition-colors ${
                n.read ? 'opacity-70' : 'bg-blue-50/40 dark:bg-blue-950/20'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500 uppercase">{n.category}</div>
                <div className="text-sm font-semibold">{n.title}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{n.body}</div>
              </div>
              <span className="text-xs text-blue-600 dark:text-sky-400 shrink-0">
                {n.read ? 'Läst' : 'Ny'}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
