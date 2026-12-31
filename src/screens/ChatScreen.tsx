import React, { useEffect, useState } from 'react';
import { Flag, Mic, Phone, Plus, Send, Video } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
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
import type { CallLog, ChatMessage, ChatThread, UserPublic } from '../types';

export const ChatScreen: React.FC = () => {
  const { user, profile, showToast } = useMkk();
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contacts, setContacts] = useState<UserPublic[]>([]);
  const [calls, setCalls] = useState<CallLog[]>([]);

  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<'private' | 'group'>('private');
  const [selectedContactUid, setSelectedContactUid] = useState('');
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshot(
      query(collection(db, 'chats'), where('participantIds', 'array-contains', user.uid), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatThread, 'id'>) }));
        list.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
        setChats(list);
        if (list.length > 0) {
          setActiveChatId((prev) => prev || list[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chats'),
    );
    const u2 = onSnapshot(
      query(collection(db, 'callLogs'), where('ownerId', '==', user.uid), limit(20)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CallLog, 'id'>) }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setCalls(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'callLogs'),
    );
    void getDocs(query(collection(db, 'users'), limit(30)))
      .then((snap) => {
        setContacts(snap.docs.map((d) => d.data() as UserPublic).filter((u) => u.uid !== user.uid));
      })
      .catch(() => null);
    return () => {
      u1();
      u2();
    };
  }, [user]);

  useEffect(() => {
    if (!activeChatId || !user) {
      setMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'chats', activeChatId, 'messages'), limit(80)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
        list.sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `chats/${activeChatId}/messages`),
    );
    return unsub;
  }, [activeChatId, user]);

  const activeChat = chats.find((c) => c.id === activeChatId);

  const handleCreateChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const title =
      newTitle.trim() ||
      contacts.find((c) => c.uid === selectedContactUid)?.displayName ||
      'Ny MKK-chatt';
    const participants = selectedContactUid ? [user.uid, selectedContactUid] : [user.uid];
    const id = makeId('cht');
    try {
      await setDoc(doc(db, 'chats', id), {
        creatorId: user.uid,
        title: title.slice(0, 80),
        chatType: newType,
        participantIds: participants,
        lastMessage: 'Chatt skapad',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewTitle('');
      setActiveChatId(id);
      showToast('Chatt skapad.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chats/${id}`);
    }
  };

  const handleSend = async (kind: ChatMessage['kind'] = 'text', textOverride?: string) => {
    if (!user || !activeChatId) return;
    const text = (textOverride ?? draft).trim();
    if (!text) return;
    const msgId = makeId('msg');
    try {
      await setDoc(doc(db, 'chats', activeChatId, 'messages', msgId), {
        chatId: activeChatId,
        senderId: user.uid,
        senderName: profile?.displayName || 'Medborgare',
        kind,
        text: text.slice(0, 1000),
        durationSec: kind === 'voice' ? 8 : 0,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', activeChatId), {
        lastMessage: text.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      setDraft('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chats/${activeChatId}/messages/${msgId}`);
    }
  };

  const handleCallLog = async (callType: 'voice' | 'video') => {
    if (!user || !activeChat) return;
    const id = makeId('cal');
    try {
      await setDoc(doc(db, 'callLogs', id), {
        ownerId: user.uid,
        calleeName: activeChat.title,
        callType,
        direction: 'outgoing',
        durationSec: 42,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      await handleSend('call', callType === 'voice' ? 'Röstsamtal startat' : 'Videosamtal startat');
      showToast(callType === 'voice' ? 'Röstsamtal loggat.' : 'Videosamtal loggat.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `callLogs/${id}`);
    }
  };

  const handleReportChat = async () => {
    if (!user || !activeChat) return;
    const id = makeId('rep');
    try {
      await setDoc(doc(db, 'chatReports', id), {
        reporterId: user.uid,
        targetUid: activeChat.creatorId,
        targetName: activeChat.title,
        reason: 'Rapporterad från MKK Chat',
        action: 'report',
        createdAt: serverTimestamp(),
      });
      showToast('Rapport skickad till MKK Administration.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chatReports/${id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">MKK Chat</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Privata chattar, gruppchattar, röstmeddelanden, samtalshistorik och rapportering.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Sidebar: threads + new chat */}
        <div className="lg:col-span-4 space-y-4">
          <form
            onSubmit={(e) => void handleCreateChat(e)}
            className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-500">Starta ny chatt</div>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Chattnamn / grupp"
              className="w-full min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as 'private' | 'group')}
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-xs"
              >
                <option value="private">Privat</option>
                <option value="group">Grupp</option>
              </select>
              <select
                value={selectedContactUid}
                onChange={(e) => setSelectedContactUid(e.target.value)}
                className="min-h-[38px] px-2.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-xs"
              >
                <option value="">Kontakt (valfri)</option>
                {contacts.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="w-full min-h-[38px] rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Ny chatt
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {chats.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">Inga konversationer ännu.</div>
            ) : (
              chats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveChatId(c.id)}
                  className={`w-full p-3.5 text-left transition-colors ${
                    activeChatId === c.id ? 'bg-blue-50 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-[#111c38]'
                  }`}
                >
                  <div className="text-sm font-semibold truncate">{c.title}</div>
                  <div className="text-xs text-slate-500 truncate">{c.lastMessage}</div>
                </button>
              ))
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-500">Samtalshistorik</div>
            {calls.length === 0 ? (
              <p className="text-xs text-slate-500">Inga loggade samtal.</p>
            ) : (
              calls.slice(0, 4).map((cl) => (
                <div key={cl.id} className="text-xs flex justify-between">
                  <span className="truncate">{cl.calleeName}</span>
                  <span className="text-slate-500">{cl.callType === 'video' ? 'Video' : 'Röst'}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Active conversation */}
        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 flex flex-col min-h-[420px] max-h-[600px]">
          {!activeChat ? (
            <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-500">
              Välj eller starta en chatt till vänster.
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">{activeChat.title}</div>
                  <div className="text-[11px] text-slate-500 capitalize">
                    {activeChat.chatType === 'group' ? 'Gruppchatt' : 'Privat chatt'}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCallLog('voice')}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Röstsamtal"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCallLog('video')}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Videosamtal"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReportChat()}
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-red-500"
                    aria-label="Rapportera"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {messages.map((m) => {
                  const mine = m.senderId === user?.uid;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                          mine
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-[#111c38] text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {!mine && <div className="text-[10px] opacity-70 mb-0.5">{m.senderName}</div>}
                        <div>{m.text}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend('text');
                }}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => void handleSend('voice', 'Röstmeddelande (0:08)')}
                  className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center shrink-0"
                  aria-label="Röstmeddelande"
                >
                  <Mic className="w-4 h-4" />
                </button>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Skriv ett meddelande..."
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-blue-600 text-white inline-flex items-center justify-center shrink-0"
                  aria-label="Skicka"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
