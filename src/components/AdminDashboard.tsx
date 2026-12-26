import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, BookOpen, CheckCircle2, Copy, Eye, EyeOff, Gamepad2, Heart, KeyRound, Lock, Megaphone, MessageSquarePlus, Pencil, Play, Plus, RefreshCw, Rocket, Settings, ShieldAlert, Sparkles, Ticket, Trash2, Users, Wallet, XCircle } from 'lucide-react';
import type { AdsenseConfig, Game, Lang, PublicConfig, SponsorAd, SponsorPlacement, SupportTicket, User, WelcomeAdConfig } from '../types';
import { ApiError, apiFetch } from '../lib/api';
import { EditGameModal, GameContentModal } from './AdminGameModals';
import { SponsorAdBanner, WelcomeAdModal } from './AdsAndWelcomeModal';
import { AdminLettersManager } from './AdminLettersManager';
import { AdminInviteCodesPanel, AdminRevenuePanel, AdminSiteStatusPanel, AdminSuggestionsPanel, AdminSupportLinkPanel } from './AdminAccessPanels';

interface AdminDashboardProps {
  lang: Lang;
  user: User | null;
  publicConfig: PublicConfig;
  onRefreshAll: () => Promise<void>;
  onOpenAuth: () => void;
  onTestGame?: (game: Game) => void;
}

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalGames: number;
  freeGames: number;
  paidGames: number;
  totalPurchases: number;
  totalRevenueSar: number;
  totalRooms: number;
  activeRooms: number;
  totalSessions: number;
  openTickets: number;
}

export function AdminDashboard({
  lang,
  user,
  publicConfig,
  onRefreshAll,
  onOpenAuth,
  onTestGame,
}: AdminDashboardProps) {
  const [bootstrapPasscode, setBootstrapPasscode] = useState('');
  const [bootstrapError, setBootstrapError] = useState('');
  const [tab, setTab] = useState<'overview' | 'site-access' | 'invite-codes' | 'suggestions' | 'games' | 'letters' | 'users' | 'rooms' | 'revenue' | 'support-link' | 'ads' | 'tickets' | 'settings'>('overview');

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [userSearch, setUserSearch] = useState('');
  const [rooms, setRooms] = useState<Array<Record<string, unknown>>>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Support link replaces legacy payment gateway tab (managed in AdminSupportLinkPanel)

  // New Game Form & Edit/Content Modals
  const [showAddGame, setShowAddGame] = useState(false);
  const [addGameError, setAddGameError] = useState('');
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [contentGame, setContentGame] = useState<Game | null>(null);
  const [newGame, setNewGame] = useState({
    titleAr: '',
    titleEn: '',
    descriptionAr: '',
    descriptionEn: '',
    rulesAr: '',
    rulesEn: '',
    coverImage: '',
    gameUrl: '',
    priceSar: 0,
    minPlayers: 2,
    maxPlayers: 10,
    roundDurationSec: 60,
    integrationType: 'external_signed_iframe',
    integrationVerified: true,
    isPublished: true,
    isFreeDefault: true,
    displayOrder: 7,
  });

  // Ads & Free Games Management State
  const [allGamesFreeState, setAllGamesFreeState] = useState<boolean>(publicConfig.allGamesFree ?? true);
  const [adsGamesStats, setAdsGamesStats] = useState<{ totalGames: number; freeGamesCount: number }>({
    totalGames: 0,
    freeGamesCount: 0,
  });
  const [adsenseForm, setAdsenseForm] = useState<AdsenseConfig>({
    enabled: publicConfig.adsense?.enabled || false,
    clientId: publicConfig.adsense?.clientId || '',
    homeTopSlot: publicConfig.adsense?.homeTopSlot || '',
    homeBottomSlot: publicConfig.adsense?.homeBottomSlot || '',
    roomSlot: publicConfig.adsense?.roomSlot || '',
  });
  const [welcomeAdForm, setWelcomeAdForm] = useState<WelcomeAdConfig>({
    enabled: publicConfig.welcomeAd?.enabled || false,
    titleAr: publicConfig.welcomeAd?.titleAr || '',
    titleEn: publicConfig.welcomeAd?.titleEn || '',
    bodyAr: publicConfig.welcomeAd?.bodyAr || '',
    bodyEn: publicConfig.welcomeAd?.bodyEn || '',
    imageUrl: publicConfig.welcomeAd?.imageUrl || '',
    ctaTextAr: publicConfig.welcomeAd?.ctaTextAr || '',
    ctaTextEn: publicConfig.welcomeAd?.ctaTextEn || '',
    ctaUrl: publicConfig.welcomeAd?.ctaUrl || '',
    displayFrequency: publicConfig.welcomeAd?.displayFrequency || 'once_per_session',
  });
  const [adsTxtUrl, setAdsTxtUrl] = useState('');
  const [copiedAdsTxt, setCopiedAdsTxt] = useState(false);
  const [adsMsg, setAdsMsg] = useState('');
  const [adsErr, setAdsErr] = useState('');
  const [previewWelcomeAd, setPreviewWelcomeAd] = useState(false);
  const [gameVersionMsg, setGameVersionMsg] = useState('');
  const [refreshingGameId, setRefreshingGameId] = useState<string | null>(null);

  const emptySponsorDraft = (): SponsorAd => ({
    id: `sponsor_${Date.now()}`,
    enabled: true,
    sponsorTagAr: '',
    sponsorTagEn: '',
    titleAr: '',
    titleEn: '',
    bodyAr: '',
    bodyEn: '',
    imageUrl: '',
    ctaTextAr: '',
    ctaTextEn: '',
    ctaUrl: '',
    placements: ['hero_top'],
    displayFrequency: 'once_per_session',
    dealPriceSar: 0,
  });

  const [sponsorAds, setSponsorAds] = useState<SponsorAd[]>(publicConfig.sponsorAds || []);
  const [sponsorForm, setSponsorForm] = useState<SponsorAd>(emptySponsorDraft);
  const [editingSponsorId, setEditingSponsorId] = useState<string | null>(null);
  const [previewSponsorPopup, setPreviewSponsorPopup] = useState<SponsorAd | null>(null);

  // Settings
  const [customLogoUrl, setCustomLogoUrl] = useState(publicConfig.customLogoUrl || '');
  const [defaultFreeGameIds, setDefaultFreeGameIds] = useState<string[]>(
    publicConfig.freeGameIds && publicConfig.freeGameIds.length > 0
      ? publicConfig.freeGameIds
      : [publicConfig.defaultFreeGameId || 'zamo-words']
  );
  const [settingsSaved, setSettingsSaved] = useState('');

  const loadTab = useCallback(async () => {
    if (!user?.isAdmin) return;
    try {
      if (tab === 'overview') {
        const res = await apiFetch<{ stats: AdminStats; auditLogs: Array<Record<string, unknown>> }>('/api/admin/overview');
        setStats(res.stats);
        setAuditLogs(res.auditLogs);
      } else if (tab === 'games' || tab === 'users' || tab === 'settings') {
        const gRes = await apiFetch<{ games: Game[] }>('/api/admin/games');
        setGames(gRes.games);
        if (tab === 'settings') {
          setDefaultFreeGameIds(
            gRes.games.filter((g) => g.is_free_default === 1).map((g) => g.id)
          );
        }
        if (tab === 'users') {
          const uRes = await apiFetch<{ users: Array<Record<string, unknown>> }>(
            `/api/admin/users?q=${encodeURIComponent(userSearch)}`
          );
          setUsers(uRes.users);
        }
      } else if (tab === 'rooms') {
        const rRes = await apiFetch<{ rooms: Array<Record<string, unknown>> }>('/api/admin/rooms');
        setRooms(rRes.rooms);
      } else if (tab === 'ads') {
        const aRes = await apiFetch<{
          allGamesFree: boolean;
          totalGames: number;
          freeGamesCount: number;
          adsense: AdsenseConfig;
          welcomeAd: WelcomeAdConfig;
          sponsorAds?: SponsorAd[];
          adsTxtUrl: string;
        }>('/api/admin/ads');
        setAllGamesFreeState(aRes.allGamesFree);
        setAdsGamesStats({ totalGames: aRes.totalGames, freeGamesCount: aRes.freeGamesCount });
        setAdsenseForm(aRes.adsense);
        setWelcomeAdForm(aRes.welcomeAd);
        setSponsorAds(aRes.sponsorAds || []);
        setAdsTxtUrl(aRes.adsTxtUrl);
      } else if (tab === 'tickets') {
        const tRes = await apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets');
        setTickets(tRes.tickets);
      }
    } catch {
      // Ignore
    }
  }, [tab, user?.isAdmin, userSearch]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  // First-Run Owner Claim Gate
  if (!publicConfig.hasOwnerAccount) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'تفعيل حساب مالك المنصة الأول' : 'Claim First Platform Owner Access'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'لم يتم تعيين مالك للمنصة بعد. سجّل الدخول بحسابك ثم فعّل صلاحيات المالك لمرة واحدة.'
                : 'No platform owner is assigned yet. Sign in and claim owner access once; this setup locks permanently afterward.'}
            </p>
          </div>

          {bootstrapError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-600 dark:text-rose-300">
              {bootstrapError}
            </div>
          )}

          {!user ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
            >
              {lang === 'ar' ? 'تسجيل الدخول أو إنشاء حساب المالك' : 'Sign In or Register Owner Account'}
            </button>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBootstrapError('');
                try {
                  await apiFetch('/api/admin/bootstrap', {
                    method: 'POST',
                    body: JSON.stringify({ passcode: bootstrapPasscode }),
                  });
                  await onRefreshAll();
                } catch (err) {
                  if (err instanceof ApiError) setBootstrapError(err.code);
                }
              }}
              className="space-y-4"
            >
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'ar' ? 'الحساب الحالي:' : 'Signed in as:'} <span className="font-bold">{user.email}</span>
              </div>
              <input
                type="password"
                value={bootstrapPasscode}
                onChange={(e) => setBootstrapPasscode(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'رمز التفعيل (إذا تم ضبط ADMIN_BOOTSTRAP_PASSCODE)'
                    : 'Passcode (if ADMIN_BOOTSTRAP_PASSCODE is set)'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
              <button
                type="submit"
                className="w-full py-3 rounded-xl text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد ملكية المنصة' : 'Claim Owner Console'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (!user || !user.isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {lang === 'ar' ? 'دخول مقيّد للإدارة فقط' : 'Admin Access Restricted'}
        </h1>
        <p className="text-sm text-slate-500">
          {lang === 'ar' ? 'لا تملك صلاحيات الوصول إلى لوحة تحكم المالك.' : 'Your account does not have owner permissions.'}
        </p>
      </div>
    );
  }

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddGameError('');
    try {
      await apiFetch('/api/admin/games', {
        method: 'POST',
        body: JSON.stringify(newGame),
      });
      setShowAddGame(false);
      setNewGame({
        titleAr: '',
        titleEn: '',
        descriptionAr: '',
        descriptionEn: '',
        rulesAr: '',
        rulesEn: '',
        coverImage: '',
        gameUrl: '',
        priceSar: 0,
        minPlayers: 2,
        maxPlayers: 10,
        roundDurationSec: 60,
        integrationType: 'external_signed_iframe',
        integrationVerified: true,
        isPublished: true,
        isFreeDefault: true,
        displayOrder: 7,
      });
      await loadTab();
      await onRefreshAll();
    } catch (err) {
      if (err instanceof ApiError) {
        setAddGameError(
          err.code === 'INVALID_GAME_DATA'
            ? lang === 'ar'
              ? 'تأكد من كتابة اسم اللعبة ورابط صحيح (يبدأ بـ https:// أو /).'
              : 'Enter game title and valid URL (starting with https:// or /).'
            : err.code
        );
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'لوحة تحكم مالك ZAMO' : 'ZAMO Owner Console'}
          </h1>
          <p className="text-xs text-slate-500">{user.email}</p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(
            [
              ['overview', BarChart3, lang === 'ar' ? 'الإحصائيات' : 'Overview'],
              ['site-access', Rocket, lang === 'ar' ? 'حالة الموقع والإطلاق' : 'Site & Launch'],
              ['invite-codes', KeyRound, lang === 'ar' ? 'الأكواد والدعوات' : 'Invite Codes'],
              ['suggestions', MessageSquarePlus, lang === 'ar' ? 'الاقتراحات' : 'Suggestions'],
              ['games', Gamepad2, lang === 'ar' ? 'الألعاب' : 'Games'],
              ['letters', BookOpen, lang === 'ar' ? 'أسئلة حروف ZAMO' : 'Letters Bank'],
              ['users', Users, lang === 'ar' ? 'المستخدمون' : 'Users'],
              ['rooms', Lock, lang === 'ar' ? 'الغرف' : 'Rooms'],
              ['revenue', Wallet, lang === 'ar' ? 'الإيرادات' : 'Revenue'],
              ['support-link', Heart, lang === 'ar' ? 'رابط الدعم' : 'Support Link'],
              ['ads', Megaphone, lang === 'ar' ? 'الإعلانات وقوقل' : 'Ads & AdSense'],
              ['tickets', Ticket, lang === 'ar' ? 'الدعم' : 'Tickets'],
              ['settings', Settings, lang === 'ar' ? 'الإعدادات' : 'Settings'],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              [lang === 'ar' ? 'إجمالي المستخدمين' : 'Total Users', stats.totalUsers],
              [lang === 'ar' ? 'المستخدمون النشطون' : 'Active Users', stats.activeUsers],
              [lang === 'ar' ? 'إجمالي الألعاب' : 'Total Games', `${stats.totalGames} (${stats.freeGames}/${stats.paidGames})`],
              [lang === 'ar' ? 'عمليات الشراء' : 'Paid Orders', stats.totalPurchases],
              [lang === 'ar' ? 'إجمالي الإيرادات' : 'Total Revenue', `${stats.totalRevenueSar} SAR`],
              [lang === 'ar' ? 'الغرف المنشأة' : 'Rooms Created', `${stats.totalRooms} (${stats.activeRooms} active)`],
              [lang === 'ar' ? 'جلسات اللعب' : 'Game Sessions', stats.totalSessions],
              [lang === 'ar' ? 'تذاكر مفتوحة' : 'Open Tickets', stats.openTickets],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
              >
                <div className="text-xs text-slate-500">{label}</div>
                <div className="font-mono-tabular text-xl font-extrabold text-slate-900 dark:text-white">{val}</div>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'سجل الأحداث الإدارية والأمنية' : 'Security & Admin Audit Log'}
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {auditLogs.map((log) => (
                <div key={String(log.id)} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                    {String(log.action)} · {String(log.target_type)}:{String(log.target_id)}
                  </span>
                  <span className="font-mono-tabular text-slate-400">
                    {new Date(String(log.created_at)).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* LETTERS QUESTION BANK */}
      {tab === 'letters' && <AdminLettersManager lang={lang} />}

      {/* GAMES MANAGEMENT */}
      {tab === 'games' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'إدارة الألعاب المركزية' : 'Central Games Management'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddGame(!showAddGame)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إضافة لعبة جديدة' : 'Add New Game'}</span>
            </button>
          </div>

          {showAddGame && (
            <form
              onSubmit={handleCreateGame}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              {addGameError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-600 dark:text-rose-300">
                  {addGameError}
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3.5">
                <input
                  type="text"
                  required
                  placeholder={lang === 'ar' ? 'اسم اللعبة بالعربي (مطلوب)' : 'Arabic Title (required)'}
                  value={newGame.titleAr}
                  onChange={(e) => setNewGame({ ...newGame, titleAr: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  type="text"
                  placeholder={lang === 'ar' ? 'اسم اللعبة بالإنجليزي (اختياري)' : 'English Title (optional)'}
                  value={newGame.titleEn}
                  onChange={(e) => setNewGame({ ...newGame, titleEn: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  type="text"
                  placeholder={lang === 'ar' ? 'الوصف بالعربي' : 'Arabic Description'}
                  value={newGame.descriptionAr}
                  onChange={(e) => setNewGame({ ...newGame, descriptionAr: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  type="text"
                  placeholder={lang === 'ar' ? 'الوصف بالإنجليزي (اختياري)' : 'English Description (optional)'}
                  value={newGame.descriptionEn}
                  onChange={(e) => setNewGame({ ...newGame, descriptionEn: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <textarea
                  rows={2}
                  placeholder={lang === 'ar' ? 'قواعد اللعب بالعربي' : 'Game Rules (AR)'}
                  value={newGame.rulesAr}
                  onChange={(e) => setNewGame({ ...newGame, rulesAr: e.target.value })}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <textarea
                  rows={2}
                  placeholder={lang === 'ar' ? 'قواعد اللعب بالإنجليزي (اختياري)' : 'Game Rules (EN, optional)'}
                  value={newGame.rulesEn}
                  onChange={(e) => setNewGame({ ...newGame, rulesEn: e.target.value })}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  placeholder={lang === 'ar' ? 'رابط صورة الغلاف (https://... أو اتركه لصورة افتراضية)' : 'Cover Image URL (optional)'}
                  value={newGame.coverImage}
                  onChange={(e) => setNewGame({ ...newGame, coverImage: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder={lang === 'ar' ? 'رابط تشغيل اللعبة الخارجية (https://...)' : 'External Game URL (https://...)'}
                  value={newGame.gameUrl}
                  onChange={(e) => setNewGame({ ...newGame, gameUrl: e.target.value })}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{lang === 'ar' ? 'السعر (ر.س)' : 'Price SAR'}</label>
                  <input
                    type="number"
                    min={0}
                    value={newGame.priceSar}
                    onChange={(e) => setNewGame({ ...newGame, priceSar: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{lang === 'ar' ? 'أقل لاعبين' : 'Min Players'}</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={newGame.minPlayers}
                    onChange={(e) => setNewGame({ ...newGame, minPlayers: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{lang === 'ar' ? 'أقصى لاعبين' : 'Max Players'}</label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={newGame.maxPlayers}
                    onChange={(e) => setNewGame({ ...newGame, maxPlayers: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{lang === 'ar' ? 'مدة الجولة (ث)' : 'Round Sec'}</label>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={newGame.roundDurationSec}
                    onChange={(e) => setNewGame({ ...newGame, roundDurationSec: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">{lang === 'ar' ? 'ترتيب العرض' : 'Order'}</label>
                  <input
                    type="number"
                    value={newGame.displayOrder}
                    onChange={(e) => setNewGame({ ...newGame, displayOrder: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                <div className="font-bold">
                  {lang === 'ar' ? 'طريقة ربط لعبة خارجية في ZAMO:' : 'How External Game Integration Works:'}
                </div>
                <p className="leading-relaxed opacity-90">
                  {lang === 'ar'
                    ? '1) أدخل رابط لعبتك الخارجية (https://...). 2) عند بدء الغرفة تفتح اللعبة داخل إطار آمن مع إرسال ?zamo_token=...&room=... في الرابط. 3) يمكن للعبتك التحقق من التوكن عبر POST /api/integration/verify-token.'
                    : '1) Enter your external HTTPS game URL. 2) ZAMO launches it inside a signed iframe with ?zamo_token=...&room=.... 3) Your game server can verify the player via POST /api/integration/verify-token.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGame.integrationVerified}
                    onChange={(e) => setNewGame({ ...newGame, integrationVerified: e.target.checked })}
                  />
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    {lang === 'ar' ? 'تفعيل التشغيل الفوري بالرابط الخارجي' : 'Enable Immediate External Launch'}
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGame.isPublished}
                    onChange={(e) => setNewGame({ ...newGame, isPublished: e.target.checked })}
                  />
                  <span>{lang === 'ar' ? 'ظاهرة في المتجر' : 'Visible in Store'}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGame.isFreeDefault}
                    onChange={(e) => setNewGame({ ...newGame, isFreeDefault: e.target.checked })}
                  />
                  <span>{lang === 'ar' ? 'تعيين كلعبة مجانية' : 'Make Free Game'}</span>
                </label>
                <button type="submit" className="ms-auto px-5 py-2.5 rounded-xl font-bold text-white bg-violet-600 cursor-pointer">
                  {lang === 'ar' ? 'حفظ ونشر اللعبة' : 'Save Game'}
                </button>
              </div>
            </form>
          )}

          {gameVersionMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {gameVersionMsg}
            </div>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'اللعبة' : 'Game'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'السعر' : 'Price'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'اللعب / الشراء' : 'Plays / Sales'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {games.map((g) => (
                  <tr key={g.id}>
                    <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                      {lang === 'ar' ? g.title_ar : g.title_en}
                      {g.is_free_default === 1 && (
                        <span className="ms-2 text-xs text-sky-500">
                          ({lang === 'ar' ? 'مجانية' : 'Free Default'})
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 font-mono-tabular">{g.price_sar} SAR</td>
                    <td className="p-3.5 font-mono-tabular">
                      {g.play_count} / {g.purchase_count}
                    </td>
                    <td className="p-3.5">
                      {g.is_archived ? (
                        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          {lang === 'ar' ? 'مؤرشفة' : 'Archived'}
                        </span>
                      ) : g.is_published ? (
                        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                          {lang === 'ar' ? 'ظاهرة' : 'Visible'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                          {lang === 'ar' ? 'مخفية' : 'Hidden'}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 flex flex-wrap gap-2">
                      {onTestGame && (
                        <button
                          type="button"
                          onClick={() => onTestGame(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'تجربة' : 'Test'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingGame(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setContentGame(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>
                          {lang === 'ar' ? 'الكلمات والأسئلة' : 'Words & Qs'}
                          {typeof g.content_count === 'number' ? ` (${g.content_count})` : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/games/${g.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isPublished: !g.is_published }),
                          });
                          await loadTab();
                          await onRefreshAll();
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          g.is_published
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {g.is_published ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>
                          {g.is_published
                            ? lang === 'ar'
                              ? 'إخفاء اللعبة'
                              : 'Hide Game'
                            : lang === 'ar'
                              ? 'إظهار اللعبة'
                              : 'Show Game'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={refreshingGameId === g.id}
                        onClick={async () => {
                          setRefreshingGameId(g.id);
                          setGameVersionMsg('');
                          try {
                            const res = await apiFetch<{ ok: boolean; versionBump: number }>(
                              `/api/admin/games/${g.id}/refresh-version`,
                              { method: 'POST' }
                            );
                            await loadTab();
                            await onRefreshAll();
                            setGameVersionMsg(
                              lang === 'ar'
                                ? `تم تحديث "${g.title_ar}" إلى آخر إصدار (v${res.versionBump}) — سيظهر آخر تحديث فوراً دون تغيير الرابط.`
                                : `Refreshed "${g.title_en}" to latest version (v${res.versionBump}).`
                            );
                          } finally {
                            setRefreshingGameId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3 h-3 ${refreshingGameId === g.id ? 'animate-spin' : ''}`} />
                        <span>
                          {lang === 'ar'
                            ? `تحديث الموقع (v${g.version_bump || 1})`
                            : `Refresh Site (v${g.version_bump || 1})`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/games/${g.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isFreeDefault: g.is_free_default !== 1 }),
                          });
                          await loadTab();
                          await onRefreshAll();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                          g.is_free_default === 1
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                            : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {g.is_free_default === 1
                          ? lang === 'ar'
                            ? 'إلغاء المجانية'
                            : 'Remove Free'
                          : lang === 'ar'
                            ? 'تعيين كمجانية'
                            : 'Make Free'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editingGame && (
            <EditGameModal
              lang={lang}
              game={editingGame}
              onClose={() => setEditingGame(null)}
              onSaved={async () => {
                await loadTab();
                await onRefreshAll();
              }}
            />
          )}

          {contentGame && (
            <GameContentModal
              lang={lang}
              game={contentGame}
              onClose={() => setContentGame(null)}
              onChanged={async () => {
                await loadTab();
              }}
            />
          )}
        </div>
      )}

      {/* USERS MANAGEMENT */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث بالاسم أو البريد...' : 'Search by name or email...'}
              className="flex-1 max-w-md px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
            />
            <button type="button" onClick={loadTab} className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 text-white cursor-pointer">
              {lang === 'ar' ? 'بحث' : 'Search'}
            </button>
          </div>

          <div className="space-y-3">
            {users.map((u) => {
              const uid = String(u.id);
              const owned = (u.ownedGames || []) as Array<{ game_id: string; title_ar: string; title_en: string }>;
              return (
                <div
                  key={uid}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {String(u.display_name)} · <span className="text-xs font-normal text-slate-500">{String(u.email)}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {lang === 'ar' ? 'الألعاب المملوكة:' : 'Owned:'}{' '}
                      {owned.map((og) => (lang === 'ar' ? og.title_ar : og.title_en)).join(' · ') || '—'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      onChange={async (e) => {
                        if (!e.target.value) return;
                        await apiFetch(`/api/admin/users/${uid}/grant-game`, {
                          method: 'POST',
                          body: JSON.stringify({ gameId: e.target.value }),
                        });
                        e.target.value = '';
                        await loadTab();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <option value="">{lang === 'ar' ? '+ منح لعبة يدوياً' : '+ Grant Game'}</option>
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>
                          {lang === 'ar' ? g.title_ar : g.title_en}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={async () => {
                        const next = u.status === 'active' ? 'suspended' : 'active';
                        await apiFetch(`/api/admin/users/${uid}/suspend`, {
                          method: 'POST',
                          body: JSON.stringify({ status: next, reason: 'Policy enforcement' }),
                        });
                        await loadTab();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        u.status === 'active'
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600'
                      }`}
                    >
                      {u.status === 'active'
                        ? lang === 'ar'
                          ? 'إيقاف الحساب'
                          : 'Suspend'
                        : lang === 'ar'
                          ? 'تفعيل الحساب'
                          : 'Activate'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ROOMS MONITOR */}
      {tab === 'rooms' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-start">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3.5 text-start">{lang === 'ar' ? 'الغرفة' : 'Room'}</th>
                <th className="p-3.5 text-start">{lang === 'ar' ? 'اللعبة' : 'Game'}</th>
                <th className="p-3.5 text-start">{lang === 'ar' ? 'اللاعبون' : 'Players'}</th>
                <th className="p-3.5 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="p-3.5 text-start">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rooms.map((r) => (
                <tr key={String(r.id)}>
                  <td className="p-3.5 font-semibold">
                    {String(r.name)} ({String(r.invite_code)})
                  </td>
                  <td className="p-3.5">{lang === 'ar' ? String(r.game_title_ar) : String(r.game_title_en)}</td>
                  <td className="p-3.5 font-mono-tabular">
                    {String(r.player_count)}/{String(r.max_players)}
                  </td>
                  <td className="p-3.5">{String(r.status)}</td>
                  <td className="p-3.5">
                    {r.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/rooms/${String(r.id)}/close`, { method: 'POST' });
                          await loadTab();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-600 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إغلاق' : 'Close'}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* REVENUE (replaces legacy sales) */}
      {tab === 'revenue' && (
        <AdminRevenuePanel lang={lang} onChanged={onRefreshAll} />
      )}

      {/* SUPPORT LINK (replaces legacy payment gateway & bank transfer) */}
      {tab === 'support-link' && (
        <AdminSupportLinkPanel lang={lang} onChanged={onRefreshAll} />
      )}

      {/* ADS & GOOGLE ADSENSE MONETIZATION */}
      {tab === 'ads' && (
        <div className="space-y-6">
          {adsMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {adsMsg}
            </div>
          )}
          {adsErr && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {adsErr}
            </div>
          )}

          {/* Free Games Global Mode */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-500" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? 'مجانية جميع الألعاب بالكامل' : 'All Games Completely Free'}
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? `الوضع الحالي: ${allGamesFreeState ? 'مفعّل — جميع الألعاب مجانية للعب وإنشاء الغرف بدون شراء' : 'مخصص حسب سعر كل لعبة'} (${adsGamesStats.freeGamesCount}/${adsGamesStats.totalGames} مجانية)`
                  : `Current mode: ${allGamesFreeState ? 'Active — All games free to host & play' : 'Per-game pricing'} (${adsGamesStats.freeGamesCount}/${adsGamesStats.totalGames} free)`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setAdsMsg('');
                  setAdsErr('');
                  await apiFetch('/api/admin/ads', {
                    method: 'PATCH',
                    body: JSON.stringify({ makeAllGamesFree: true }),
                  });
                  setAdsMsg(lang === 'ar' ? 'تم جعل جميع الألعاب مجانية بالكامل (0 ر.س).' : 'All games are now completely free.');
                  await loadTab();
                  await onRefreshAll();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{lang === 'ar' ? 'جعل جميع الألعاب مجانية الآن' : 'Make All Games Free Now'}</span>
              </button>
            </div>
          </div>

          {/* Direct Sponsor & Coffee Shop / Store Ads Manager */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-amber-500" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'ar'
                      ? 'إعلانات الرعاة والمقاهي والمتاجر (بمقابل مباشر)'
                      : 'Direct Sponsor & Venue Ads (Multi-Placement)'}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {lang === 'ar'
                    ? 'إذا أراد صاحب مقهى أو متجر الإعلان عندك بمقابل مادي، أضف إعلانه هنا واختر مكان أو عدة أماكن للظهور (أول ما يفتح القائمة الرئيسية، أو بانر دائم فوق «منصة ألعاب خاصة»، أو داخل الرئيسية والغرف).'
                    : 'Add direct paid sponsorships (cafes, brands, tournaments) and choose one or multiple placement slots across Home and Rooms.'}
                </p>
              </div>
              {editingSponsorId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSponsorId(null);
                    setSponsorForm(emptySponsorDraft());
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer self-start whitespace-nowrap"
                >
                  {lang === 'ar' ? '+ إعلان راعي جديد' : '+ New Sponsor Ad'}
                </button>
              )}
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              {/* Sponsor Form */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAdsMsg('');
                  setAdsErr('');
                  if (!sponsorForm.titleAr.trim() && !sponsorForm.titleEn.trim() && !sponsorForm.bodyAr.trim()) {
                    setAdsErr(lang === 'ar' ? 'أدخل عنوان الإعلان أو نص العرض أولاً.' : 'Enter an ad title or message.');
                    return;
                  }
                  if (sponsorForm.placements.length === 0) {
                    setAdsErr(lang === 'ar' ? 'اختر مكان ظهور واحد على الأقل.' : 'Select at least one placement.');
                    return;
                  }
                  const itemToSave: SponsorAd = {
                    ...sponsorForm,
                    id: editingSponsorId || sponsorForm.id || `sponsor_${Date.now()}`,
                    updatedAt: new Date().toISOString(),
                  };
                  const nextList = editingSponsorId
                    ? sponsorAds.map((a) => (a.id === editingSponsorId ? itemToSave : a))
                    : [itemToSave, ...sponsorAds];

                  try {
                    await apiFetch('/api/admin/ads', {
                      method: 'PATCH',
                      body: JSON.stringify({ sponsorAds: nextList }),
                    });
                    setSponsorAds(nextList);
                    setEditingSponsorId(null);
                    setSponsorForm(emptySponsorDraft());
                    setAdsMsg(
                      itemToSave.dealPriceSar && itemToSave.dealPriceSar > 0
                        ? lang === 'ar'
                          ? 'تم حفظ إعلان الراعي وإضافة قيمته تلقائياً إلى قسم «الإيرادات».'
                          : 'Sponsor ad saved and its value was recorded automatically in Revenue.'
                        : lang === 'ar'
                          ? 'تم حفظ إعلان الراعي وتحديث أماكن الظهور المختارة بنجاح.'
                          : 'Sponsor ad saved and placements updated.'
                    );
                    await onRefreshAll();
                  } catch (err) {
                    if (err instanceof ApiError) {
                      setAdsErr(
                        err.code === 'INVALID_WELCOME_AD_IMAGE_URL' || err.code === 'INVALID_WELCOME_AD_CTA_URL'
                          ? lang === 'ar'
                            ? 'تأكد من إدخال رابط صحيح يبدأ بـ https:// أو /'
                            : 'Enter valid URLs starting with https:// or /'
                          : err.code
                      );
                    }
                  }
                }}
                className="lg:col-span-7 space-y-4 p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingSponsorId
                      ? lang === 'ar'
                        ? 'تعديل إعلان الراعي'
                        : 'Edit Sponsor Ad'
                      : lang === 'ar'
                        ? 'إضافة إعلان راعي / كوفي جديد'
                        : 'Add New Sponsor / Venue Ad'}
                  </span>
                  <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sponsorForm.enabled}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, enabled: e.target.checked })}
                    />
                    <span className={sponsorForm.enabled ? 'text-emerald-500' : 'text-slate-400'}>
                      {sponsorForm.enabled ? (lang === 'ar' ? 'مفعّل' : 'Active') : lang === 'ar' ? 'متوقف' : 'Paused'}
                    </span>
                  </label>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'اسم الراعي / الشارة (عربي)' : 'Sponsor Tag (AR)'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.sponsorTagAr}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, sponsorTagAr: e.target.value })}
                      placeholder={lang === 'ar' ? 'راعي رسمي · كوفي سدرة' : 'Official Sponsor'}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'الشارة بالإنجليزي (اختياري)' : 'Sponsor Tag (EN)'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.sponsorTagEn}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, sponsorTagEn: e.target.value })}
                      placeholder="Sponsored · Cafe"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'قيمة الإعلان ر.س (يُحفظ تلقائياً في الإيرادات)' : 'Ad Value SAR (Auto-saved to Revenue)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={sponsorForm.dealPriceSar ?? 0}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, dealPriceSar: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'عنوان الإعلان (عربي)' : 'Ad Headline (AR)'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.titleAr}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, titleAr: e.target.value })}
                      placeholder={lang === 'ar' ? 'قهوتك علينا في كوفي ... خصم 20% للاعبي ZAMO' : 'Title AR'}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'عنوان الإعلان (إنجليزي - اختياري)' : 'Ad Headline (EN)'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.titleEn}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, titleEn: e.target.value })}
                      placeholder="20% off for ZAMO players!"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'تفاصيل العرض أو العنوان (عربي)' : 'Offer / Venue Details (AR)'}
                    </label>
                    <textarea
                      rows={2}
                      value={sponsorForm.bodyAr}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, bodyAr: e.target.value })}
                      placeholder={lang === 'ar' ? 'الرياض - حي الملقا · جلسات خاصة ومشروبات مختصة' : 'Details AR'}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'تفاصيل بالإنجليزي (اختياري)' : 'Details (EN)'}
                    </label>
                    <textarea
                      rows={2}
                      value={sponsorForm.bodyEn}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, bodyEn: e.target.value })}
                      placeholder="Optional English summary..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'رابط شعار أو صورة الكوفي' : 'Logo / Image URL'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.imageUrl}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, imageUrl: e.target.value })}
                      placeholder="https://... or /assets/..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'نص الزر (عربي)' : 'Button Text (AR)'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.ctaTextAr}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, ctaTextAr: e.target.value })}
                      placeholder={lang === 'ar' ? 'موقع الكوفي / اطلب الآن' : 'Visit Sponsor'}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'رابط الكوفي أو الخريطة' : 'Destination URL'}
                    </label>
                    <input
                      type="text"
                      value={sponsorForm.ctaUrl}
                      onChange={(e) => setSponsorForm({ ...sponsorForm, ctaUrl: e.target.value })}
                      placeholder="https://maps.app.goo.gl/..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                    />
                  </div>
                </div>

                {/* Multi-placement checkboxes */}
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {lang === 'ar' ? 'أماكن ظهور الإعلان (اختر خياراً أو أكثر):' : 'Display Placements (Select one or more):'}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {(
                      [
                        [
                          'hero_top',
                          lang === 'ar'
                            ? 'دائم أعلى الرئيسية (فوق «منصة ألعاب خاصة» مباشرة)'
                            : 'Permanent Top of Home (Above Private Games Eyebrow)',
                        ],
                        [
                          'home_popup',
                          lang === 'ar'
                            ? 'أول ما يفتح القائمة الرئيسية (نافذة منبثقة)'
                            : 'Opening Popup on Home Launch',
                        ],
                        [
                          'home_mid',
                          lang === 'ar'
                            ? 'دائم داخل الرئيسية (تحت قسم ألعابنا)'
                            : 'Permanent Home Mid (Below Our Games)',
                        ],
                        [
                          'home_bottom',
                          lang === 'ar'
                            ? 'دائم أسفل الرئيسية (قبل التذييل)'
                            : 'Permanent Home Bottom (Above Footer)',
                        ],
                        [
                          'room_lobby',
                          lang === 'ar'
                            ? 'دائم داخل غرف اللعب والانتظار'
                            : 'Permanent Inside Game Rooms',
                        ],
                      ] as Array<[SponsorPlacement, string]>
                    ).map(([key, label]) => {
                      const checked = sponsorForm.placements.includes(key);
                      return (
                        <label
                          key={key}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...sponsorForm.placements, key]
                                : sponsorForm.placements.filter((p) => p !== key);
                              setSponsorForm({ ...sponsorForm, placements: next });
                            }}
                            className="mt-0.5"
                          />
                          <span className="leading-snug">{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {sponsorForm.placements.includes('home_popup') && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {lang === 'ar' ? 'تكرار ظهور النافذة المنبثقة' : 'Popup Frequency'}
                    </label>
                    <select
                      value={sponsorForm.displayFrequency}
                      onChange={(e) =>
                        setSponsorForm({
                          ...sponsorForm,
                          displayFrequency: e.target.value === 'every_visit' ? 'every_visit' : 'once_per_session',
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <option value="once_per_session">
                        {lang === 'ar' ? 'مرة واحدة في كل جلسة تصفح (موصى به)' : 'Once per session (Recommended)'}
                      </option>
                      <option value="every_visit">
                        {lang === 'ar' ? 'في كل مرة يفتح فيها الصفحة الرئيسية' : 'Every time Home opens'}
                      </option>
                    </select>
                  </div>
                )}

                {(sponsorForm.titleAr || sponsorForm.bodyAr || sponsorForm.imageUrl) && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold text-slate-500">
                      {lang === 'ar' ? 'معاينة شكل البانر داخل الموقع:' : 'Live Banner Preview:'}
                    </div>
                    <SponsorAdBanner lang={lang} ad={sponsorForm} variant="hero_top" />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                  >
                    {editingSponsorId
                      ? lang === 'ar'
                        ? 'حفظ تعديلات الراعي'
                        : 'Save Sponsor Changes'
                      : lang === 'ar'
                        ? 'إضافة ونشر إعلان الراعي'
                        : 'Save & Publish Sponsor Ad'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSponsorPopup(sponsorForm)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'معاينة كنافذة منبثقة' : 'Preview as Popup'}</span>
                  </button>
                </div>
              </form>

              {/* Saved Sponsor Ads List */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {lang === 'ar'
                      ? `إعلانات الرعاة المضافة (${sponsorAds.length})`
                      : `Active & Saved Sponsors (${sponsorAds.length})`}
                  </h3>
                </div>

                {sponsorAds.length === 0 ? (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'لا توجد إعلانات رعاة حالياً. أضف أول راعي (كوفي أو متجر) واختر أماكن ظهوره من النموذج.'
                      : 'No sponsor ads yet. Add your first cafe or brand sponsorship using the form.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sponsorAds.map((ad) => {
                      const placementLabels: Record<SponsorPlacement, string> = {
                        hero_top: lang === 'ar' ? 'فوق منصة ألعاب خاصة' : 'Hero Top',
                        home_popup: lang === 'ar' ? 'منبثقة بالرئيسية' : 'Home Popup',
                        home_mid: lang === 'ar' ? 'وسط الرئيسية' : 'Home Mid',
                        home_bottom: lang === 'ar' ? 'أسفل الرئيسية' : 'Home Bottom',
                        room_lobby: lang === 'ar' ? 'داخل الغرف' : 'Room Lobby',
                      };
                      return (
                        <div
                          key={ad.id}
                          className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                                {ad.sponsorTagAr || ad.sponsorTagEn || (lang === 'ar' ? 'إعلان راعٍ' : 'Sponsor')}
                                {ad.dealPriceSar ? ` · ${ad.dealPriceSar} SAR` : ''}
                              </div>
                              <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                                {ad.titleAr || ad.titleEn || '—'}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                ad.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {ad.enabled ? (lang === 'ar' ? 'مفعّل' : 'Active') : lang === 'ar' ? 'متوقف' : 'Paused'}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ad.placements.map((p) => placementLabels[p]).join(' · ') || '—'}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextList = sponsorAds.map((item) =>
                                  item.id === ad.id ? { ...item, enabled: !item.enabled } : item
                                );
                                await apiFetch('/api/admin/ads', {
                                  method: 'PATCH',
                                  body: JSON.stringify({ sponsorAds: nextList }),
                                });
                                setSponsorAds(nextList);
                                await onRefreshAll();
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer"
                            >
                              {ad.enabled ? (lang === 'ar' ? 'إيقاف' : 'Pause') : lang === 'ar' ? 'تفعيل' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSponsorId(ad.id);
                                setSponsorForm(ad);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextList = sponsorAds.filter((item) => item.id !== ad.id);
                                await apiFetch('/api/admin/ads', {
                                  method: 'PATCH',
                                  body: JSON.stringify({ sponsorAds: nextList }),
                                });
                                setSponsorAds(nextList);
                                if (editingSponsorId === ad.id) {
                                  setEditingSponsorId(null);
                                  setSponsorForm(emptySponsorDraft());
                                }
                                await onRefreshAll();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'حذف' : 'Delete'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Quick Home Opening Welcome Popup Ad (Legacy / Standalone Shortcut) */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdsMsg('');
                setAdsErr('');
                try {
                  await apiFetch('/api/admin/ads', {
                    method: 'PATCH',
                    body: JSON.stringify({ welcomeAd: welcomeAdForm }),
                  });
                  setAdsMsg(
                    lang === 'ar'
                      ? 'تم حفظ الإعلان الافتتاحي للقائمة الرئيسية بنجاح.'
                      : 'Home opening ad saved successfully.'
                  );
                  await loadTab();
                  await onRefreshAll();
                } catch (err) {
                  if (err instanceof ApiError) {
                    setAdsErr(
                      err.code === 'INVALID_WELCOME_AD_IMAGE_URL' || err.code === 'INVALID_WELCOME_AD_CTA_URL'
                        ? lang === 'ar'
                          ? 'تأكد من إدخال رابط صحيح يبدأ بـ https:// أو /'
                          : 'Enter valid URLs starting with https:// or /'
                        : err.code
                    );
                  }
                }
              }}
              className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? 'إعلان افتتاحي سريع (أول ما تفتح الرئيسية)' : 'Quick Home Opening Popup Ad'}
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={welcomeAdForm.enabled}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, enabled: e.target.checked })}
                  />
                  <span className={welcomeAdForm.enabled ? 'text-emerald-500' : 'text-slate-400'}>
                    {welcomeAdForm.enabled ? (lang === 'ar' ? 'مفعّل' : 'Enabled') : lang === 'ar' ? 'معطّل' : 'Disabled'}
                  </span>
                </label>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'خيار سريع لإعلان ترحيبي واحد عند فتح الرئيسية. لإعلانات المقاهي والرعاة المتعددة في أماكن مختلفة استخدم القسم أعلاه.'
                  : 'Quick single opening announcement modal. For multiple placement banners across Home & Rooms, use Direct Sponsor Ads above.'}
              </p>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'عنوان الإعلان (عربي)' : 'Ad Title (AR)'}
                  </label>
                  <input
                    type="text"
                    value={welcomeAdForm.titleAr}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, titleAr: e.target.value })}
                    placeholder={lang === 'ar' ? 'مثال: بطولة الويكند على ZAMO!' : 'Arabic title'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'عنوان الإعلان (إنجليزي)' : 'Ad Title (EN)'}
                  </label>
                  <input
                    type="text"
                    value={welcomeAdForm.titleEn}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, titleEn: e.target.value })}
                    placeholder="Weekend Tournament on ZAMO!"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'نص الإعلان (عربي)' : 'Ad Body (AR)'}
                  </label>
                  <textarea
                    rows={3}
                    value={welcomeAdForm.bodyAr}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, bodyAr: e.target.value })}
                    placeholder={lang === 'ar' ? 'اكتب تفاصيل العرض أو الإعلان هنا...' : 'Arabic body'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'نص الإعلان (إنجليزي)' : 'Ad Body (EN)'}
                  </label>
                  <textarea
                    rows={3}
                    value={welcomeAdForm.bodyEn}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, bodyEn: e.target.value })}
                    placeholder="Optional English ad message..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {lang === 'ar' ? 'رابط صورة الإعلان (اختياري)' : 'Banner Image URL (optional)'}
                </label>
                <input
                  type="text"
                  value={welcomeAdForm.imageUrl}
                  onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, imageUrl: e.target.value })}
                  placeholder="https://... or /assets/..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'نص زر الإجراء (عربي)' : 'CTA Button Text (AR)'}
                  </label>
                  <input
                    type="text"
                    value={welcomeAdForm.ctaTextAr}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, ctaTextAr: e.target.value })}
                    placeholder={lang === 'ar' ? 'اشترك الآن / تصفح العرض' : 'CTA Text AR'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'رابط الانتقال عند الضغط (اختياري)' : 'CTA Target Link (optional)'}
                  </label>
                  <input
                    type="text"
                    value={welcomeAdForm.ctaUrl}
                    onChange={(e) => setWelcomeAdForm({ ...welcomeAdForm, ctaUrl: e.target.value })}
                    placeholder="https://... or /#our-games"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {lang === 'ar' ? 'تكرار الظهور للزائر' : 'Display Frequency'}
                </label>
                <select
                  value={welcomeAdForm.displayFrequency}
                  onChange={(e) =>
                    setWelcomeAdForm({
                      ...welcomeAdForm,
                      displayFrequency: e.target.value === 'every_visit' ? 'every_visit' : 'once_per_session',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <option value="once_per_session">
                    {lang === 'ar' ? 'مرة واحدة في كل جلسة تصفح (موصى به)' : 'Once per browser session (Recommended)'}
                  </option>
                  <option value="every_visit">
                    {lang === 'ar' ? 'في كل مرة يفتح فيها الصفحة الرئيسية' : 'Every time the Home page opens'}
                  </option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  {lang === 'ar' ? 'حفظ الإعلان الافتتاحي' : 'Save Opening Ad'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewWelcomeAd(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'معاينة الإعلان الآن' : 'Preview Ad'}</span>
                </button>
              </div>
            </form>

            {/* Google AdSense Monetization Config */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdsMsg('');
                setAdsErr('');
                try {
                  await apiFetch('/api/admin/ads', {
                    method: 'PATCH',
                    body: JSON.stringify({ adsense: adsenseForm }),
                  });
                  setAdsMsg(
                    lang === 'ar'
                      ? 'تم حفظ إعدادات Google AdSense وتحديث ملف /ads.txt تلقائياً.'
                      : 'Google AdSense settings saved and /ads.txt updated.'
                  );
                  await loadTab();
                  await onRefreshAll();
                } catch (err) {
                  if (err instanceof ApiError) {
                    setAdsErr(
                      err.code === 'INVALID_ADSENSE_CLIENT_ID'
                        ? lang === 'ar'
                          ? 'صيغة معرف الناشر غير صحيحة — يجب أن تبدأ بـ ca-pub- متبوعة بأرقام.'
                          : 'Invalid Publisher ID — must start with ca-pub- followed by digits.'
                        : err.code
                    );
                  }
                }
              }}
              className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? 'أرباح إعلانات قوقل (Google AdSense)' : 'Google AdSense Monetization'}
                </h2>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adsenseForm.enabled}
                    onChange={(e) => setAdsenseForm({ ...adsenseForm, enabled: e.target.checked })}
                  />
                  <span className={adsenseForm.enabled ? 'text-emerald-500' : 'text-slate-400'}>
                    {adsenseForm.enabled ? (lang === 'ar' ? 'مفعّل' : 'Enabled') : lang === 'ar' ? 'معطّل' : 'Disabled'}
                  </span>
                </label>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'ar'
                  ? 'اربط حسابك في Google AdSense عبر إدخال معرف الناشر وأرقام الوحدات الإعلانية (Slot IDs). ستظهر إعلانات قوقل وتُحسب أرباحك مباشرة داخل حسابك في AdSense.'
                  : 'Connect your Google AdSense account using your Publisher ID and Ad Unit Slot IDs. Live ads and revenue accrue directly in your AdSense account.'}
              </p>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {lang === 'ar' ? 'معرف الناشر (Publisher Client ID)' : 'AdSense Publisher Client ID'}
                </label>
                <input
                  type="text"
                  value={adsenseForm.clientId}
                  onChange={(e) => setAdsenseForm({ ...adsenseForm, clientId: e.target.value.trim() })}
                  placeholder="ca-pub-1234567890123456"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'وحدة الرئيسية (وسط)' : 'Home Mid Slot ID'}
                  </label>
                  <input
                    type="text"
                    value={adsenseForm.homeTopSlot}
                    onChange={(e) => setAdsenseForm({ ...adsenseForm, homeTopSlot: e.target.value.trim() })}
                    placeholder="1234567890"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'وحدة الرئيسية (أسفل)' : 'Home Bottom Slot ID'}
                  </label>
                  <input
                    type="text"
                    value={adsenseForm.homeBottomSlot}
                    onChange={(e) => setAdsenseForm({ ...adsenseForm, homeBottomSlot: e.target.value.trim() })}
                    placeholder="2345678901"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {lang === 'ar' ? 'وحدة داخل الغرف' : 'In-Room Slot ID'}
                  </label>
                  <input
                    type="text"
                    value={adsenseForm.roomSlot}
                    onChange={(e) => setAdsenseForm({ ...adsenseForm, roomSlot: e.target.value.trim() })}
                    placeholder="3456789012"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  {lang === 'ar' ? 'ملف التحقق التلقائي ads.txt (مطلوب لقبول AdSense):' : 'Auto-served ads.txt verification URL:'}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={adsTxtUrl}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(adsTxtUrl);
                      setCopiedAdsTxt(true);
                      setTimeout(() => setCopiedAdsTxt(false), 1800);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                  >
                    {copiedAdsTxt ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'بمجرد حفظ معرف الناشر ca-pub-، يتم حقن كود AdSense تلقائياً في الموقع وتوليد سطر google.com في /ads.txt.'
                    : 'Saving your ca-pub ID automatically injects the AdSense script tag, account meta tag, and live /ads.txt entry.'}
                </p>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
              >
                {lang === 'ar' ? 'حفظ إعدادات Google AdSense' : 'Save AdSense Settings'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SUPPORT TICKETS */}
      {tab === 'tickets' && (
        <div className="space-y-3">
          {tickets.map((tkt) => (
            <TicketAdminRow key={tkt.id} lang={lang} ticket={tkt} onReplied={loadTab} />
          ))}
        </div>
      )}

      {/* SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/settings', {
              method: 'PATCH',
              body: JSON.stringify({ customLogoUrl, defaultFreeGameIds }),
            });
            await onRefreshAll();
            setSettingsSaved(lang === 'ar' ? 'تم حفظ الإعدادات والألعاب المجانية.' : 'Settings saved.');
          }}
          className="max-w-xl p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          {settingsSaved && <div className="text-xs text-emerald-500 font-semibold">{settingsSaved}</div>}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'رابط صورة شعار ZAMO المخصص (اتركه فارغاً للشعار النصي)' : 'Custom Logo URL (blank for text wordmark)'}
            </label>
            <input
              type="text"
              value={customLogoUrl}
              onChange={(e) => setCustomLogoUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar'
                ? 'الألعاب المجانية (يمكنك تحديد لعبة واحدة أو أكثر):'
                : 'Free Games (Select one or multiple games):'}
            </label>
            <div className="grid sm:grid-cols-2 gap-2">
              {games.map((g) => {
                const checked = defaultFreeGameIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                      checked
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setDefaultFreeGameIds([...defaultFreeGameIds, g.id]);
                        } else {
                          setDefaultFreeGameIds(defaultFreeGameIds.filter((id) => id !== g.id));
                        }
                      }}
                    />
                    <span>{lang === 'ar' ? g.title_ar : g.title_en}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 cursor-pointer">
            {lang === 'ar' ? 'حفظ إعدادات المنصة' : 'Save Platform Settings'}
          </button>
        </form>
      )}

      {previewWelcomeAd && (
        <WelcomeAdModal lang={lang} ad={welcomeAdForm} onClose={() => setPreviewWelcomeAd(false)} />
      )}

      {tab === 'site-access' && (
        <AdminSiteStatusPanel lang={lang} onChanged={onRefreshAll} />
      )}

      {tab === 'invite-codes' && (
        <AdminInviteCodesPanel lang={lang} />
      )}

      {tab === 'suggestions' && (
        <AdminSuggestionsPanel lang={lang} />
      )}

      {previewSponsorPopup && (
        <WelcomeAdModal lang={lang} ad={previewSponsorPopup} onClose={() => setPreviewSponsorPopup(null)} />
      )}
    </div>
  );
}

function TicketAdminRow({
  lang,
  ticket,
  onReplied,
}: {
  lang: Lang;
  ticket: SupportTicket;
  onReplied: () => Promise<void>;
}) {
  const [reply, setReply] = useState(ticket.admin_reply || '');
  const [status, setStatus] = useState<SupportTicket['status']>(ticket.status);

  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-slate-900 dark:text-white">
          {ticket.subject} · {ticket.email}
        </span>
        <span className="font-mono-tabular text-sky-500">{ticket.category}</span>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{ticket.description}</p>
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder={lang === 'ar' ? 'اكتب رد الإدارة...' : 'Admin reply...'}
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as SupportTicket['status'])}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
        >
          <option value="open">open</option>
          <option value="in_progress">in_progress</option>
          <option value="resolved">resolved</option>
          <option value="closed">closed</option>
        </select>
        <button
          type="button"
          onClick={async () => {
            await apiFetch(`/api/admin/tickets/${ticket.id}/reply`, {
              method: 'POST',
              body: JSON.stringify({ reply, status }),
            });
            await onReplied();
          }}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 cursor-pointer"
        >
          {lang === 'ar' ? 'إرسال الرد' : 'Reply'}
        </button>
      </div>
    </div>
  );
}
