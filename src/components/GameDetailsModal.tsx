import React, { useState } from 'react';
import { Clock, Play, RefreshCw, ShoppingBag, Users, X } from 'lucide-react';
import type { Game, Lang, User } from '../types';
import { copy } from '../i18n';
import { GameCoverVisual } from './ZamoLogo';

interface GameDetailsModalProps {
  lang: Lang;
  game: Game;
  user: User | null;
  allGamesFree?: boolean;
  onClose: () => void;
  onHostGame: (game: Game) => void;
  onBuyGame: (game: Game) => void;
  onClaimFreeGame: (game: Game) => void;
  onRefreshGameVersion?: (game: Game) => Promise<void>;
  onOpenAuth: () => void;
}

export function GameDetailsModal({
  lang,
  game,
  user,
  allGamesFree = true,
  onClose,
  onHostGame,
  onBuyGame,
  onRefreshGameVersion,
  onOpenAuth,
}: GameDetailsModalProps) {
  const t = copy[lang];
  const [refreshing, setRefreshing] = useState(false);
  const title = lang === 'ar' ? game.title_ar : game.title_en;
  const desc = lang === 'ar' ? game.description_ar : game.description_en;
  const rules = lang === 'ar' ? game.rules_ar : game.rules_en;
  const isFree = allGamesFree || game.is_free_default === 1 || game.price_sar === 0;
  const canHostDirectly = Boolean(user && (game.isOwned || isFree));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col">
        <div className="relative h-56 sm:h-64 bg-slate-950 shrink-0">
          <GameCoverVisual coverImage={game.cover_image} title={title} />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 end-4 w-10 h-10 rounded-xl bg-slate-950/70 text-white flex items-center justify-center hover:bg-slate-950 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 font-mono-tabular">
              <Users className="w-3.5 h-3.5" />
              {game.min_players}–{game.max_players} {t.catalog.players}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono-tabular">
              <Clock className="w-3.5 h-3.5" />
              {game.round_duration_sec}s
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
              {isFree ? t.catalog.freeOnSignup : `${game.price_sar} ${t.catalog.sar}`}
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">{title}</h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
          </div>

          {rules && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {lang === 'ar' ? 'طريقة اللعب' : 'How to Play'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{rules}</p>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs font-medium text-sky-800 dark:text-sky-300">
            {isFree
              ? lang === 'ar'
                ? 'ملاحظة ZAMO: هذه اللعبة مجانية بالكامل — أنشئ غرفتك الخاصة وادعُ أصدقائك للعب فوراً بدون أي رسوم.'
                : 'ZAMO Note: This game is 100% free — create your private room and invite friends to play immediately.'
              : lang === 'ar'
                ? 'ملاحظة ZAMO: عند امتلاكك للعبة يمكنك إنشاء غرفة خاصة ودعوة أصدقائك للعب مجاناً دون حاجتهم لشراء اللعبة.'
                : 'ZAMO Rule: Once you own this game, create a private room and invite friends to play completely free.'}
          </div>

          {user?.isAdmin && onRefreshGameVersion && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                <div className="font-bold">
                  {lang === 'ar' ? 'تحديث رابط اللعبة لأحدث إصدار' : 'Push Latest External Version'}
                </div>
                <div className="font-mono-tabular text-[11px] opacity-85">
                  {lang === 'ar'
                    ? `الإصدار الحالي: v${game.version_bump || 1}`
                    : `Current Version: v${game.version_bump || 1}`}
                </div>
              </div>
              <button
                type="button"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  try {
                    await onRefreshGameVersion(game);
                  } finally {
                    setRefreshing(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{lang === 'ar' ? 'تحديث الموقع (آخر إصدار)' : 'Refresh Site Version'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            {canHostDirectly ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onHostGame(game);
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{t.catalog.playBtn}</span>
              </button>
            ) : isFree ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{t.catalog.claimFreeBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (user) onBuyGame(game);
                  else onOpenAuth();
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {user
                    ? `${t.catalog.buyBtn} (${game.price_sar} ${t.catalog.sar})`
                    : t.hero.signupCta}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
