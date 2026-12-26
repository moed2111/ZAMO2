import React, { useCallback, useEffect, useState } from 'react';
import type { AppView, Game, Lang, OrderRecord, OwnedGame, PublicConfig, RoomSnapshot, Theme, User } from './types';
import { apiFetch, setInMemorySessionToken } from './lib/api';
import { Navbar } from './components/Navbar';
import { LandingSections } from './components/LandingSections';
import { AuthModal } from './components/AuthModal';
import { ProfileView } from './components/ProfileView';
import { GameDetailsModal } from './components/GameDetailsModal';
import { StoreCheckoutModal } from './components/StoreCheckoutModal';
import { CreateRoomModal } from './components/CreateRoomModal';
import { RoomLobbyAndPlay } from './components/RoomLobbyAndPlay';
import { SupportPage } from './components/SupportPage';
import { AdminDashboard } from './components/AdminDashboard';
import { WelcomeAdModal } from './components/AdsAndWelcomeModal';
import { ZamoLettersDisplayView } from './components/games/ZamoLettersDisplayView';
import { SiteAccessGate } from './components/SiteAccessGate';
import { SuggestionsModal } from './components/SuggestionsModal';

const DEFAULT_CONFIG: PublicConfig = {
  customLogoUrl: '',
  defaultFreeGameId: 'zamo-words',
  paymentGateway: {
    configured: false,
    provider: 'moyasar',
    supportedMethods: ['mada', 'visa', 'mastercard', 'applepay'],
    publishableKey: null,
    webhookConfigured: false,
    missingSecrets: ['MOYASAR_SECRET_KEY', 'MOYASAR_PUBLISHABLE_KEY', 'MOYASAR_WEBHOOK_SECRET'],
  },
  hasOwnerAccount: false,
  emailDeliveryConfigured: false,
};

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [theme, setTheme] = useState<Theme>('dark');
  const [view, setView] = useState<AppView>('home');

  const [publicConfig, setPublicConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [games, setGames] = useState<Game[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [ownedGames, setOwnedGames] = useState<OwnedGame[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot' | 'reset' | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [detailsGame, setDetailsGame] = useState<Game | null>(null);
  const [checkoutGame, setCheckoutGame] = useState<Game | null>(null);
  const [hostModalGame, setHostModalGame] = useState<Game | null>(null);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [roomSeed, setRoomSeed] = useState<{ snapshot: RoomSnapshot; playerToken: string } | null>(null);
  const [displayParams, setDisplayParams] = useState<{ inviteCode: string; pairCode: string } | null>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const disp = p.get('display');
      if (!disp) return null;
      return {
        inviteCode: disp.toUpperCase(),
        pairCode: (p.get('pair') || '').toUpperCase(),
      };
    } catch {
      return null;
    }
  });
  const [toast, setToast] = useState<string>('');
  const [welcomeAdDismissed, setWelcomeAdDismissed] = useState<boolean>(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, me, gamesRes] = await Promise.all([
        apiFetch<PublicConfig>('/api/config/public'),
        apiFetch<{ user: User | null; sessionToken?: string; ownedGames: OwnedGame[]; orders: OrderRecord[] }>(
          '/api/auth/me'
        ),
        apiFetch<{ games: Game[] }>('/api/games'),
      ]);
      setPublicConfig(cfg);
      if (me.sessionToken) setInMemorySessionToken(me.sessionToken);
      setUser(me.user);
      setOwnedGames(me.ownedGames || []);
      setOrders(me.orders || []);
      setGames(gamesRes.games || []);
    } catch {
      // Initial load resilient fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const sponsorAds = publicConfig.sponsorAds || [];
  const sponsorPopupAd = sponsorAds.find(
    (ad) =>
      ad.enabled &&
      ad.placements.includes('home_popup') &&
      Boolean(ad.titleAr || ad.titleEn || ad.bodyAr || ad.bodyEn || ad.imageUrl)
  );
  const welcomeAd = publicConfig.welcomeAd;
  const hasWelcomeAdContent = Boolean(
    welcomeAd?.enabled &&
      (welcomeAd.titleAr || welcomeAd.titleEn || welcomeAd.bodyAr || welcomeAd.bodyEn || welcomeAd.imageUrl)
  );
  const activePopupAd = hasWelcomeAdContent ? welcomeAd : sponsorPopupAd || null;
  const popupStorageKey = hasWelcomeAdContent
    ? `zamo_welcome_ad_seen_v${welcomeAd?.version || 1}`
    : sponsorPopupAd
      ? `zamo_sponsor_popup_${sponsorPopupAd.id}_${sponsorPopupAd.updatedAt || '1'}`
      : '';

  let seenThisSession = false;
  if (activePopupAd && activePopupAd.displayFrequency === 'once_per_session' && popupStorageKey) {
    try {
      seenThisSession = sessionStorage.getItem(popupStorageKey) === '1';
    } catch {
      seenThisSession = false;
    }
  }
  const showWelcomeAdModal = Boolean(!loading && view === 'home' && activePopupAd && !welcomeAdDismissed && !seenThisSession);

  const handleCloseWelcomeAd = () => {
    setWelcomeAdDismissed(true);
    if (activePopupAd?.displayFrequency === 'once_per_session' && popupStorageKey) {
      try {
        sessionStorage.setItem(popupStorageKey, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
  };

  const handleRefreshGameVersion = async (game: Game) => {
    const res = await apiFetch<{ ok: boolean; versionBump: number; game?: Game }>(
      `/api/admin/games/${game.id}/refresh-version`,
      { method: 'POST' }
    );
    await refreshAll();
    if (res.game) {
      setDetailsGame((prev) => (prev?.id === game.id ? { ...prev, ...res.game } : prev));
    }
    showToast(
      lang === 'ar'
        ? `تم تحديث "${game.title_ar}" إلى آخر إصدار (v${res.versionBump}) بدون تغيير الرابط.`
        : `"${game.title_en}" refreshed to latest version (v${res.versionBump}).`
    );
  };

  // Handle URL deep links (?room=CODE, ?verifyToken=..., ?resetToken=..., ?checkoutOrderId=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    const verifyParam = params.get('verifyToken');
    const resetParam = params.get('resetToken');
    const checkoutOrderId = params.get('checkoutOrderId');
    const paymentId = params.get('id');

    if (roomParam) {
      setActiveRoomCode(roomParam.toUpperCase());
      setView('room');
    }
    if (verifyParam) {
      apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verifyParam }),
      })
        .then(() => {
          showToast(lang === 'ar' ? 'تم توثيق بريدك الإلكتروني بنجاح!' : 'Email verified successfully!');
          refreshAll();
        })
        .catch(() => {
          showToast(lang === 'ar' ? 'رابط التحقق غير صالح أو منتهي.' : 'Invalid or expired verification link.');
        });
    }
    if (resetParam) {
      setResetToken(resetParam);
      setAuthModalMode('reset');
    }
    if (checkoutOrderId) {
      apiFetch<{ verified: boolean }>(`/api/orders/${checkoutOrderId}/verify?paymentId=${encodeURIComponent(paymentId || '')}`)
        .then((res) => {
          if (res.verified) {
            showToast(lang === 'ar' ? 'تم تأكيد الدفع وإضافة اللعبة لمكتبتك!' : 'Payment verified and game unlocked!');
            refreshAll();
          }
        })
        .catch(() => {});
    }
  }, [lang, refreshAll, showToast]);

  const handleNavigate = (nextView: AppView, anchorId?: string) => {
    setView(nextView);
    if (nextView === 'home' && anchorId) {
      setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleClaimFreeGame = async (game: Game) => {
    try {
      await apiFetch(`/api/games/${game.id}/claim-free`, { method: 'POST' });
      await refreshAll();
      showToast(
        lang === 'ar'
          ? `تمت إضافة "${game.title_ar}" إلى مكتبتك مجاناً!`
          : `"${game.title_en}" has been added to your library for free!`
      );
    } catch {
      showToast(
        lang === 'ar'
          ? 'تعذر إضافة اللعبة المجانية، يرجى المحاولة لاحقاً.'
          : 'Could not claim free game.'
      );
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setInMemorySessionToken(null);
    setUser(null);
    setOwnedGames([]);
    setOrders([]);
    setView('home');
    await refreshAll();
  };

  if (displayParams) {
    return (
      <ZamoLettersDisplayView
        lang={lang}
        theme={theme}
        customLogoUrl={publicConfig.customLogoUrl}
        initialInviteCode={displayParams.inviteCode}
        initialPairCode={displayParams.pairCode}
        onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onExitDisplay={() => {
          setDisplayParams(null);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  const siteMode = publicConfig.siteAccess?.mode || 'live';
  const isJoiningRoom = view === 'room' && Boolean(activeRoomCode);
  const gateBlocked =
    !loading &&
    !user?.isAdmin &&
    view !== 'admin' &&
    !isJoiningRoom &&
    siteMode !== 'live' &&
    !(siteMode === 'beta' && publicConfig.betaAccessGranted);

  if (gateBlocked && publicConfig.siteAccess) {
    return (
      <>
        <SiteAccessGate
          lang={lang}
          theme={theme}
          customLogoUrl={publicConfig.customLogoUrl}
          siteAccess={publicConfig.siteAccess}
          hasOwnerAccount={publicConfig.hasOwnerAccount}
          onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          onAccessGranted={refreshAll}
          onJoinRoomCode={(code) => {
            setRoomSeed(null);
            setActiveRoomCode(code);
            setView('room');
            window.history.replaceState({}, '', `/?room=${encodeURIComponent(code)}`);
          }}
          onOpenOwnerAuth={() => {
            if (!publicConfig.hasOwnerAccount) {
              setView('admin');
            } else {
              setAuthModalMode('login');
            }
          }}
        />
        {authModalMode && (
          <AuthModal
            lang={lang}
            initialMode={authModalMode}
            resetToken={resetToken}
            onClose={() => setAuthModalMode(null)}
            onAuthenticated={async (authedUser) => {
              setAuthModalMode(null);
              await refreshAll();
              if (authedUser?.isAdmin) {
                setView('admin');
              }
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 transition-colors">
      <Navbar
        lang={lang}
        theme={theme}
        user={user}
        customLogoUrl={publicConfig.customLogoUrl}
        supportLink={publicConfig.supportLink}
        onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onNavigate={handleNavigate}
        onOpenAuth={() => setAuthModalMode('login')}
        onOpenSuggestions={() => setSuggestionsOpen(true)}
      />

      {toast && (
        <div className="max-w-xl mx-auto mt-4 px-4">
          <div className="p-3.5 rounded-xl bg-sky-500 text-white text-sm font-semibold text-center">{toast}</div>
        </div>
      )}

      {loading ? (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20 grid sm:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-2xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {view === 'home' && (
            <LandingSections
              lang={lang}
              user={user}
              games={games}
              hasOwnerAccount={publicConfig.hasOwnerAccount}
              customLogoUrl={publicConfig.customLogoUrl}
              allGamesFree={publicConfig.allGamesFree ?? true}
              adsense={publicConfig.adsense}
              sponsorAds={sponsorAds}
              supportLink={publicConfig.supportLink}
              onSelectGameDetails={(g) => setDetailsGame(g)}
              onHostGame={(g) => setHostModalGame(g)}
              onBuyGame={(g) => setCheckoutGame(g)}
              onClaimFreeGame={handleClaimFreeGame}
              onRefreshGameVersion={user?.isAdmin ? handleRefreshGameVersion : undefined}
              onOpenAuth={(mode = 'login') => setAuthModalMode(mode)}
              onJoinRoomCode={(code) => {
                setRoomSeed(null);
                setActiveRoomCode(code);
                setView('room');
              }}
              onOpenDisplay={() => {
                setDisplayParams({ inviteCode: 'SCREEN', pairCode: '' });
                window.history.replaceState({}, '', '/?display=screen');
              }}
              onNavigate={(v) => handleNavigate(v)}
            />
          )}

          {view === 'profile' && user && (
            <ProfileView
              lang={lang}
              user={user}
              ownedGames={ownedGames}
              orders={orders}
              allGames={games}
              onRefreshProfile={refreshAll}
              onLogout={handleLogout}
              onHostGame={(g) => setHostModalGame(g)}
            />
          )}

          {view === 'room' && activeRoomCode && (
            <RoomLobbyAndPlay
              lang={lang}
              inviteCode={activeRoomCode}
              user={user}
              adsense={publicConfig.adsense}
              sponsorAds={sponsorAds}
              initialSnapshot={roomSeed?.snapshot || null}
              initialPlayerToken={roomSeed?.playerToken || null}
              onExitRoom={() => {
                setActiveRoomCode(null);
                setRoomSeed(null);
                setView('home');
                window.history.replaceState({}, '', '/');
              }}
            />
          )}

          {view === 'support' && <SupportPage lang={lang} user={user} />}

          {view === 'admin' && (
            <AdminDashboard
              lang={lang}
              user={user}
              publicConfig={publicConfig}
              onRefreshAll={refreshAll}
              onOpenAuth={() => setAuthModalMode('login')}
              onTestGame={(g) => setHostModalGame(g)}
            />
          )}
        </>
      )}

      {authModalMode && (
        <AuthModal
          lang={lang}
          initialMode={authModalMode}
          resetToken={resetToken}
          onClose={() => setAuthModalMode(null)}
          onAuthenticated={async (_u, extra) => {
            setAuthModalMode(null);
            await refreshAll();
            if (extra?.freeGameGranted) {
              showToast(
                lang === 'ar'
                  ? 'مرحباً بك في ZAMO! تمت إضافة لعبتك المجانية إلى مكتبتك.'
                  : 'Welcome to ZAMO! Your free game has been added to your library.'
              );
            } else if (extra?.duplicateFreeClaimBlocked) {
              showToast(
                lang === 'ar'
                  ? 'تم إنشاء حسابك. ملاحظة: تم استخدام منحة اللعبة المجانية مسبقاً.'
                  : 'Account created. Note: Welcome free game was already claimed earlier.'
              );
            }
          }}
        />
      )}

      {detailsGame && (
        <GameDetailsModal
          lang={lang}
          game={detailsGame}
          user={user}
          allGamesFree={publicConfig.allGamesFree ?? true}
          onClose={() => setDetailsGame(null)}
          onHostGame={(g) => setHostModalGame(g)}
          onBuyGame={(g) => setCheckoutGame(g)}
          onClaimFreeGame={handleClaimFreeGame}
          onRefreshGameVersion={user?.isAdmin ? handleRefreshGameVersion : undefined}
          onOpenAuth={() => setAuthModalMode('register')}
        />
      )}

      {showWelcomeAdModal && activePopupAd && (
        <WelcomeAdModal lang={lang} ad={activePopupAd} onClose={handleCloseWelcomeAd} />
      )}

      {checkoutGame && (
        <StoreCheckoutModal
          lang={lang}
          game={checkoutGame}
          publicConfig={publicConfig}
          onClose={() => setCheckoutGame(null)}
          onPurchased={refreshAll}
        />
      )}

      {hostModalGame && user && (
        <CreateRoomModal
          lang={lang}
          game={hostModalGame}
          defaultHostName={user.display_name}
          onClose={() => setHostModalGame(null)}
          onRoomCreated={(inviteCode, playerToken, snapshot) => {
            setHostModalGame(null);
            setRoomSeed({ snapshot, playerToken });
            setActiveRoomCode(inviteCode);
            setView('room');
          }}
        />
      )}
      {suggestionsOpen && (
        <SuggestionsModal
          lang={lang}
          games={games}
          user={user}
          onClose={() => setSuggestionsOpen(false)}
        />
      )}
    </div>
  );
}
