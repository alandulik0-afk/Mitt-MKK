import React, { useEffect, useState } from 'react';
import { Baby, CarFront, Database, IdCard, KeyRound, Lock, LogOut, Server, Settings, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { ApkDownloadContent } from '../components/ApkDownloadModal';
import { MkkCodeSetupModal } from '../components/MkkCodeSetupModal';
import {
  collection,
  deleteDoc,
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
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useMkk } from '../context/MkkContext';
import { getTranslations } from '../i18n';
import { randomDigits } from '../services/mkpService';
import { LICENSE_LABELS } from '../utils/licenses';
import { formatPhoneDisplay, isValidPhone, normalizePhone } from '../utils/phone';
import type { Business, DriverLicenseRecord, LanguageCode, LicenseType, UserPublic, UserSession } from '../types';

export const ProfileScreen: React.FC = () => {
  const {
    user,
    profile,
    privateData,
    accounts,
    mkkCodeRecord,
    lockWithMkkCode,
    setRoute,
    updateProfile,
    updatePreferences,
    signOutUser,
    showToast,
  } = useMkk();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [phone, setPhone] = useState(privateData?.phone || '');
  const [address, setAddress] = useState(privateData?.address || '');
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [showMkkCodeModal, setShowMkkCodeModal] = useState(false);
  const [licenseDoc, setLicenseDoc] = useState<DriverLicenseRecord | null>(null);
  const [licenseType, setLicenseType] = useState<LicenseType>('none');
  const [birthYear, setBirthYear] = useState('1995');
  const [idCardActive, setIdCardActive] = useState(true);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setUsername(profile.username);
    }
    if (privateData) {
      setPhone(privateData.phone);
      setAddress(privateData.address);
    }
  }, [profile, privateData]);

  useEffect(() => {
    if (!user) return;
    const unsubSessions = onSnapshot(
      query(collection(db, 'userSessions'), where('ownerId', '==', user.uid), limit(10)),
      (snap) => setSessions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserSession, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'userSessions'),
    );
    const unsubLicense = onSnapshot(
      doc(db, 'driverLicenses', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as DriverLicenseRecord;
          setLicenseDoc(data);
          setLicenseType(data.licenseType);
          setBirthYear(String(data.birthYear || 1995));
          setIdCardActive(data.idCardActive);
        } else {
          setLicenseDoc(null);
        }
      },
      () => null,
    );
    return () => {
      unsubSessions();
      unsubLicense();
    };
  }, [user]);

  const handleSaveLicense = async () => {
    if (!user) return;
    const year = Math.max(1920, Math.min(2030, Math.floor(Number(birthYear) || 1995)));
    const idCardNumber = idCardActive ? licenseDoc?.idCardNumber || `ID-${randomDigits(6)}` : licenseDoc?.idCardNumber || '';
    const licenseNumber = licenseType !== 'none' ? licenseDoc?.licenseNumber || `KK-${randomDigits(6)}` : '';
    const fullName = (displayName || profile?.displayName || 'Medborgare').trim().slice(0, 80);

    try {
      const ref = doc(db, 'driverLicenses', user.uid);
      if (licenseDoc) {
        await updateDoc(ref, {
          fullName,
          birthYear: year,
          idCardNumber,
          idCardActive,
          licenseType,
          licenseNumber,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: user.uid,
          fullName,
          birthYear: year,
          idCardNumber,
          idCardActive,
          licenseType,
          licenseNumber,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Ditt Mitt MKK ID-kort & körkort sparades.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `driverLicenses/${user.uid}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanUser = username.trim().replace(/[^a-zA-Z0-9_.-]/g, '').toLowerCase();
    if (!displayName.trim() || cleanUser.length < 2) {
      showToast('Ange giltigt namn och användarnamn.', 'error');
      return;
    }
    if (!isValidPhone(phone)) {
      showToast('Telefonnummer är obligatoriskt för Swish (8–15 siffror).', 'error');
      return;
    }

    try {
      const newKey = normalizePhone(phone);
      const oldKey = normalizePhone(privateData?.phone || '');
      const personalAccount = accounts.find((a) => a.accountType === 'personal') ?? accounts[0];
      if (personalAccount) {
        const targetRef = doc(db, 'swishDirectory', newKey);
        const targetSnap = await getDoc(targetRef);
        if (targetSnap.exists() && targetSnap.data().ownerId !== user.uid) {
          showToast('Det telefonnumret används redan av ett annat konto.', 'error');
          return;
        }
        if (targetSnap.exists()) {
          await updateDoc(targetRef, {
            displayName: displayName.trim().slice(0, 80),
            username: cleanUser,
            accountId: personalAccount.id,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(targetRef, {
            ownerId: user.uid,
            displayName: displayName.trim().slice(0, 80),
            username: cleanUser,
            accountId: personalAccount.id,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (oldKey && oldKey !== newKey && isValidPhone(oldKey)) {
          await deleteDoc(doc(db, 'swishDirectory', oldKey)).catch(() => null);
        }
      }

      await updateProfile({ displayName: displayName.trim(), username: cleanUser });
      await updatePreferences({ phone: formatPhoneDisplay(newKey), address: address.trim() });
    } catch {
      showToast('Kunde inte spara profilen just nu. Kontrollera behörighet och försök igen.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
          <UserCheck className="w-6 h-6 text-sky-400" />
          MKK ID
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Gemensamt konto för MKK Android och externa MKK-tjänster. MKK-nummer: {profile?.mkkNumber || '—'}
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-slate-500">Visningsnamn</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Användarnamn</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Telefonnummer (obligatoriskt för Swish)</label>
            <input
              type="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="070-123 45 67"
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Adress</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5 pt-2">
          <button type="submit" className="min-h-[42px] px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold">
            Spara profil
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Logga ut
          </button>
        </div>
      </form>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold">MKK-kod &amp; Familj</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {mkkCodeRecord
            ? 'Din personliga MKK-kod är aktiv och kan användas för att snabbt låsa upp Mitt MKK.'
            : 'Skapa en MKK-kod för att snabbt kunna logga in och låsa upp Mitt MKK.'}
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setShowMkkCodeModal(true)}
            className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            {mkkCodeRecord ? 'Byt MKK-kod' : 'Skapa MKK-kod'}
          </button>
          {mkkCodeRecord && (
            <button
              type="button"
              onClick={lockWithMkkCode}
              className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-2"
            >
              <Lock className="w-4 h-4" />
              Lås Mitt MKK
            </button>
          )}
          <button
            type="button"
            onClick={() => setRoute('family')}
            className="min-h-[40px] px-4 rounded-xl border border-sky-500/40 text-sky-600 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-2"
          >
            <Baby className="w-4 h-4" />
            Barn &amp; ungdom
          </button>
        </div>
      </div>

      {showMkkCodeModal && (
        <MkkCodeSetupModal
          title={mkkCodeRecord ? 'Byt din MKK-kod' : 'Skapa din MKK-kod'}
          onClose={() => setShowMkkCodeModal(false)}
        />
      )}

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
              <IdCard className="w-4 h-4 text-sky-400" />
              Mitt ID-kort &amp; Körkort (simulering)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Skapa ditt eget digitala Mitt MKK ID-kort och registrera körkort eller förarbevis (t.ex. B-körkort, AM, A-traktor eller moped klass 2).
            </p>
          </div>
          {licenseDoc?.idCardActive && licenseDoc.idCardNumber && (
            <span className="font-mono text-[11px] text-sky-500 shrink-0">{licenseDoc.idCardNumber}</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-slate-500">Födelseår</label>
            <input
              type="number"
              min={1920}
              max={2030}
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500 inline-flex items-center gap-1">
              <CarFront className="w-3.5 h-3.5" />
              Körkort / förarbevis
            </label>
            <select
              value={licenseType}
              onChange={(e) => setLicenseType(e.target.value as LicenseType)}
              className="w-full mt-1 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 text-sm"
            >
              {(Object.keys(LICENSE_LABELS) as LicenseType[]).map((k) => (
                <option key={k} value={k}>
                  {LICENSE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={idCardActive}
              onChange={(e) => setIdCardActive(e.target.checked)}
              className="rounded border-slate-400"
            />
            Aktivera mitt digitala Mitt MKK ID-kort
          </label>
          <button
            type="button"
            onClick={() => void handleSaveLicense()}
            className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
          >
            Spara ID &amp; körkort
          </button>
        </div>

        {licenseDoc && licenseDoc.licenseType !== 'none' && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs">
            <span className="font-semibold">{LICENSE_LABELS[licenseDoc.licenseType]}</span>
            <span className="font-mono text-sky-500">{licenseDoc.licenseNumber}</span>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold">Aktiva sessioner</h2>
        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-medium">{s.deviceLabel}</div>
                <div className="text-xs text-slate-500">{s.platform} · {s.status}</div>
              </div>
              {s.status === 'active' && (
                <button
                  type="button"
                  onClick={() =>
                    void updateDoc(doc(db, 'userSessions', s.id), {
                      status: 'revoked',
                      updatedAt: serverTimestamp(),
                    })
                      .then(() => showToast('Sessionen återkallades.', 'info'))
                      .catch(() => showToast('Kunde inte återkalla sessionen.', 'error'))
                  }
                  className="text-xs text-red-500 hover:underline"
                >
                  Återkalla
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const SettingsScreen: React.FC = () => {
  const { user, privateData, language, theme, largeText, updatePreferences, signOutUser, showToast } = useMkk();
  const t = getTranslations(language);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDeleteProfileData = async () => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'userPrivate', user.uid));
      await deleteDoc(doc(db, 'users', user.uid));
      await signOutUser();
      showToast('Kontoprofilen raderades.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}`);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
        <Settings className="w-6 h-6 text-sky-400" />
        {t.settings.title}
      </h1>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t.settings.language}</span>
          <div className="flex gap-1.5">
            {([
              { code: 'sv', label: 'Svenska' },
              { code: 'pl', label: 'Polski' },
              { code: 'en', label: 'English' },
            ] as { code: LanguageCode; label: string }[]).map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => void updatePreferences({ language: l.code })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                  language === l.code
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-[#070d1e] text-slate-600 dark:text-slate-300'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t.settings.theme}</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void updatePreferences({ theme: 'dark' })}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold ${
                theme === 'dark' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-[#070d1e]'
              }`}
            >
              {t.settings.dark}
            </button>
            <button
              type="button"
              onClick={() => void updatePreferences({ theme: 'light' })}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold ${
                theme === 'light' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-[#070d1e]'
              }`}
            >
              {t.settings.light}
            </button>
          </div>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t.settings.notifications}</span>
          <button
            type="button"
            onClick={() => void updatePreferences({ notificationsEnabled: !privateData?.notificationsEnabled })}
            className="min-h-[36px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            {privateData?.notificationsEnabled ? 'På' : 'Av'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t.settings.accessibility}</span>
          <button
            type="button"
            onClick={() => void updatePreferences({ largeText: !largeText })}
            className="min-h-[36px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            {largeText ? 'På' : 'Av'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t.settings.privacy}</span>
          <button
            type="button"
            onClick={() => void updatePreferences({ privacyDiscoverable: !privateData?.privacyDiscoverable })}
            className="min-h-[36px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            {privateData?.privacyDiscoverable ? 'Synlig' : 'Dold'}
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5">
        <ApkDownloadContent />
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            {t.signOut}
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[42px] px-4 rounded-xl text-red-500 border border-red-500/40 text-sm font-medium inline-flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              {t.settings.deleteAccount}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleDeleteProfileData()}
              className="min-h-[42px] px-4 rounded-xl bg-red-600 text-white text-sm font-semibold"
            >
              Bekräfta radering
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminScreen: React.FC = () => {
  const { isAdmin, seedInitialContent, showToast } = useMkk();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [health, setHealth] = useState<{ ok?: boolean; activeReplayGuardCount?: number; bridgeSecretFromEnv?: boolean } | null>(null);
  const [bridgeSpec, setBridgeSpec] = useState<{ protocol?: string; authHeader?: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    void getDocs(query(collection(db, 'users'), limit(50)))
      .then((s) => setUsers(s.docs.map((d) => d.data() as UserPublic)))
      .catch(() => null);
    void getDocs(query(collection(db, 'businesses'), limit(50)))
      .then((s) => setBusinesses(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }))))
      .catch(() => null);
    void fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => null);
    void fetch('/api/mkk/bridge/spec').then((r) => r.json()).then(setBridgeSpec).catch(() => null);
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-6 text-sm text-slate-500">
        Åtkomst nekad. Administratörsbehörighet krävs.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight inline-flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-sky-400" />
            Administratörspanel
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Central hantering av användare, företag, grunddata och gemensamt API.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void seedInitialContent()}
          className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 self-start"
        >
          <Database className="w-4 h-4" />
          Initiera grunddata (News/Store/Alert)
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500">Registrerade MKK ID</div>
          <div className="font-display font-bold text-3xl tabular-nums mt-1">{users.length}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500">Företag</div>
          <div className="font-display font-bold text-3xl tabular-nums mt-1">{businesses.length}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500">Backend &amp; NFC</div>
          <div className="font-display font-bold text-xl mt-1">
            {health?.ok ? 'Ansluten' : 'Kontrollerar...'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Aktiva replay-skydd: {health?.activeReplayGuardCount ?? 0}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
          <Server className="w-4 h-4 text-sky-400" />
          Delat API för extern integration (MKK Minecraft)
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Protokoll: <span className="font-mono">{bridgeSpec?.protocol || 'MKK-MKP-Bridge-1.0'}</span>. Den externa servern signerar anrop med HMAC-SHA256 och <span className="font-mono">MKK_BRIDGE_SECRET</span> via miljövariabel på servern.
        </p>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold">Användare</h2>
        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {users.map((u) => (
            <div key={u.uid} className="py-3 flex items-center justify-between gap-3 text-sm">
              <div>
                <div className="font-medium">{u.displayName} (@{u.username})</div>
                <div className="text-xs text-slate-500 font-mono">{u.mkkNumber} · {u.membershipTier}</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void updateDoc(doc(db, 'users', u.uid), {
                    suspended: !u.suspended,
                    updatedAt: serverTimestamp(),
                  })
                    .then(() => showToast('Användarstatus uppdaterad.', 'success'))
                    .catch(() => showToast('Kunde inte uppdatera användarstatus.', 'error'))
                }
                className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {u.suspended ? 'Återaktivera' : 'Stäng av'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
