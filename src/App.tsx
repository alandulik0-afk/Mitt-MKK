import React from 'react';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { ChildModeView } from './components/ChildModeView';
import { CodeSessionView } from './components/CodeSessionView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MkkCodeSetupModal } from './components/MkkCodeSetupModal';
import { MkkLogo } from './components/MkkLogo';
import { PhoneOnboarding } from './components/PhoneOnboarding';
import { MkkProvider, useMkk } from './context/MkkContext';
import { AlertScreen, NewsScreen } from './screens/AlertNewsScreens';
import { BankScreen } from './screens/BankScreen';
import { BusinessScreen } from './screens/BusinessScreen';
import { ChatScreen } from './screens/ChatScreen';
import { InsuranceScreen, PoliceScreen, TaxScreen } from './screens/CivicScreens';
import { Emergency112Screen } from './screens/Emergency112Screen';
import { FamilyScreen } from './screens/FamilyScreen';
import { HomeScreen } from './screens/HomeScreen';
import { JobsScreen } from './screens/JobsScreen';
import { CalendarScreen, MembershipScreen, NotificationsScreen } from './screens/MembershipCalendarScreens';
import { NfcScreen } from './screens/NfcScreen';
import { AdminScreen, ProfileScreen, SettingsScreen } from './screens/ProfileSettingsAdminScreens';
import { StoreScreen } from './screens/StoreScreen';
import { SwishScreen } from './screens/SwishScreen';

const MkkRouter: React.FC = () => {
  const {
    authReady,
    user,
    privateData,
    route,
    childSession,
    codeSession,
    isLocked,
    mkkCodeLoaded,
    mkkCodeRecord,
    bootstrapError,
    retryBootstrap,
    signOutUser,
  } = useMkk();

  // Child/youth mobile view authenticated with in-memory Bearer token.
  if (childSession) {
    return <ChildModeView />;
  }

  // Direct email + MKK-kod session authenticated with in-memory Bearer token (no Google login required).
  if (codeSession && !user) {
    return <CodeSessionView />;
  }

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col items-center justify-center gap-4">
        <MkkLogo size={52} />
        <div className="text-sm text-slate-400">Laddar Mitt MKK...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (!privateData) {
    if (bootstrapError) {
      return (
        <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-[#0b1326] border border-slate-800 p-6 space-y-4 text-center">
            <div className="flex justify-center">
              <MkkLogo size={48} />
            </div>
            <h1 className="font-display text-lg font-semibold">Kunde inte hämta ditt Mitt MKK ID</h1>
            <p className="text-xs text-slate-400 break-words">{bootstrapError}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={retryBootstrap}
                className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold"
              >
                Försök igen
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="min-h-[40px] px-4 rounded-xl border border-slate-700 text-slate-200 hover:bg-slate-800 text-sm font-medium"
              >
                Logga ut
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh bg-[#050914] text-slate-50 flex flex-col items-center justify-center gap-4">
        <MkkLogo size={52} />
        <div className="text-sm text-slate-400">Hämtar ditt Mitt MKK ID...</div>
      </div>
    );
  }

  if (isLocked && mkkCodeRecord) {
    return <AuthGate initialMode="mkkCode" />;
  }

  if (!privateData.phone || privateData.phone.trim().length < 8) {
    return <PhoneOnboarding />;
  }

  const renderScreen = () => {
    switch (route) {
      case 'home':
        return <HomeScreen />;
      case 'bank':
        return <BankScreen initialTab="accounts" />;
      case 'marsvinspay':
        return <BankScreen initialTab="cards" />;
      case 'nfc':
        return <NfcScreen />;
      case 'swish':
        return <SwishScreen />;
      case 'business':
        return <BusinessScreen />;
      case 'police':
        return <PoliceScreen />;
      case 'emergency112':
        return <Emergency112Screen />;
      case 'tax':
        return <TaxScreen />;
      case 'insurance':
        return <InsuranceScreen />;
      case 'jobs':
        return <JobsScreen />;
      case 'alert':
        return <AlertScreen />;
      case 'news':
        return <NewsScreen />;
      case 'store':
        return <StoreScreen />;
      case 'chat':
        return <ChatScreen />;
      case 'membership':
        return <MembershipScreen />;
      case 'calendar':
        return <CalendarScreen />;
      case 'notifications':
        return <NotificationsScreen />;
      case 'profile':
        return <ProfileScreen />;
      case 'family':
        return <FamilyScreen />;
      case 'settings':
        return <SettingsScreen />;
      case 'admin':
        return <AdminScreen />;
      default:
        return <HomeScreen />;
    }
  };

  return (
    <>
      <AppShell>{renderScreen()}</AppShell>
      {mkkCodeLoaded && !mkkCodeRecord && <MkkCodeSetupModal />}
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <MkkProvider>
        <MkkRouter />
      </MkkProvider>
    </ErrorBoundary>
  );
}
