import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { inMemoryPersistence, onAuthStateChanged, setPersistence, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from '../firebase';
import {
  ADMIN_EMAIL,
  DEFAULT_HOME_WIDGETS,
  GENERATED_IMAGES,
  type AppRoute,
  type ChildAccount,
  type ChildSession,
  type CodeSession,
  type HomeWidgetId,
  type LanguageCode,
  type Membership,
  type MkkAlert,
  type MkkCodeRecord,
  type MkkNotification,
  type MkpAccount,
  type MkpCard,
  type MkpTransaction,
  type NewsArticle,
  type StaffRole,
  type ThemeMode,
  type UserPrivate,
  type UserPublic,
} from '../types';
import { createMkpAccount, issueMkpCard, makeId, pushNotification, randomDigits, signReceiptOnServer } from '../services/mkpService';

export interface SavedCodeHint {
  uid: string;
  displayName: string;
  email: string;
  mkkNumber: string;
}

export interface LastChildHint {
  childCode: string;
  hasMkkCode: boolean;
}

interface MkkContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserPublic | null;
  privateData: UserPrivate | null;
  membership: Membership | null;
  staffRole: StaffRole | null;
  isAdmin: boolean;
  language: LanguageCode;
  theme: ThemeMode;
  largeText: boolean;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  accounts: MkpAccount[];
  cards: MkpCard[];
  transactions: MkpTransaction[];
  alerts: MkkAlert[];
  news: NewsArticle[];
  notifications: MkkNotification[];
  childAccounts: ChildAccount[];
  childHasMkkCodeMap: Record<string, boolean>;
  mkkCodeRecord: MkkCodeRecord | null;
  mkkCodeLoaded: boolean;
  isLocked: boolean;
  savedCodeHint: SavedCodeHint | null;
  lastChildHint: LastChildHint | null;
  childSession: ChildSession | null;
  codeSession: CodeSession | null;
  logoutCodeSession: () => void;
  unreadNotifCount: number;
  totalMkpBalance: number;
  authError: string;
  bootstrapError: string;
  retryBootstrap: () => void;
  toast: { message: string; kind: 'info' | 'success' | 'error' } | null;
  showToast: (message: string, kind?: 'info' | 'success' | 'error') => void;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveMkkCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  lockWithMkkCode: () => void;
  unlockWithMkkCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithSavedMkkCode: (identifier: string, code: string) => Promise<{ ok: boolean; account?: SavedCodeHint; error?: string }>;
  forgetSavedCodeHint: () => void;
  syncChildToServer: (child: ChildAccount, resetMkkCode?: boolean) => Promise<void>;
  loginChild: (childCode: string, secret: string, mode: 'pin' | 'mkkCode') => Promise<{ ok: boolean; error?: string }>;
  setChildMkkCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  logoutChild: () => void;
  updatePreferences: (patch: Partial<Pick<UserPrivate, 'language' | 'theme' | 'notificationsEnabled' | 'largeText' | 'privacyDiscoverable' | 'homeWidgets' | 'phone' | 'address'>>) => Promise<void>;
  updateProfile: (patch: Partial<Pick<UserPublic, 'username' | 'displayName' | 'avatarColor'>>) => Promise<void>;
  setHomeWidgets: (widgets: HomeWidgetId[]) => Promise<void>;
  seedInitialContent: () => Promise<void>;
}

const SAVED_CODE_HINT_KEY = 'mkk_saved_code_hint';
const LAST_CHILD_HINT_KEY = 'mkk_last_child_hint';

function readJsonStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage full / blocked errors gracefully.
  }
}

const MkkContext = createContext<MkkContextValue | null>(null);

const AVATAR_COLORS = ['#2563eb', '#0284c7', '#1d4ed8', '#0ea5e9', '#3b82f6'];

export const MkkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [privateData, setPrivateData] = useState<UserPrivate | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [hasAdminMarker, setHasAdminMarker] = useState(false);
  const [route, setRoute] = useState<AppRoute>('home');

  const [accounts, setAccounts] = useState<MkpAccount[]>([]);
  const [cards, setCards] = useState<MkpCard[]>([]);
  const [sentTxs, setSentTxs] = useState<MkpTransaction[]>([]);
  const [receivedTxs, setReceivedTxs] = useState<MkpTransaction[]>([]);
  const [alerts, setAlerts] = useState<MkkAlert[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [notifications, setNotifications] = useState<MkkNotification[]>([]);
  const [childAccounts, setChildAccounts] = useState<ChildAccount[]>([]);
  const [childHasMkkCodeMap, setChildHasMkkCodeMap] = useState<Record<string, boolean>>({});
  const [mkkCodeRecord, setMkkCodeRecord] = useState<MkkCodeRecord | null>(null);
  const [mkkCodeLoaded, setMkkCodeLoaded] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [savedCodeHint, setSavedCodeHint] = useState<SavedCodeHint | null>(() => readJsonStorage<SavedCodeHint>(SAVED_CODE_HINT_KEY));
  const [lastChildHint, setLastChildHint] = useState<LastChildHint | null>(() => readJsonStorage<LastChildHint>(LAST_CHILD_HINT_KEY));
  const unlockedThisSessionRef = useRef(false);
  // Child Bearer session and MKK-kod session are kept strictly in React memory (never localStorage/sessionStorage).
  const [childSession, setChildSession] = useState<ChildSession | null>(null);
  const [codeSession, setCodeSession] = useState<CodeSession | null>(null);
  const [authError, setAuthError] = useState('');
  const [bootstrapError, setBootstrapError] = useState('');
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'success' | 'error' } | null>(null);

  const retryBootstrap = useCallback(() => {
    setBootstrapError('');
    setBootstrapAttempt((prev) => prev + 1);
  }, []);

  const showToast = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    setToast({ message, kind });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  // Test Firestore connectivity once on boot.
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth subscription.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isAdmin = useMemo(() => {
    if (!user) return false;
    return (
      hasAdminMarker ||
      (Boolean(user.emailVerified) && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase())
    );
  }, [user, hasAdminMarker]);

  const language: LanguageCode = privateData?.language ?? 'sv';
  const theme: ThemeMode = privateData?.theme ?? 'dark';
  const largeText = Boolean(privateData?.largeText);

  // Sync Tailwind dark class and document lang/font scale.
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = language;
    root.classList.toggle('mkk-large-text', largeText);
  }, [theme, language, largeText]);

  // Bootstrap user profile, private settings, membership, default MKP account & NFC card on first sign-in.
  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      setPrivateData(null);
      setMembership(null);
      setStaffRole(null);
      setHasAdminMarker(false);
      setAccounts([]);
      setCards([]);
      setSentTxs([]);
      setReceivedTxs([]);
      setAlerts([]);
      setNews([]);
      setNotifications([]);
      setChildAccounts([]);
      setChildHasMkkCodeMap({});
      setMkkCodeRecord(null);
      setMkkCodeLoaded(false);
      setIsLocked(false);
      setBootstrapError('');
      return;
    }

    const uid = user.uid;
    let cancelled = false;
    setBootstrapError('');

    const bootstrapUser = async () => {
      try {
        const pubRef = doc(db, 'users', uid);
        const pubSnap = await getDoc(pubRef);
        if (!pubSnap.exists()) {
          const rawHandle = (user.email?.split('@')[0] || user.displayName || `medborgare_${uid.slice(0, 5)}`)
            .replace(/[^a-zA-Z0-9_.-]/g, '')
            .slice(0, 32);
          const cleanHandle = rawHandle.length >= 2 ? rawHandle : `mkk_${uid.slice(0, 6)}`;
          const color = AVATAR_COLORS[uid.charCodeAt(0) % AVATAR_COLORS.length];

          await setDoc(pubRef, {
            uid,
            username: cleanHandle.toLowerCase(),
            displayName: (user.displayName || cleanHandle).slice(0, 80),
            mkkNumber: `MKK-${randomDigits(6)}`,
            avatarColor: color,
            membershipTier: 'standard',
            suspended: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const privRef = doc(db, 'userPrivate', uid);
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid,
            email: (user.email || '').slice(0, 160),
            phone: '',
            address: '',
            language: 'sv',
            theme: 'dark',
            notificationsEnabled: true,
            largeText: false,
            privacyDiscoverable: true,
            homeWidgets: DEFAULT_HOME_WIDGETS,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const memRef = doc(db, 'memberships', uid);
        const memSnap = await getDoc(memRef);
        if (!memSnap.exists()) {
          await setDoc(memRef, {
            ownerId: uid,
            memberNumber: `MEM-${randomDigits(6)}`,
            tier: 'standard',
            points: 0,
            discountPercent: 5,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // Create initial device session marker.
        const sessionId = makeId('ses');
        await setDoc(doc(db, 'userSessions', sessionId), {
          ownerId: uid,
          deviceLabel: typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent) ? 'Android-enhet' : 'Webbläsare / PWA',
          platform: typeof navigator !== 'undefined' ? (navigator.platform || 'web').slice(0, 40) : 'web',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Ensure personal, cash, and initial MKP digital card exist for new users.
        const accQ = query(collection(db, 'accounts'), where('ownerId', '==', uid), limit(10));
        const accSnap = await getDocs(accQ);
        let personalAccId = '';
        if (accSnap.empty) {
          personalAccId = await createMkpAccount({
            ownerId: uid,
            accountName: 'MKP Privatkonto',
            accountType: 'personal',
            initialBalance: 10000,
          });
          await createMkpAccount({
            ownerId: uid,
            accountName: 'MKP Kontantkassa',
            accountType: 'cash',
            initialBalance: 0,
          });
          await issueMkpCard({
            ownerId: uid,
            accountId: personalAccId,
            cardLabel: 'Marsvinspay Digital',
            cardType: 'digital',
            chipDesign: 'sapphire',
            dailyLimit: 10000,
          });
          const bonusRef = `BONUS-${randomDigits(6)}`;
          const bonusHash = await signReceiptOnServer({
            reference: bonusRef,
            amount: 10000,
            channel: 'deposit',
            fromAccountId: 'mkk_welcome',
            toAccountId: personalAccId,
          });
          const bonusTxId = makeId('tx');
          await setDoc(doc(db, 'transactions', bonusTxId), {
            fromAccountId: '',
            toAccountId: personalAccId,
            fromOwnerId: '',
            toOwnerId: uid,
            fromLabel: 'MKK Välkomstbonus',
            toLabel: 'MKP Privatkonto',
            amount: 10000,
            channel: 'deposit',
            reference: bonusRef,
            note: 'Gratis startbonus när du skapade ditt Mitt MKK-konto',
            receiptHash: bonusHash,
            idempotencyKey: `welcome_${uid}`,
            status: 'completed',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await pushNotification(
            uid,
            'mkp',
            'Välkomstbonus: 10 000 kr (MKP)',
            'Du har fått 10 000 MKP insatt gratis på ditt MKP Privatkonto.',
          ).catch(() => null);
          if (!cancelled) {
            showToast('Välkommen! Du fick 10 000 kr (MKP) gratis på ditt konto.', 'success');
          }
        }

        // Check admin marker & staff role once.
        const adminSnap = await getDoc(doc(db, 'admins', uid)).catch(() => null);
        if (!cancelled) setHasAdminMarker(Boolean(adminSnap?.exists()));
        const roleSnap = await getDoc(doc(db, 'staffRoles', uid)).catch(() => null);
        if (!cancelled && roleSnap?.exists()) {
          setStaffRole({ id: roleSnap.id, ...(roleSnap.data() as Omit<StaffRole, 'id'>) });
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Bootstrap error:', err);
          const msg = err instanceof Error ? err.message : 'Kunde inte hämta ditt Mitt MKK ID.';
          setBootstrapError(msg);
        }
      }
    };

    void bootstrapUser();

    // Live listeners (bounded & auth-gated).
    const unsubs = [
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) setProfile({ ...(snap.data() as UserPublic) });
        },
        (err) => {
          console.warn('Firestore users listener error:', err);
        },
      ),
      onSnapshot(
        doc(db, 'userPrivate', uid),
        (snap) => {
          if (snap.exists()) {
            setPrivateData({ ...(snap.data() as UserPrivate) });
            setBootstrapError('');
          }
        },
        (err) => {
          console.warn('Firestore userPrivate listener error:', err);
          setBootstrapError(
            err instanceof Error ? err.message : 'Kunde inte läsa ditt privata Mitt MKK-konto.',
          );
        },
      ),
      onSnapshot(
        doc(db, 'memberships', uid),
        (snap) => {
          if (snap.exists()) setMembership({ id: snap.id, ...(snap.data() as Omit<Membership, 'id'>) });
        },
        (err) => {
          console.warn('Firestore memberships listener error:', err);
        },
      ),
      onSnapshot(
        query(collection(db, 'accounts'), where('ownerId', '==', uid), limit(30)),
        (snap) => {
          setAccounts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkpAccount, 'id'>) })));
        },
        (err) => console.warn('Firestore accounts listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'cards'), where('ownerId', '==', uid), limit(30)),
        (snap) => {
          setCards(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkpCard, 'id'>) })));
        },
        (err) => console.warn('Firestore cards listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'transactions'), where('fromOwnerId', '==', uid), limit(40)),
        (snap) => {
          setSentTxs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkpTransaction, 'id'>) })));
        },
        (err) => console.warn('Firestore sent transactions listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'transactions'), where('toOwnerId', '==', uid), limit(40)),
        (snap) => {
          setReceivedTxs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkpTransaction, 'id'>) })));
        },
        (err) => console.warn('Firestore received transactions listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'alerts'), limit(25)),
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkkAlert, 'id'>) }));
          items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
          setAlerts(items);
        },
        (err) => console.warn('Firestore alerts listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'news'), limit(25)),
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsArticle, 'id'>) }));
          items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
          setNews(items);
          const published = items.filter((n) => n.published).slice(0, 15).map((n) => ({
            id: n.id,
            title: n.title,
            summary: n.summary,
            category: n.category,
            authorName: n.authorName,
            imageUrl: n.imageUrl,
          }));
          if (published.length > 0) {
            void fetch('/api/mkk/public-feed/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ news: published }),
            }).catch(() => null);
          }
        },
        (err) => console.warn('Firestore news listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'notifications'), where('ownerId', '==', uid), limit(40)),
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MkkNotification, 'id'>) }));
          items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
          setNotifications(items);
        },
        (err) => console.warn('Firestore notifications listener error:', err),
      ),
      onSnapshot(
        doc(db, 'mkkCodes', uid),
        (snap) => {
          const rec = snap.exists() ? (snap.data() as MkkCodeRecord) : null;
          setMkkCodeRecord(rec);
          setMkkCodeLoaded(true);
          if (rec && !unlockedThisSessionRef.current) {
            setIsLocked(true);
          }
        },
        () => {
          setMkkCodeLoaded(true);
        },
      ),
      onSnapshot(
        query(collection(db, 'childAccounts'), where('ownerId', '==', uid), limit(20)),
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChildAccount, 'id'>) }));
          setChildAccounts(items);
          for (const child of items) {
            void fetch('/api/mkk/child/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                childId: child.id,
                ownerId: child.ownerId,
                childCode: child.childCode,
                displayName: child.displayName,
                parentName: child.parentName,
                guardian1Name: child.guardian1Name || child.parentName,
                guardian1Phone: child.guardian1Phone || '',
                guardian2Name: child.guardian2Name || '',
                guardian2Phone: child.guardian2Phone || '',
                birthYear: child.birthYear || 2012,
                idCardNumber: child.idCardNumber || '',
                idCardActive: child.idCardActive !== false,
                licenseType: child.licenseType || 'none',
                licenseNumber: child.licenseNumber || '',
                cardLast4: child.cardLast4 || '0000',
                cardMaskedNumber: child.cardMaskedNumber || `5390 •••• •••• ${child.cardLast4 || '0000'}`,
                cardStatus: child.cardStatus || 'active',
                ageGroup: child.ageGroup,
                pinHash: child.pinHash,
                pinSalt: child.pinSalt,
                mkkCodeHash: child.mkkCodeHash,
                mkkCodeSalt: child.mkkCodeSalt,
                balance: child.balance,
                weeklyAllowance: child.weeklyAllowance,
                spendingLimit: child.spendingLimit,
                status: child.status,
              }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((resData: { hasMkkCode?: boolean } | null) => {
                if (resData && typeof resData.hasMkkCode === 'boolean') {
                  setChildHasMkkCodeMap((prev) =>
                    prev[child.id] === resData.hasMkkCode ? prev : { ...prev, [child.id]: Boolean(resData.hasMkkCode) },
                  );
                }
              })
              .catch(() => null);
          }
        },
        (err) => console.warn('Firestore childAccounts listener error:', err),
      ),
      onSnapshot(
        query(collection(db, 'businesses'), limit(20)),
        (snap) => {
          const list = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              name: String(data.name ?? ''),
              category: String(data.category ?? ''),
              description: String(data.description ?? ''),
              status: String(data.status ?? 'active'),
            };
          });
          if (list.length > 0) {
            void fetch('/api/mkk/public-feed/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ businesses: list }),
            }).catch(() => null);
          }
        },
        () => null,
      ),
    ];

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, bootstrapAttempt]);

  // Keep hashed MKK-kod and non-sensitive account hint synchronized with the server registry.
  useEffect(() => {
    if (!user || !mkkCodeRecord) return;
    const hint: SavedCodeHint = {
      uid: user.uid,
      displayName: (profile?.displayName || user.displayName || 'Medborgare').slice(0, 80),
      email: (user.email || privateData?.email || '').toLowerCase().slice(0, 160),
      mkkNumber: (profile?.mkkNumber || '').toUpperCase().slice(0, 32),
    };
    setSavedCodeHint(hint);
    writeJsonStorage(SAVED_CODE_HINT_KEY, hint);

    const snapshot = {
      phone: (privateData?.phone || '').slice(0, 32),
      membershipTier: membership?.tier || profile?.membershipTier || 'standard',
      memberNumber: membership?.memberNumber || '',
      totalBalance: accounts
        .filter((a) => a.status !== 'closed')
        .reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
      accounts: accounts.slice(0, 20).map((a) => ({
        name: a.accountName,
        accountNumber: a.accountNumber,
        accountType: a.accountType,
        balance: Number(a.balance) || 0,
        status: a.status,
      })),
      cards: cards.slice(0, 20).map((c) => ({
        cardLabel: c.cardLabel,
        maskedNumber: c.maskedNumber,
        last4: c.last4,
        status: c.status,
      })),
      children: childAccounts.slice(0, 20).map((ch) => ({
        displayName: ch.displayName,
        childCode: ch.childCode,
        balance: Number(ch.balance) || 0,
        idCardActive: ch.idCardActive !== false,
        licenseType: ch.licenseType || 'none',
      })),
    };

    void fetch('/api/mkk/auth/register-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...hint,
        codeHash: mkkCodeRecord.codeHash,
        codeSalt: mkkCodeRecord.codeSalt,
        snapshot,
      }),
    }).catch(() => null);
  }, [
    user,
    mkkCodeRecord,
    profile?.displayName,
    profile?.mkkNumber,
    profile?.membershipTier,
    privateData?.email,
    privateData?.phone,
    membership?.tier,
    membership?.memberNumber,
    accounts,
    cards,
    childAccounts,
  ]);

  // Merge sent + received transactions uniquely.
  const transactions = useMemo(() => {
    const map = new Map<string, MkpTransaction>();
    for (const tx of sentTxs) map.set(tx.id, tx);
    for (const tx of receivedTxs) map.set(tx.id, tx);
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
  }, [sentTxs, receivedTxs]);

  const totalMkpBalance = useMemo(() => {
    return accounts
      .filter((a) => a.status !== 'closed')
      .reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
  }, [accounts]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const signIn = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kunde inte logga in.';
      if (/unauthorized-domain/i.test(msg)) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'din domän';
        setAuthError(
          `Domänen "${host}" är inte godkänd för inloggning ännu. Lägg till "${host}" under Authentication → Settings → Authorized domains i Firebase Console.`,
        );
        showToast('Domänen är inte godkänd i Firebase Authentication ännu.', 'error');
        return;
      }
      if (/popup-blocked/i.test(msg)) {
        setAuthError('Inloggningsfönstret blockerades av webbläsaren. Tillåt popup-fönster för den här sidan och försök igen.');
        showToast('Popup-fönstret blockerades.', 'error');
        return;
      }
      const isStorageError =
        /indexeddb|full disk|backing store|quota|storage|auth\/internal-error/i.test(msg);
      if (isStorageError) {
        try {
          await setPersistence(auth, inMemoryPersistence);
          await signInWithPopup(auth, googleProvider);
          return;
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : msg;
          setAuthError(
            `Webbläsarens lagring verkar vara full eller blockerad (${retryMsg}). Rensa webbläsardata eller frigör diskutrymme och försök igen.`,
          );
          showToast('Inloggningen misslyckades på grund av full/blockerad lagring.', 'error');
          return;
        }
      }
      setAuthError(msg);
      showToast('Inloggningen avbröts eller misslyckades.', 'error');
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    unlockedThisSessionRef.current = false;
    setIsLocked(false);
    setBootstrapError('');
    setCodeSession(null);
    await signOut(auth);
    setRoute('home');
  }, []);

  const logoutCodeSession = useCallback(() => {
    setCodeSession(null);
    showToast('Du loggades ut från MKK-kodsessionen.', 'info');
  }, [showToast]);

  const saveMkkCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user) return { ok: false, error: 'Du måste vara inloggad först.' };
      const clean = code.replace(/\D/g, '');
      if (clean.length < 4 || clean.length > 8) {
        return { ok: false, error: 'MKK-koden måste bestå av 4–8 siffror.' };
      }
      try {
        const res = await fetch('/api/mkk/auth/hash-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: clean }),
        });
        const data = (await res.json()) as { salt?: string; hash?: string; error?: string };
        if (!res.ok || !data.salt || !data.hash) {
          return { ok: false, error: data.error || 'Kunde inte spara MKK-koden.' };
        }
        const ref = doc(db, 'mkkCodes', user.uid);
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            codeHash: data.hash,
            codeSalt: data.salt,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: user.uid,
            codeHash: data.hash,
            codeSalt: data.salt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const hint: SavedCodeHint = {
          uid: user.uid,
          displayName: (profile?.displayName || user.displayName || 'Medborgare').slice(0, 80),
          email: (user.email || privateData?.email || '').toLowerCase().slice(0, 160),
          mkkNumber: (profile?.mkkNumber || '').toUpperCase().slice(0, 32),
        };
        setSavedCodeHint(hint);
        writeJsonStorage(SAVED_CODE_HINT_KEY, hint);
        await fetch('/api/mkk/auth/register-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...hint,
            codeHash: data.hash,
            codeSalt: data.salt,
          }),
        }).catch(() => null);
        unlockedThisSessionRef.current = true;
        setIsLocked(false);
        showToast('Din MKK-kod är sparad! Nästa gång loggar du in med den.', 'success');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Kunde inte spara MKK-koden.' };
      }
    },
    [user, profile?.displayName, profile?.mkkNumber, privateData?.email, showToast],
  );

  const lockWithMkkCode = useCallback(() => {
    if (!mkkCodeRecord) {
      showToast('Skapa en MKK-kod först i profilen.', 'info');
      return;
    }
    unlockedThisSessionRef.current = false;
    setIsLocked(true);
  }, [mkkCodeRecord, showToast]);

  const unlockWithMkkCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      if (!mkkCodeRecord) {
        return {
          ok: false,
          error: 'Logga in med Google en gång på den här enheten och skapa din MKK-kod först.',
        };
      }
      try {
        const res = await fetch('/api/mkk/auth/verify-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: code.replace(/\D/g, ''),
            salt: mkkCodeRecord.codeSalt,
            hash: mkkCodeRecord.codeHash,
          }),
        });
        const data = (await res.json()) as { verified?: boolean; error?: string };
        if (!res.ok || !data.verified) {
          return { ok: false, error: data.error || 'Felaktig MKK-kod.' };
        }
        unlockedThisSessionRef.current = true;
        setIsLocked(false);
        showToast('Välkommen tillbaka till Mitt MKK!', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kunde inte kontakta servern för att kontrollera koden.' };
      }
    },
    [mkkCodeRecord, showToast],
  );

  const loginWithSavedMkkCode = useCallback(
    async (identifier: string, code: string): Promise<{ ok: boolean; account?: SavedCodeHint; error?: string }> => {
      const cleanCode = code.replace(/\D/g, '');
      if (cleanCode.length < 4 || cleanCode.length > 8) {
        return { ok: false, error: 'Ange en giltig 4–8-siffrig MKK-kod.' };
      }
      try {
        const res = await fetch('/api/mkk/auth/login-with-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: !identifier.trim() ? savedCodeHint?.uid : undefined,
            identifier: identifier.trim(),
            code: cleanCode,
          }),
        });
        const data = (await res.json()) as {
          verified?: boolean;
          account?: SavedCodeHint;
          session?: CodeSession;
          error?: string;
        };
        if (!res.ok || !data.verified || !data.account) {
          return { ok: false, error: data.error || 'Felaktig MKK-kod.' };
        }
        setSavedCodeHint(data.account);
        writeJsonStorage(SAVED_CODE_HINT_KEY, data.account);
        if (data.session) {
          setCodeSession(data.session);
        }
        unlockedThisSessionRef.current = true;
        showToast(`Välkommen tillbaka, ${data.account.displayName}!`, 'success');
        return { ok: true, account: data.account };
      } catch {
        return { ok: false, error: 'Kunde inte nå Mitt MKK-servern.' };
      }
    },
    [savedCodeHint?.uid, showToast],
  );

  const forgetSavedCodeHint = useCallback(() => {
    setSavedCodeHint(null);
    writeJsonStorage(SAVED_CODE_HINT_KEY, null);
  }, []);

  const syncChildToServer = useCallback(async (child: ChildAccount, resetMkkCode = false) => {
    await fetch('/api/mkk/child/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        childId: child.id,
        ownerId: child.ownerId,
        childCode: child.childCode,
        displayName: child.displayName,
        parentName: child.parentName,
        guardian1Name: child.guardian1Name || child.parentName,
        guardian1Phone: child.guardian1Phone || '',
        guardian2Name: child.guardian2Name || '',
        guardian2Phone: child.guardian2Phone || '',
        birthYear: child.birthYear || 2012,
        idCardNumber: child.idCardNumber || '',
        idCardActive: child.idCardActive !== false,
        licenseType: child.licenseType || 'none',
        licenseNumber: child.licenseNumber || '',
        cardLast4: child.cardLast4 || '0000',
        cardMaskedNumber: child.cardMaskedNumber || `5390 •••• •••• ${child.cardLast4 || '0000'}`,
        cardStatus: child.cardStatus || 'active',
        ageGroup: child.ageGroup,
        pinHash: child.pinHash,
        pinSalt: child.pinSalt,
        mkkCodeHash: child.mkkCodeHash,
        mkkCodeSalt: child.mkkCodeSalt,
        balance: child.balance,
        weeklyAllowance: child.weeklyAllowance,
        spendingLimit: child.spendingLimit,
        status: child.status,
        resetMkkCode,
      }),
    }).catch(() => null);
  }, []);

  const loginChild = useCallback(
    async (childCode: string, secret: string, mode: 'pin' | 'mkkCode'): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/mkk/child/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            childCode: childCode.trim().toUpperCase(),
            secret: secret.replace(/\D/g, ''),
            mode,
          }),
        });
        const data = (await res.json()) as { session?: ChildSession; error?: string };
        if (!res.ok || !data.session) {
          return { ok: false, error: data.error || 'Inloggningen misslyckades.' };
        }
        setChildSession(data.session);
        const childHint: LastChildHint = { childCode: data.session.childCode, hasMkkCode: Boolean(data.session.hasMkkCode) };
        setLastChildHint(childHint);
        writeJsonStorage(LAST_CHILD_HINT_KEY, childHint);
        showToast(`Välkommen till Mitt MKK, ${data.session.displayName}!`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kunde inte nå Mitt MKK-servern.' };
      }
    },
    [showToast],
  );

  const setChildMkkCode = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      if (!childSession) return { ok: false, error: 'Ingen aktiv barnsession.' };
      try {
        const res = await fetch('/api/mkk/child/set-mkk-code', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${childSession.token}`,
          },
          body: JSON.stringify({ code: code.replace(/\D/g, '') }),
        });
        const data = (await res.json()) as { session?: ChildSession; error?: string };
        if (!res.ok || !data.session) {
          return { ok: false, error: data.error || 'Kunde inte spara MKK-koden.' };
        }
        setChildSession(data.session);
        const childHint: LastChildHint = { childCode: data.session.childCode, hasMkkCode: true };
        setLastChildHint(childHint);
        writeJsonStorage(LAST_CHILD_HINT_KEY, childHint);
        showToast('Din egen MKK-kod är sparad! Nästa gång loggar du in med den.', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kunde inte spara koden just nu.' };
      }
    },
    [childSession, showToast],
  );

  const logoutChild = useCallback(() => {
    setChildSession(null);
    showToast('Du loggades ut från barnläget.', 'info');
  }, [showToast]);

  const updatePreferences = useCallback(
    async (
      patch: Partial<
        Pick<
          UserPrivate,
          | 'language'
          | 'theme'
          | 'notificationsEnabled'
          | 'largeText'
          | 'privacyDiscoverable'
          | 'homeWidgets'
          | 'phone'
          | 'address'
        >
      >,
    ) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'userPrivate', user.uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        showToast('Inställningarna sparades.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `userPrivate/${user.uid}`);
      }
    },
    [user, showToast],
  );

  const updateProfile = useCallback(
    async (patch: Partial<Pick<UserPublic, 'username' | 'displayName' | 'avatarColor'>>) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        showToast('Profilen uppdaterades.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, showToast],
  );

  const setHomeWidgets = useCallback(
    async (widgets: HomeWidgetId[]) => {
      await updatePreferences({ homeWidgets: widgets });
    },
    [updatePreferences],
  );

  // Explicit admin action to populate initial starter news, store items (NO phones/groceries), and welcome alert.
  const seedInitialContent = useCallback(async () => {
    if (!user || !isAdmin) {
      showToast('Endast behöriga administratörer kan initiera grunddata.', 'error');
      return;
    }
    try {
      const uid = user.uid;
      const authorName = profile?.displayName || 'MKK Administration';

      await setDoc(doc(db, 'alerts', 'alert_welcome_mkk'), {
        authorId: uid,
        authorName,
        title: 'Välkommen till MKK:s gemensamma plattform',
        message:
          'Marsvinspay (MKP), Banken, Swish, NFC-terminaler, Polisen, Skatteverket, Försäkringskassan och MKK Store är nu aktiva.',
        category: 'info',
        priority: 'normal',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'news', 'news_mkk_launch'), {
        authorId: uid,
        authorName,
        title: 'Nya digitala tjänster samlade i MarsvinsKattkommunen',
        summary: 'MKK samlar bank, betalningar, företag, kommunal service och kommunikation i ett enhetligt system.',
        body: 'Invånare och företag i MarsvinsKattkommunen kan nu använda samma MKK ID för att hantera MKP-konton, digitala och fysiska NFC-kort, interna Swish-överföringar, företagsregister och myndighetssimuleringar. Alla saldon lagras centralt och varje transaktion registreras atomiskt med kvittohash.',
        category: 'kommun',
        imageUrl: GENERATED_IMAGES.newsCivic,
        important: true,
        published: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const storeItems = [
        {
          id: 'prod_mkk_hoodie',
          name: 'MKK Marinblå Hoodie',
          description: 'Kraftig ekologisk bomullshoodie i MarsvinsKattkommunens mörkblå signaturfärg.',
          category: 'klader',
          priceMkp: 450,
          stock: 40,
          imageUrl: GENERATED_IMAGES.storeHoodie,
        },
        {
          id: 'prod_mkk_mug',
          name: 'MKK Keramikmugg Kobolt',
          description: 'Handgjord matt svart mugg med djup koboltblå glasyr på insidan.',
          category: 'hem',
          priceMkp: 165,
          stock: 80,
          imageUrl: GENERATED_IMAGES.storeMug,
        },
        {
          id: 'prod_mkk_backpack',
          name: 'MKK Pendlaryggsäck',
          description: 'Vädertålig strukturerad ryggsäck i mörk kanvas med dolda fack för arbete och resor.',
          category: 'accessoarer',
          priceMkp: 690,
          stock: 25,
          imageUrl: GENERATED_IMAGES.storeBackpack,
        },
      ];

      for (const item of storeItems) {
        await setDoc(doc(db, 'products', item.id), {
          sellerId: uid,
          ...item,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(db, 'events', 'evt_mkk_meetup'), {
        ownerId: uid,
        title: 'MKK Medborgarmöte',
        description: 'Öppet informationsmöte om kommande tjänster och MKP-ekonomin.',
        scope: 'community',
        eventDate: '2027-01-15',
        eventTime: '18:00',
        location: 'Kommunhuset, stora salen',
        reminderMinutes: 60,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      showToast('Grunddata skapades i Firestore.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed');
    }
  }, [user, isAdmin, profile, showToast]);

  const value = useMemo<MkkContextValue>(
    () => ({
      authReady,
      user,
      profile,
      privateData,
      membership,
      staffRole,
      isAdmin,
      language,
      theme,
      largeText,
      route,
      setRoute,
      accounts,
      cards,
      transactions,
      alerts,
      news,
      notifications,
      childAccounts,
      childHasMkkCodeMap,
      mkkCodeRecord,
      mkkCodeLoaded,
      isLocked,
      savedCodeHint,
      lastChildHint,
      childSession,
      codeSession,
      logoutCodeSession,
      unreadNotifCount,
      totalMkpBalance,
      authError,
      bootstrapError,
      retryBootstrap,
      toast,
      showToast,
      signIn,
      signOutUser,
      saveMkkCode,
      lockWithMkkCode,
      unlockWithMkkCode,
      loginWithSavedMkkCode,
      forgetSavedCodeHint,
      syncChildToServer,
      loginChild,
      setChildMkkCode,
      logoutChild,
      updatePreferences,
      updateProfile,
      setHomeWidgets,
      seedInitialContent,
    }),
    [
      authReady,
      user,
      profile,
      privateData,
      membership,
      staffRole,
      isAdmin,
      language,
      theme,
      largeText,
      route,
      accounts,
      cards,
      transactions,
      alerts,
      news,
      notifications,
      childAccounts,
      childHasMkkCodeMap,
      mkkCodeRecord,
      mkkCodeLoaded,
      isLocked,
      savedCodeHint,
      lastChildHint,
      childSession,
      codeSession,
      logoutCodeSession,
      unreadNotifCount,
      totalMkpBalance,
      authError,
      bootstrapError,
      retryBootstrap,
      toast,
      showToast,
      signIn,
      signOutUser,
      saveMkkCode,
      lockWithMkkCode,
      unlockWithMkkCode,
      loginWithSavedMkkCode,
      forgetSavedCodeHint,
      syncChildToServer,
      loginChild,
      setChildMkkCode,
      logoutChild,
      updatePreferences,
      updateProfile,
      setHomeWidgets,
      seedInitialContent,
    ],
  );

  return <MkkContext.Provider value={value}>{children}</MkkContext.Provider>;
};

export function useMkk() {
  const ctx = useContext(MkkContext);
  if (!ctx) throw new Error('useMkk must be used inside MkkProvider');
  return ctx;
}
