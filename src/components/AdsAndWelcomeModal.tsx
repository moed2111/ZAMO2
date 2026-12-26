import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Megaphone, Sparkles, X } from 'lucide-react';
import type { AdsenseConfig, Lang, SponsorAd, WelcomeAdConfig } from '../types';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export function isSafeAdHref(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function ensureAdsenseScript(clientId: string): void {
  if (!clientId || !/^ca-pub-\d{10,20}$/.test(clientId)) return;

  let meta = document.querySelector('meta[name="google-adsense-account"]') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    document.head.appendChild(meta);
  }
  meta.content = clientId;

  const existing = document.querySelector(`script[data-zamo-adsense-client="${clientId}"]`);
  if (existing) return;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  script.crossOrigin = 'anonymous';
  script.setAttribute('data-zamo-adsense-client', clientId);
  document.head.appendChild(script);
}

interface GoogleAdSlotProps {
  adsense?: AdsenseConfig;
  slotId?: string;
  lang: Lang;
  variant?: 'banner' | 'compact';
}

export function GoogleAdSlot({ adsense, slotId, lang, variant = 'banner' }: GoogleAdSlotProps) {
  const pushedRef = useRef(false);
  const clientId = adsense?.clientId?.trim() || '';
  const cleanSlot = slotId?.trim() || '';
  const isReady = Boolean(adsense?.enabled && /^ca-pub-\d{10,20}$/.test(clientId) && cleanSlot);

  useEffect(() => {
    if (!isReady) return;
    ensureAdsenseScript(clientId);
    if (pushedRef.current) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ad blockers or preview mode may block adsbygoogle; fail silently.
    }
  }, [clientId, cleanSlot, isReady]);

  if (!isReady) return null;

  return (
    <div
      className={`w-full rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/60 overflow-hidden ${
        variant === 'compact' ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-2">
        <span>{lang === 'ar' ? 'إعلان · Google AdSense' : 'Sponsored · Google AdSense'}</span>
      </div>
      <div className={variant === 'compact' ? 'min-h-[90px]' : 'min-h-[100px]'}>
        <ins
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={clientId}
          data-ad-slot={cleanSlot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </div>
  );
}

interface SponsorAdBannerProps {
  lang: Lang;
  ad: SponsorAd;
  variant?: 'hero_top' | 'banner' | 'compact';
}

export function SponsorAdBanner({ lang, ad, variant = 'banner' }: SponsorAdBannerProps) {
  const [imgError, setImgError] = useState(false);

  const tag =
    (lang === 'ar' ? ad.sponsorTagAr : ad.sponsorTagEn) ||
    ad.sponsorTagAr ||
    ad.sponsorTagEn ||
    (lang === 'ar' ? 'إعلان راعٍ' : 'Official Sponsor');
  const title = (lang === 'ar' ? ad.titleAr : ad.titleEn) || ad.titleAr || ad.titleEn;
  const body = (lang === 'ar' ? ad.bodyAr : ad.bodyEn) || ad.bodyAr || ad.bodyEn;
  const ctaText =
    (lang === 'ar' ? ad.ctaTextAr : ad.ctaTextEn) ||
    ad.ctaTextAr ||
    ad.ctaTextEn ||
    (lang === 'ar' ? 'عرض التفاصيل' : 'Learn More');
  const hasSafeImg = Boolean(ad.imageUrl && isSafeAdHref(ad.imageUrl) && !imgError);
  const hasSafeCta = Boolean(ad.ctaUrl && isSafeAdHref(ad.ctaUrl));
  const isExternalCta = hasSafeCta && /^https?:\/\//i.test(ad.ctaUrl.trim());

  if (!title && !body && !hasSafeImg) return null;

  const isCompact = variant === 'compact' || variant === 'hero_top';

  return (
    <aside
      aria-label={title || tag}
      className={`w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors ${
        variant === 'hero_top' ? 'p-3.5 sm:px-5 sm:py-4' : isCompact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          {hasSafeImg ? (
            <div
              className={`shrink-0 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 ${
                variant === 'hero_top' ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-16 h-16 sm:w-20 sm:h-20'
              }`}
            >
              <img
                src={ad.imageUrl}
                alt={title || tag}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div
              className={`shrink-0 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400 ${
                variant === 'hero_top' ? 'w-12 h-12' : 'w-14 h-14'
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
              {tag}
            </div>
            {title && (
              <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                {title}
              </div>
            )}
            {body && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                {body}
              </p>
            )}
          </div>
        </div>

        {hasSafeCta && (
          <a
            href={ad.ctaUrl.trim()}
            target={isExternalCta ? '_blank' : undefined}
            rel={isExternalCta ? 'noopener noreferrer' : undefined}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>{ctaText}</span>
            {isExternalCta && <ExternalLink className="w-3.5 h-3.5" />}
          </a>
        )}
      </div>
    </aside>
  );
}

interface WelcomeAdModalProps {
  lang: Lang;
  ad: WelcomeAdConfig | SponsorAd;
  onClose: () => void;
}

export function WelcomeAdModal({ lang, ad, onClose }: WelcomeAdModalProps) {
  const [imgError, setImgError] = useState(false);

  const sponsorTag =
    'sponsorTagAr' in ad
      ? (lang === 'ar' ? ad.sponsorTagAr : ad.sponsorTagEn) || ad.sponsorTagAr || ad.sponsorTagEn
      : '';
  const badgeLabel = sponsorTag || (lang === 'ar' ? 'إعلان مميز' : 'Featured Announcement');

  const title = (lang === 'ar' ? ad.titleAr : ad.titleEn) || ad.titleAr || ad.titleEn;
  const body = (lang === 'ar' ? ad.bodyAr : ad.bodyEn) || ad.bodyAr || ad.bodyEn;
  const ctaText =
    (lang === 'ar' ? ad.ctaTextAr : ad.ctaTextEn) ||
    ad.ctaTextAr ||
    ad.ctaTextEn ||
    (lang === 'ar' ? 'اكتشف المزيد' : 'Learn More');
  const hasSafeImg = Boolean(ad.imageUrl && isSafeAdHref(ad.imageUrl) && !imgError);
  const hasSafeCta = Boolean(ad.ctaUrl && isSafeAdHref(ad.ctaUrl));
  const isExternalCta = hasSafeCta && /^https?:\/\//i.test(ad.ctaUrl.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title || (lang === 'ar' ? 'إعلان' : 'Announcement')}
    >
      <div className="w-full max-w-lg rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {hasSafeImg ? (
          <div className="relative bg-slate-950 max-h-64 overflow-hidden">
            <img
              src={ad.imageUrl}
              alt={title || 'ZAMO Announcement'}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full max-h-64 object-cover"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'ar' ? 'إغلاق الإعلان' : 'Close ad'}
              className="absolute top-3 end-3 w-9 h-9 rounded-xl bg-slate-950/75 text-white flex items-center justify-center hover:bg-slate-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="px-6 pt-5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400">
              <Megaphone className="w-4 h-4" />
              <span>{badgeLabel}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'ar' ? 'إغلاق الإعلان' : 'Close ad'}
              className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="p-6 space-y-4">
          {hasSafeImg && (
            <div className="text-[11px] font-bold text-sky-600 dark:text-sky-400">
              {badgeLabel}
            </div>
          )}

          {title && (
            <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">
              {title}
            </h2>
          )}

          {body && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {body}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
            >
              {lang === 'ar' ? 'إغلاق' : 'Close'}
            </button>

            {hasSafeCta && (
              <a
                href={ad.ctaUrl.trim()}
                target={isExternalCta ? '_blank' : undefined}
                rel={isExternalCta ? 'noopener noreferrer' : undefined}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 whitespace-nowrap"
              >
                <span>{ctaText}</span>
                {isExternalCta && <ExternalLink className="w-3.5 h-3.5" />}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
