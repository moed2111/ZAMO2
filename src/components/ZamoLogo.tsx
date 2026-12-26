import React, { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

export function ZamoLogo({ customLogoUrl }: { customLogoUrl?: string }) {
  const [imgError, setImgError] = useState(false);

  if (customLogoUrl && !imgError) {
    return (
      <img
        src={customLogoUrl}
        alt="ZAMO"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="h-8 w-auto object-contain shrink-0"
      />
    );
  }

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#0EA5E9" />
        <path d="M8 10H24L11 22H24" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="10" r="2.2" fill="#7C3AED" />
      </svg>
      <span className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        ZAMO
      </span>
    </span>
  );
}

export function GameCoverVisual({
  coverImage,
  title,
  className = 'w-full h-full object-cover',
}: {
  coverImage: string;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (coverImage === 'svg:whos-the-liar') {
    return (
      <div className={`relative overflow-hidden bg-slate-900 flex items-center justify-center ${className}`}>
        <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-label={title}>
          <defs>
            <linearGradient id="liarBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="55%" stopColor="#1E1B4B" />
              <stop offset="100%" stopColor="#0C4A6E" />
            </linearGradient>
          </defs>
          <rect width="400" height="300" fill="url(#liarBg)" />
          <circle cx="200" cy="150" r="95" fill="none" stroke="#38BDF8" strokeOpacity="0.25" strokeWidth="2" />
          <circle cx="200" cy="150" r="64" fill="none" stroke="#8B5CF6" strokeOpacity="0.35" strokeWidth="2" />
          <g transform="translate(115, 92)">
            <rect x="0" y="18" width="54" height="78" rx="10" fill="#1E293B" stroke="#7C3AED" strokeWidth="2.5" />
            <circle cx="27" cy="48" r="10" fill="#7C3AED" />
            <path d="M14 74 C18 65, 36 65, 40 74" stroke="#C4B5FD" strokeWidth="3" strokeLinecap="round" fill="none" />
          </g>
          <g transform="translate(173, 76)">
            <rect x="0" y="12" width="58" height="86" rx="12" fill="#0EA5E9" stroke="#E0F2FE" strokeWidth="2.5" />
            <text x="29" y="65" textAnchor="middle" fill="#FFFFFF" fontSize="34" fontWeight="800" fontFamily="Outfit, sans-serif">
              ?
            </text>
          </g>
          <g transform="translate(235, 92)">
            <rect x="0" y="18" width="54" height="78" rx="10" fill="#1E293B" stroke="#7C3AED" strokeWidth="2.5" />
            <circle cx="27" cy="48" r="10" fill="#7C3AED" />
            <path d="M14 74 C18 65, 36 65, 40 74" stroke="#C4B5FD" strokeWidth="3" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      </div>
    );
  }

  if (coverImage === 'svg:top-10') {
    return (
      <div className={`relative overflow-hidden bg-slate-900 flex items-center justify-center ${className}`}>
        <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-label={title}>
          <defs>
            <linearGradient id="top10Bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#090D16" />
              <stop offset="50%" stopColor="#0C4A6E" />
              <stop offset="100%" stopColor="#4C1D95" />
            </linearGradient>
            <linearGradient id="top10Gold" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          <rect width="400" height="300" fill="url(#top10Bg)" />
          <rect x="52" y="42" width="296" height="216" rx="18" fill="#0F172A" fillOpacity="0.88" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="2" />
          <rect x="130" y="28" width="140" height="30" rx="15" fill="url(#top10Gold)" />
          <text x="200" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="800" fontFamily="Outfit, sans-serif">
            TOP 10
          </text>
          <g transform="translate(72, 74)">
            <rect x="0" y="0" width="122" height="28" rx="7" fill="#0EA5E9" fillOpacity="0.24" stroke="#38BDF8" strokeWidth="1.5" />
            <text x="14" y="19" fill="#38BDF8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#1</text>
            <rect x="42" y="10" width="66" height="8" rx="4" fill="#E0F2FE" fillOpacity="0.8" />
            <rect x="0" y="36" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="55" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#2</text>
            <rect x="42" y="46" width="54" height="8" rx="4" fill="#475569" />
            <rect x="0" y="72" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="91" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#3</text>
            <rect x="42" y="82" width="46" height="8" rx="4" fill="#475569" />
            <rect x="0" y="108" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="127" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#4</text>
            <rect x="42" y="118" width="38" height="8" rx="4" fill="#475569" />
            <rect x="0" y="144" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="163" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#5</text>
            <rect x="42" y="154" width="30" height="8" rx="4" fill="#475569" />
          </g>
          <g transform="translate(206, 74)">
            <rect x="0" y="0" width="122" height="28" rx="7" fill="#7C3AED" fillOpacity="0.24" stroke="#8B5CF6" strokeWidth="1.5" />
            <text x="14" y="19" fill="#C4B5FD" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#6</text>
            <rect x="42" y="10" width="58" height="8" rx="4" fill="#DDD6FE" fillOpacity="0.8" />
            <rect x="0" y="36" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="55" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#7</text>
            <rect x="42" y="46" width="48" height="8" rx="4" fill="#475569" />
            <rect x="0" y="72" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="91" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#8</text>
            <rect x="42" y="82" width="40" height="8" rx="4" fill="#475569" />
            <rect x="0" y="108" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="14" y="127" fill="#94A3B8" fontSize="13" fontWeight="800" fontFamily="Outfit, sans-serif">#9</text>
            <rect x="42" y="118" width="32" height="8" rx="4" fill="#475569" />
            <rect x="0" y="144" width="122" height="28" rx="7" fill="#1E293B" stroke="#334155" strokeWidth="1.5" />
            <text x="12" y="163" fill="#94A3B8" fontSize="12" fontWeight="800" fontFamily="Outfit, sans-serif">#10</text>
            <rect x="42" y="154" width="24" height="8" rx="4" fill="#475569" />
          </g>
        </svg>
      </div>
    );
  }

  if (coverImage === 'svg:zamo-letters') {
    const hexPts = (cx: number, cy: number, r = 24) => {
      const pts: string[] = [];
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 180) * (60 * i - 30);
        pts.push(`${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`);
      }
      return pts.join(' ');
    };
    const cells = [
      { cx: 120, cy: 96, letter: 'ح', fill: '#0EA5E9', stroke: '#7DD3FC', text: '#FFFFFF' },
      { cx: 164, cy: 96, letter: 'ر', fill: '#1E293B', stroke: '#334155', text: '#E2E8F0' },
      { cx: 208, cy: 96, letter: 'و', fill: '#7C3AED', stroke: '#C4B5FD', text: '#FFFFFF' },
      { cx: 252, cy: 96, letter: 'ف', fill: '#1E293B', stroke: '#334155', text: '#E2E8F0' },
      { cx: 142, cy: 135, letter: 'ز', fill: '#0EA5E9', stroke: '#7DD3FC', text: '#FFFFFF' },
      { cx: 186, cy: 135, letter: 'ا', fill: '#0EA5E9', stroke: '#E0F2FE', text: '#FFFFFF' },
      { cx: 230, cy: 135, letter: 'م', fill: '#7C3AED', stroke: '#C4B5FD', text: '#FFFFFF' },
      { cx: 274, cy: 135, letter: 'و', fill: '#1E293B', stroke: '#334155', text: '#E2E8F0' },
      { cx: 120, cy: 174, letter: 'ق', fill: '#1E293B', stroke: '#334155', text: '#E2E8F0' },
      { cx: 164, cy: 174, letter: 'س', fill: '#7C3AED', stroke: '#C4B5FD', text: '#FFFFFF' },
      { cx: 208, cy: 174, letter: 'ع', fill: '#0EA5E9', stroke: '#7DD3FC', text: '#FFFFFF' },
      { cx: 252, cy: 174, letter: 'ن', fill: '#1E293B', stroke: '#334155', text: '#E2E8F0' },
    ];
    return (
      <div className={`relative overflow-hidden bg-slate-950 flex items-center justify-center ${className}`}>
        <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-label={title}>
          <defs>
            <linearGradient id="lettersBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#090D16" />
              <stop offset="55%" stopColor="#0C4A6E" />
              <stop offset="100%" stopColor="#3B0764" />
            </linearGradient>
          </defs>
          <rect width="400" height="300" fill="url(#lettersBg)" />
          <rect x="34" y="28" width="332" height="244" rx="22" fill="#0F172A" fillOpacity="0.88" stroke="#38BDF8" strokeOpacity="0.35" strokeWidth="2" />
          <line x1="56" y1="54" x2="56" y2="246" stroke="#0EA5E9" strokeWidth="5" strokeLinecap="round" />
          <line x1="344" y1="54" x2="344" y2="246" stroke="#0EA5E9" strokeWidth="5" strokeLinecap="round" />
          <line x1="88" y1="42" x2="312" y2="42" stroke="#7C3AED" strokeWidth="5" strokeLinecap="round" />
          <line x1="88" y1="258" x2="312" y2="258" stroke="#7C3AED" strokeWidth="5" strokeLinecap="round" />
          {cells.map((c, idx) => (
            <g key={idx}>
              <polygon points={hexPts(c.cx, c.cy, 23)} fill={c.fill} stroke={c.stroke} strokeWidth="2" />
              <text
                x={c.cx}
                y={c.cy + 7}
                textAnchor="middle"
                fill={c.text}
                fontSize="19"
                fontWeight="800"
                fontFamily="Cairo, sans-serif"
              >
                {c.letter}
              </text>
            </g>
          ))}
          <rect x="122" y="210" width="156" height="30" rx="15" fill="#090D16" stroke="#38BDF8" strokeOpacity="0.6" strokeWidth="1.5" />
          <text x="200" y="230" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800" fontFamily="Cairo, sans-serif">
            حروف ZAMO · شاشتين
          </text>
        </svg>
      </div>
    );
  }

  if (coverImage === 'svg:scrambled-word') {
    const tiles = [
      { x: 64, y: 122, rot: -10, letter: 'م', fill: '#0EA5E9', stroke: '#7DD3FC', text: '#FFFFFF' },
      { x: 138, y: 112, rot: 7, letter: 'ك', fill: '#1E293B', stroke: '#38BDF8', text: '#F8FAFC' },
      { x: 212, y: 124, rot: -6, letter: 'ة', fill: '#7C3AED', stroke: '#C4B5FD', text: '#FFFFFF' },
      { x: 286, y: 112, rot: 11, letter: 'ل', fill: '#0EA5E9', stroke: '#7DD3FC', text: '#FFFFFF' },
    ];
    return (
      <div className={`relative overflow-hidden bg-slate-950 flex items-center justify-center ${className}`}>
        <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice" aria-label={title}>
          <defs>
            <linearGradient id="scrambleBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#090D16" />
              <stop offset="50%" stopColor="#1E1B4B" />
              <stop offset="100%" stopColor="#0C4A6E" />
            </linearGradient>
          </defs>
          <rect width="400" height="300" fill="url(#scrambleBg)" />
          <rect x="28" y="26" width="344" height="248" rx="22" fill="#0F172A" fillOpacity="0.88" stroke="#7C3AED" strokeOpacity="0.4" strokeWidth="2" />
          {/* Timer bar above tiles */}
          <rect x="115" y="58" width="170" height="10" rx="5" fill="#1E293B" />
          <rect x="115" y="58" width="122" height="10" rx="5" fill="#0EA5E9" />
          <text x="200" y="92" textAnchor="middle" fill="#BAE6FD" fontSize="14" fontWeight="700" fontFamily="Outfit, sans-serif">
            00:25
          </text>
          {tiles.map((t, i) => (
            <g key={i} transform={`rotate(${t.rot} ${t.x + 28} ${t.y + 30})`}>
              <rect x={t.x} y={t.y} width="56" height="60" rx="14" fill={t.fill} stroke={t.stroke} strokeWidth="2.5" />
              <text
                x={t.x + 28}
                y={t.y + 39}
                textAnchor="middle"
                fill={t.text}
                fontSize="28"
                fontWeight="800"
                fontFamily="Cairo, sans-serif"
              >
                {t.letter}
              </text>
            </g>
          ))}
          <text x="200" y="232" textAnchor="middle" fill="#FFFFFF" fontSize="19" fontWeight="800" fontFamily="Cairo, sans-serif">
            كلمة ملخبطة
          </text>
          <text x="200" y="254" textAnchor="middle" fill="#94A3B8" fontSize="12" fontWeight="600" fontFamily="Cairo, sans-serif">
            3–5 حروف · جماعي وفردي
          </text>
        </svg>
      </div>
    );
  }

  if (!coverImage || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950 text-slate-200 p-4 text-center ${className}`}
      >
        <Gamepad2 className="w-8 h-8 text-sky-400" />
        <span className="text-sm font-semibold line-clamp-1">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={coverImage}
      alt={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
