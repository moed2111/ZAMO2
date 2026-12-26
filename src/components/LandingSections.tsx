import React, { useState } from 'react';
import { ChevronDown, ExternalLink, Heart, KeyRound, Monitor, Play, RefreshCw, ShoppingBag, Users, ArrowUpRight } from 'lucide-react';
import type { AdsenseConfig, AppView, Game, Lang, SponsorAd, SupportLinkConfig, User } from '../types';
import { copy } from '../i18n';
import { GameCoverVisual, ZamoLogo } from './ZamoLogo';
import { GoogleAdSlot, SponsorAdBanner } from './AdsAndWelcomeModal';

interface LandingSectionsProps {
  lang: Lang;
  user: User | null;
  games: Game[];
  hasOwnerAccount: boolean;
  customLogoUrl?: string;
  allGamesFree?: boolean;
  adsense?: AdsenseConfig;
  sponsorAds?: SponsorAd[];
  supportLink?: SupportLinkConfig;
  onSelectGameDetails: (game: Game) => void;
  onHostGame: (game: Game) => void;
  onBuyGame: (game: Game) => void;
  onClaimFreeGame: (game: Game) => void;
  onRefreshGameVersion?: (game: Game) => Promise<void>;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onJoinRoomCode: (code: string) => void;
  onOpenDisplay?: () => void;
  onNavigate: (view: AppView) => void;
}

export function LandingSections({
  lang,
  user,
  games,
  hasOwnerAccount,
  customLogoUrl,
  allGamesFree = true,
  adsense,
  sponsorAds = [],
  supportLink,
  onSelectGameDetails,
  onHostGame,
  onBuyGame,
  onClaimFreeGame,
  onRefreshGameVersion,
  onOpenAuth,
  onJoinRoomCode,
  onOpenDisplay,
  onNavigate,
}: LandingSectionsProps) {
  const t = copy[lang];
  const [filter, setFilter] = useState<'all' | 'free' | 'paid' | 'owned'>('all');
  const [inviteInput, setInviteInput] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [refreshingGameId, setRefreshingGameId] = useState<string | null>(null);

  const safeSupportUrl = (() => {
    if (!supportLink?.enabled || !supportLink.url) return '';
    try {
      const parsed = new URL(supportLink.url.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
      return '';
    }
  })();
  const supportLabel =
    (lang === 'ar' ? supportLink?.labelAr : supportLink?.labelEn)?.trim() ||
    (lang === 'ar' ? 'ادعمنا علشان نستمر' : 'Support Us to Keep Going');
  const supportDescription =
    (lang === 'ar' ? supportLink?.descriptionAr : supportLink?.descriptionEn)?.trim() || '';

  const activeSponsors = sponsorAds.filter((a) => a.enabled);
  const heroTopSponsors = activeSponsors.filter((a) => a.placements.includes('hero_top'));
  const homeMidSponsors = activeSponsors.filter((a) => a.placements.includes('home_mid'));
  const homeBottomSponsors = activeSponsors.filter((a) => a.placements.includes('home_bottom'));

  const hasPaidGames = !allGamesFree && games.some((g) => g.price_sar > 0 && g.is_free_default === 0);

  const filteredGames = games.filter((g) => {
    const isFreeGame = allGamesFree || g.is_free_default === 1 || g.price_sar === 0;
    if (filter === 'free') return isFreeGame;
    if (filter === 'paid') return !isFreeGame;
    if (filter === 'owned') return Boolean(g.isOwned || (user && isFreeGame));
    return true;
  });

  const newestGames = [...games]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 3);

  const popularGames = [...games].sort((a, b) => b.play_count - a.play_count).slice(0, 3);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteInput.trim().toUpperCase();
    if (cleaned) onJoinRoomCode(cleaned);
  };

  return (
    <div id="top">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-20">
        {heroTopSponsors.length > 0 && (
          <div className="mb-8 space-y-3">
            {heroTopSponsors.map((ad) => (
              <SponsorAdBanner key={ad.id} lang={lang} ad={ad} variant="hero_top" />
            ))}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-sm font-semibold text-sky-600 dark:text-sky-400">
              {t.hero.eyebrow}
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12] [text-wrap:balance]">
              {t.hero.title}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {t.hero.subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#our-games"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
              >
                <span>{t.hero.exploreCta}</span>
              </a>
              {!user && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.hero.signupCta}</span>
                </button>
              )}
            </div>

            {/* Direct Invite Code Join Bar */}
            <form
              onSubmit={handleJoinSubmit}
              className="mt-4 p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2.5 max-w-xl"
            >
              <label htmlFor="hero-invite-code" className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                {t.hero.joinRoomLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    id="hero-invite-code"
                    type="text"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                    placeholder={t.hero.joinRoomPlaceholder}
                    className="w-full ps-10 pe-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.hero.joinRoomBtn}
                </button>
                {onOpenDisplay && (
                  <button
                    type="button"
                    onClick={onOpenDisplay}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'شاشة العرض (TV)' : 'TV Display'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-[280px] lg:h-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
              <img
                src="/src/assets/images/hero_zamo_squad_1797448378355.jpg"
                alt="ZAMO Multiplayer Squad"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex items-end p-6">
                <div className="text-white space-y-1">
                  <p className="font-display text-lg font-bold">ZAMO · {t.taglineEn}</p>
                  <p className="text-xs sm:text-sm text-slate-200">
                    {lang === 'ar'
                      ? 'غرف خاصة 100% · تزامن لحظي · المضيف فقط يمتلك اللعبة'
                      : '100% Private Rooms · Real-Time Sync · Only Host Needs the Game'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Our Games Section */}
      <section id="our-games" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              {t.catalog.ourGamesTitle}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
              {t.catalog.ourGamesSub}
            </p>
          </div>

          {/* Interactive filter segmented control */}
          {hasPaidGames && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start">
              {(
                [
                  ['all', t.catalog.allFilter],
                  ['free', t.catalog.freeFilter],
                  ['paid', t.catalog.paidFilter],
                  ...(user ? [['owned', t.catalog.ownedFilter]] : []),
                ] as Array<[typeof filter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredGames.map((game) => {
            const title = lang === 'ar' ? game.title_ar : game.title_en;
            const desc = lang === 'ar' ? game.description_ar : game.description_en;
            const isFree = allGamesFree || game.is_free_default === 1 || game.price_sar === 0;
            const canHostDirectly = Boolean(user && (game.isOwned || isFree));
            const isPendingExternal =
              game.integration_type === 'external_signed_iframe' && !game.integration_verified;

            return (
              <article
                key={game.id}
                className="flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-950 relative">
                  <GameCoverVisual coverImage={game.cover_image} title={title} className="w-full h-full object-cover" />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <Users className="w-3.5 h-3.5" />
                        {game.min_players}–{game.max_players} {t.catalog.players}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={isFree ? 'text-sky-600 dark:text-sky-400 font-semibold' : 'font-mono-tabular'}>
                        {isFree ? t.catalog.freeOnSignup : `${game.price_sar} ${t.catalog.sar}`}
                      </span>
                      {typeof game.contentCount === 'number' && game.contentCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {game.contentCount.toLocaleString()} {lang === 'ar' ? 'سؤال' : 'Q'}
                          </span>
                        </>
                      )}
                      {game.isOwned && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{t.catalog.owned}</span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">{title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">{desc}</p>

                    {isPendingExternal && (
                      <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        {t.catalog.externalPending}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => onSelectGameDetails(game)}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t.catalog.detailsBtn}
                    </button>

                    {canHostDirectly ? (
                      <button
                        type="button"
                        onClick={() => onHostGame(game)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{t.catalog.playBtn}</span>
                      </button>
                    ) : isFree ? (
                      <button
                        type="button"
                        onClick={() => (user ? onClaimFreeGame(game) : onOpenAuth('register'))}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{user ? t.catalog.playBtn : t.catalog.claimFreeBtn}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (user ? onBuyGame(game) : onOpenAuth('register'))}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>{`${t.catalog.buyBtn} (${game.price_sar} ${t.catalog.sar})`}</span>
                      </button>
                    )}
                    {user?.isAdmin && game.integration_type === 'external_signed_iframe' && onRefreshGameVersion && (
                      <button
                        type="button"
                        disabled={refreshingGameId === game.id}
                        onClick={async () => {
                          setRefreshingGameId(game.id);
                          try {
                            await onRefreshGameVersion(game);
                          } finally {
                            setRefreshingGameId(null);
                          }
                        }}
                        title={lang === 'ar' ? 'تحديث الموقع لأحدث إصدار' : 'Update to latest version'}
                        className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${refreshingGameId === game.id ? 'animate-spin' : ''}`}
                        />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {(homeMidSponsors.length > 0 || (adsense?.enabled && adsense?.homeTopSlot)) && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8 space-y-4">
          {homeMidSponsors.map((ad) => (
            <SponsorAdBanner key={ad.id} lang={lang} ad={ad} variant="banner" />
          ))}
          {adsense?.enabled && adsense?.homeTopSlot && (
            <GoogleAdSlot adsense={adsense} slotId={adsense.homeTopSlot} lang={lang} />
          )}
        </div>
      )}

      {/* Newest & Most Played Compact Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="grid lg:grid-cols-2 gap-10">
          <div id="new-games" className="space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{t.catalog.newGamesTitle}</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {newestGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGameDetails(g)}
                  className="w-full p-4 flex items-center gap-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0">
                    <GameCoverVisual coverImage={g.thumb_image} title={lang === 'ar' ? g.title_ar : g.title_en} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {lang === 'ar' ? g.title_ar : g.title_en}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {g.min_players}–{g.max_players} {t.catalog.players} ·{' '}
                      {allGamesFree || g.price_sar === 0 || g.is_free_default === 1
                        ? t.catalog.freeOnSignup
                        : `${g.price_sar} ${t.catalog.sar}`}
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div id="most-played" className="space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">{t.catalog.mostPlayedTitle}</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {popularGames.map((g, idx) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGameDetails(g)}
                  className="w-full p-4 flex items-center gap-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  <span className="font-mono-tabular text-sm font-bold text-sky-500 w-6 text-center shrink-0">
                    0{idx + 1}
                  </span>
                  <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0">
                    <GameCoverVisual coverImage={g.thumb_image} title={lang === 'ar' ? g.title_ar : g.title_en} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {lang === 'ar' ? g.title_ar : g.title_en}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {g.play_count} {lang === 'ar' ? 'جلسة لعب' : 'sessions'}
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-3xl mb-10 space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {t.howItWorks.title}
          </h2>
          <p className="text-sm sm:text-base font-semibold text-sky-600 dark:text-sky-400">
            {t.howItWorks.ruleHighlight}
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {t.howItWorks.steps.map((step) => (
            <div
              key={step.num}
              className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <span className="font-mono-tabular text-sm font-bold text-violet-600 dark:text-violet-400">
                {step.num}.
              </span>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{step.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 border-t border-slate-200/80 dark:border-slate-800/80">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-6">
          {t.faq.title}
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {t.faq.items.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-5 flex items-center justify-between gap-4 text-start font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <span className="text-sm sm:text-base">{item.q}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {(homeBottomSponsors.length > 0 || (adsense?.enabled && adsense?.homeBottomSlot)) && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8 space-y-4">
          {homeBottomSponsors.map((ad) => (
            <SponsorAdBanner key={ad.id} lang={lang} ad={ad} variant="banner" />
          ))}
          {adsense?.enabled && adsense?.homeBottomSlot && (
            <GoogleAdSlot adsense={adsense} slotId={adsense.homeBottomSlot} lang={lang} />
          )}
        </div>
      )}

      {safeSupportUrl && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
          <div className="p-6 sm:p-8 rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {supportLabel}
                </h3>
                {supportDescription && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                    {supportDescription}
                  </p>
                )}
              </div>
            </div>
            <a
              href={safeSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Heart className="w-4 h-4" />
              <span>{supportLabel}</span>
              <ExternalLink className="w-4 h-4 opacity-85" />
            </a>
          </div>
        </section>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 mt-8 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <ZamoLogo customLogoUrl={customLogoUrl} />
            <span className="text-xs text-slate-500 dark:text-slate-400">{t.tagline}</span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-400">
            {safeSupportUrl && (
              <a
                href={safeSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>{supportLabel}</span>
              </a>
            )}
            <button type="button" onClick={() => onNavigate('support')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              {t.nav.support}
            </button>
            {(!hasOwnerAccount || user?.isAdmin) && (
              <button type="button" onClick={() => onNavigate('admin')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                {t.nav.admin}
              </button>
            )}
            <span>© {new Date().getFullYear()} ZAMO</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
