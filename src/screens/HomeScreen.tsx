import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Baby,
  Building2,
  ChevronRight,
  Eye,
  EyeOff,
  Search,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  SmartphoneNfc,
  Send,
  Landmark,
  Shield,
  Scale,
  FileCheck2,
  ShoppingBag,
  Newspaper,
  ShieldAlert,
  Calendar,
  IdCard,
  MessageSquare,
  Siren,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { formatMkp, getTranslations } from '../i18n';
import {
  DEFAULT_HOME_WIDGETS,
  GENERATED_IMAGES,
  type AppRoute,
  type HomeWidgetId,
} from '../types';
import { MkkLogo } from '../components/MkkLogo';
import { LICENSE_SHORT } from '../utils/licenses';

const QUICK_LINKS: { route: AppRoute; icon: React.ComponentType<{ className?: string }> }[] = [
  { route: 'bank', icon: Landmark },
  { route: 'marsvinspay', icon: SmartphoneNfc },
  { route: 'swish', icon: Send },
  { route: 'business', icon: Building2 },
  { route: 'police', icon: Shield },
  { route: 'emergency112', icon: Siren },
  { route: 'tax', icon: Scale },
  { route: 'insurance', icon: FileCheck2 },
  { route: 'store', icon: ShoppingBag },
  { route: 'news', icon: Newspaper },
  { route: 'alert', icon: ShieldAlert },
  { route: 'chat', icon: MessageSquare },
  { route: 'membership', icon: IdCard },
  { route: 'calendar', icon: Calendar },
  { route: 'family', icon: Baby },
];

export const HomeScreen: React.FC = () => {
  const {
    profile,
    privateData,
    language,
    totalMkpBalance,
    accounts,
    cards,
    transactions,
    alerts,
    news,
    notifications,
    childAccounts,
    setRoute,
    setHomeWidgets,
    isAdmin,
    user,
  } = useMkk();

  const t = getTranslations(language);
  const [search, setSearch] = useState('');
  const [customizing, setCustomizing] = useState(false);

  const widgets = useMemo<HomeWidgetId[]>(() => {
    const saved = privateData?.homeWidgets;
    if (Array.isArray(saved) && saved.length > 0) return saved as HomeWidgetId[];
    return DEFAULT_HOME_WIDGETS;
  }, [privateData?.homeWidgets]);

  const queryText = search.trim().toLowerCase();

  const filteredQuick = useMemo(() => {
    if (!queryText) return QUICK_LINKS;
    return QUICK_LINKS.filter((q) => t.apps[q.route].toLowerCase().includes(queryText));
  }, [queryText, t]);

  const filteredTx = useMemo(() => {
    const base = transactions.slice(0, 6);
    if (!queryText) return base;
    return transactions
      .filter(
        (tx) =>
          tx.toLabel.toLowerCase().includes(queryText) ||
          tx.fromLabel.toLowerCase().includes(queryText) ||
          tx.reference.toLowerCase().includes(queryText) ||
          tx.note.toLowerCase().includes(queryText),
      )
      .slice(0, 6);
  }, [transactions, queryText]);

  const filteredNews = useMemo(() => {
    const published = news.filter((n) => n.published);
    if (!queryText) return published.slice(0, 3);
    return published
      .filter((n) => n.title.toLowerCase().includes(queryText) || n.summary.toLowerCase().includes(queryText))
      .slice(0, 3);
  }, [news, queryText]);

  const activeAlerts = alerts.filter((a) => a.active);
  const recentMessages = notifications.slice(0, 4);

  const toggleWidget = async (id: HomeWidgetId) => {
    const exists = widgets.includes(id);
    const next = exists ? widgets.filter((w) => w !== id) : [...widgets, id];
    if (next.length === 0) return;
    await setHomeWidgets(next);
  };

  const moveWidget = async (id: HomeWidgetId, dir: -1 | 1) => {
    const idx = widgets.indexOf(id);
    if (idx === -1) return;
    const target = idx + dir;
    if (target < 0 || target >= widgets.length) return;
    const next = [...widgets];
    [next[idx], next[target]] = [next[target], next[idx]];
    await setHomeWidgets(next);
  };

  const renderWidget = (id: HomeWidgetId) => {
    switch (id) {
      case 'balance':
        return (
          <section
            key="balance"
            className="relative overflow-hidden rounded-3xl bg-[#0b1326] border border-slate-800 text-white p-6"
          >
            <img
              src={GENERATED_IMAGES.bankHero}
              alt="Marsvinspay bakgrund"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
            />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-sky-300">
                  {t.mkpBalance} · {accounts.length} {accounts.length === 1 ? 'konto' : 'konton'}
                </span>
                <div className="font-display font-bold text-4xl lg:text-5xl tracking-tight tabular-nums">
                  {formatMkp(totalMkpBalance)}
                </div>
                <p className="text-xs text-slate-300">
                  {cards.filter((c) => c.status === 'active').length} aktiva kort · {profile?.mkkNumber || 'MKK ID'}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setRoute('swish')}
                  className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  Swisha MKP
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('nfc')}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <SmartphoneNfc className="w-4 h-4" />
                  NFC-betalning
                </button>
              </div>
            </div>
          </section>
        );

      case 'alerts':
        if (activeAlerts.length === 0) return null;
        return (
          <section
            key="alerts"
            className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <ShieldAlert
                className={`w-5 h-5 mt-0.5 shrink-0 ${
                  activeAlerts[0].priority === 'critical' || activeAlerts[0].priority === 'high'
                    ? 'text-red-500'
                    : 'text-sky-500'
                }`}
              />
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  MKK Alert · {activeAlerts[0].priority === 'critical' ? 'Kritisk' : activeAlerts[0].priority === 'high' ? 'Hög' : 'Info'}
                </div>
                <div className="text-sm font-semibold truncate">{activeAlerts[0].title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{activeAlerts[0].message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRoute('alert')}
              className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-blue-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
            >
              Öppna
            </button>
          </section>
        );

      case 'quickApps':
        return (
          <section key="quickApps" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">{t.quickAccess}</h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setRoute('admin')}
                  className="text-xs font-medium text-blue-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  {t.apps.admin}
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {filteredQuick.map(({ route: r, icon: Icon }) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoute(r)}
                  className="min-h-[80px] p-3 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 flex flex-col items-center justify-center gap-2 transition-colors text-center"
                >
                  <Icon className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-tight truncate max-w-full">
                    {t.apps[r]}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );

      case 'transactions':
        return (
          <section
            key="transactions"
            className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/80">
              <h2 className="font-display text-base font-semibold">{t.recentTransactions}</h2>
              <button
                type="button"
                onClick={() => setRoute('marsvinspay')}
                className="text-xs font-medium text-blue-600 dark:text-sky-400 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Visa alla <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {filteredTx.length === 0 ? (
              <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                Inga transaktioner registrerade ännu. Gör en insättning eller överföring i Banken.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {filteredTx.map((tx) => {
                  const outgoing = tx.fromOwnerId === user?.uid && tx.channel !== 'deposit';
                  return (
                    <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            outgoing
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              : 'bg-blue-50 dark:bg-sky-950/60 text-blue-600 dark:text-sky-400'
                          }`}
                        >
                          {outgoing ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">
                            {outgoing ? tx.toLabel : tx.fromLabel}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {tx.channel.toUpperCase()} · {tx.reference}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                          outgoing ? 'text-slate-900 dark:text-slate-100' : 'text-blue-600 dark:text-sky-400'
                        }`}
                      >
                        {outgoing ? '−' : '+'}
                        {formatMkp(tx.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'news':
        return (
          <section key="news" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">{t.latestNews}</h2>
              <button
                type="button"
                onClick={() => setRoute('news')}
                className="text-xs font-medium text-blue-600 dark:text-sky-400 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Läs mer <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {filteredNews.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500 dark:text-slate-400">
                Inga publicerade nyheter ännu.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {filteredNews.map((article) => (
                  <button
                    key={article.id}
                    type="button"
                    onClick={() => setRoute('news')}
                    className="text-left rounded-2xl overflow-hidden bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 transition-colors flex flex-col"
                  >
                    {article.imageUrl && (
                      <img
                        src={article.imageUrl}
                        alt={article.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover bg-slate-900"
                      />
                    )}
                    <div className="p-4 space-y-1.5 flex-1">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {article.category} · {article.authorName}
                      </div>
                      <h3 className="text-sm font-semibold leading-snug line-clamp-2">{article.title}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{article.summary}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        );

      case 'messages':
        return (
          <section
            key="messages"
            className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/80">
              <h2 className="font-display text-base font-semibold">{t.recentMessages}</h2>
              <button
                type="button"
                onClick={() => setRoute('notifications')}
                className="text-xs font-medium text-blue-600 dark:text-sky-400 whitespace-nowrap"
              >
                Alla notiser
              </button>
            </div>
            {recentMessages.length === 0 ? (
              <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                Inga nya meddelanden eller notiser.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {recentMessages.map((n) => (
                  <div key={n.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{n.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{n.body}</div>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {n.read ? 'Läst' : 'Ny'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'overview':
        return (
          <section
            key="overview"
            className="rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 p-5"
          >
            <h2 className="font-display text-base font-semibold mb-3">{t.personalOverview}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Bankkonton</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{accounts.length}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">MKP-kort</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{cards.length}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Transaktioner</div>
                <div className="text-xl font-semibold tabular-nums mt-0.5">{transactions.length}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Medlemsnivå</div>
                <div className="text-xl font-semibold capitalize mt-0.5">
                  {profile?.membershipTier || 'standard'}
                </div>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {/* Welcome header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="hidden sm:block">
            <MkkLogo size={42} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.welcome}</p>
            <h1 className="font-display text-2xl font-bold tracking-tight truncate">
              {profile?.displayName || 'Medborgare'}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCustomizing((v) => !v)}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0b1326] text-xs font-medium inline-flex items-center justify-center gap-2 hover:border-blue-500/60 transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <SlidersHorizontal className="w-4 h-4" />
          {customizing ? t.done : t.customizeHome}
        </button>
      </div>

      {/* Global Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-white dark:bg-[#0b1326] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-blue-500 transition-colors"
        />
      </div>

      {/* Widget Customization Panel */}
      {customizing && (
        <div className="rounded-2xl bg-white dark:bg-[#0b1326] border border-blue-500/40 p-4 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Välj vilka sektioner som visas på din startsida och ändra ordning.
          </p>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {DEFAULT_HOME_WIDGETS.map((id) => {
              const active = widgets.includes(id);
              return (
                <div key={id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{t.widgets[id]}</span>
                  <div className="flex items-center gap-1.5">
                    {active && (
                      <>
                        <button
                          type="button"
                          onClick={() => void moveWidget(id, -1)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="Flytta upp"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveWidget(id, 1)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="Flytta ner"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void toggleWidget(id)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      {active ? 'Synlig' : 'Dold'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Parent view: linked children on Home screen */}
      {childAccounts.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#0b1326] border border-sky-500/30 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold inline-flex items-center gap-2">
              <Baby className="w-5 h-5 text-sky-400" />
              Dina barn i Mitt MKK
            </h2>
            <button
              type="button"
              onClick={() => setRoute('family')}
              className="text-xs font-medium text-blue-600 dark:text-sky-400 hover:underline whitespace-nowrap"
            >
              Hantera
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {childAccounts.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => setRoute('family')}
                className="text-left rounded-xl bg-slate-50 dark:bg-[#070d1e] border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 p-3.5 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate">{child.displayName}</span>
                  <span className="font-display font-bold text-sm tabular-nums text-blue-600 dark:text-sky-400">
                    {formatMkp(child.balance)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Kort •••• {child.cardLast4 || '0000'} · {child.childCode}
                  {child.idCardActive !== false && child.idCardNumber ? ' · ID-kort' : ''}
                  {child.licenseType && child.licenseType !== 'none' ? ` · ${LICENSE_SHORT[child.licenseType]}` : ''}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Render user-ordered widgets */}
      <div className="space-y-5">{widgets.map((id) => renderWidget(id))}</div>
    </div>
  );
};
