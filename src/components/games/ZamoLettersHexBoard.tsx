import React from 'react';
import type { Lang, LettersHexCellClient } from '../../types';

interface ZamoLettersHexBoardProps {
  lang: Lang;
  cells: LettersHexCellClient[];
  selectedCellIndex: number | null;
  winningPathCellIds?: number[];
  teamAName: string;
  teamBName: string;
  interactive?: boolean;
  large?: boolean;
  onSelectCell?: (cellIndex: number) => void;
}

const SQRT3 = Math.sqrt(3);

function hexPolygonPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

export function ZamoLettersHexBoard({
  lang,
  cells,
  selectedCellIndex,
  winningPathCellIds = [],
  teamAName,
  teamBName,
  interactive = false,
  large = false,
  onSelectCell,
}: ZamoLettersHexBoardProps) {
  const R = 48;
  const W = SQRT3 * R; // ~83.14
  const rowStep = 1.5 * R; // 72
  const padX = 56;
  const padY = 54;
  const startX = padX + W * 0.5;
  const startY = padY + R;

  // Board width covers 6 even-row cells (center 0..5 -> 5*W + W = 6*W)
  const svgWidth = padX * 2 + 6 * W;
  // Board height covers 5 rows (row 0..4 -> 4*rowStep + 2*R)
  const svgHeight = padY * 2 + 4 * rowStep + 2 * R;

  const winningSet = new Set(winningPathCellIds);

  return (
    <div className="w-full space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold px-1">
        <span className="inline-flex items-center gap-2 text-sky-600 dark:text-sky-400">
          <span className="w-3 h-3 rounded-sm bg-sky-500 inline-block" aria-hidden="true" />
          {teamAName}: {lang === 'ar' ? 'من اليسار إلى اليمين ↔' : 'Left ↔ Right'}
        </span>
        <span className="inline-flex items-center gap-2 text-violet-600 dark:text-violet-400">
          <span className="w-3 h-3 rounded-sm bg-violet-600 inline-block" aria-hidden="true" />
          {teamBName}: {lang === 'ar' ? 'من الأعلى إلى الأسفل ↕' : 'Top ↕ Bottom'}
        </span>
      </div>

      <div
        dir="ltr"
        className={`relative w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-2 sm:p-4 overflow-hidden ${
          large ? 'max-w-[920px] mx-auto' : ''
        }`}
      >
        <svg
          viewBox={`0 0 ${svgWidth.toFixed(0)} ${svgHeight.toFixed(0)}`}
          className="w-full h-auto select-none block"
          role="img"
          aria-label={lang === 'ar' ? 'لوحة حروف ZAMO السداسية' : 'ZAMO Letters Hexagonal Board'}
        >
          <defs>
            <linearGradient id="skyRailGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
            <linearGradient id="violetRailGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#6D28D9" />
            </linearGradient>
          </defs>

          {/* Team B (Violet) Top & Bottom Border Rails */}
          <rect
            x={padX + 12}
            y={14}
            width={svgWidth - (padX + 12) * 2}
            height={14}
            rx={7}
            fill="url(#violetRailGrad)"
          />
          <rect
            x={padX + 12}
            y={svgHeight - 28}
            width={svgWidth - (padX + 12) * 2}
            height={14}
            rx={7}
            fill="url(#violetRailGrad)"
          />

          {/* Team A (Sky) Left & Right Border Rails */}
          <rect
            x={14}
            y={padY + 4}
            width={14}
            height={svgHeight - (padY + 4) * 2}
            rx={7}
            fill="url(#skyRailGrad)"
          />
          <rect
            x={svgWidth - 28}
            y={padY + 4}
            width={14}
            height={svgHeight - (padY + 4) * 2}
            rx={7}
            fill="url(#skyRailGrad)"
          />

          {cells.map((cell) => {
            const isOdd = cell.row % 2 === 1;
            const cx = startX + (isOdd ? cell.col + 0.5 : cell.col) * W;
            const cy = startY + cell.row * rowStep;
            const isSelected = selectedCellIndex === cell.index;
            const isWinningCell = winningSet.has(cell.index);

            let fillClass = 'fill-slate-100 dark:fill-slate-800/95';
            let strokeColor = '#94A3B8';
            let strokeWidth = 2;
            let textClass = 'fill-slate-900 dark:fill-white';

            if (cell.owner === 'A') {
              fillClass = 'fill-sky-500';
              strokeColor = isWinningCell ? '#FDE047' : '#BAE6FD';
              strokeWidth = isWinningCell ? 4 : 2.5;
              textClass = 'fill-white';
            } else if (cell.owner === 'B') {
              fillClass = 'fill-violet-600';
              strokeColor = isWinningCell ? '#FDE047' : '#DDD6FE';
              strokeWidth = isWinningCell ? 4 : 2.5;
              textClass = 'fill-white';
            }

            if (isSelected) {
              if (!cell.owner) {
                fillClass = 'fill-sky-100 dark:fill-sky-900/70';
                textClass = 'fill-sky-950 dark:fill-white';
              }
              strokeColor = '#F59E0B';
              strokeWidth = 4.5;
            }

            const pts = hexPolygonPoints(cx, cy, R - 2.5);
            const outerRingPts = hexPolygonPoints(cx, cy, R + 2);

            return (
              <g
                key={cell.index}
                onClick={() => {
                  if (interactive && onSelectCell) onSelectCell(cell.index);
                }}
                className={
                  interactive
                    ? 'cursor-pointer transition-transform duration-150 hover:opacity-90'
                    : 'transition-opacity duration-200'
                }
                role={interactive ? 'button' : undefined}
                tabIndex={interactive ? 0 : undefined}
                aria-label={`${cell.letter}${
                  cell.owner ? ` (${cell.owner === 'A' ? teamAName : teamBName})` : ''
                }`}
                onKeyDown={(e) => {
                  if (interactive && onSelectCell && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectCell(cell.index);
                  }
                }}
              >
                {isSelected && (
                  <polygon
                    points={outerRingPts}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                    strokeOpacity="0.65"
                  />
                )}
                <polygon
                  points={pts}
                  className={`${fillClass} transition-colors duration-200`}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                />
                <text
                  x={cx}
                  y={cy + 10}
                  textAnchor="middle"
                  className={`${textClass} font-extrabold pointer-events-none`}
                  style={{ fontFamily: 'Cairo, sans-serif', fontSize: cell.letter === 'هـ' ? '26px' : '30px' }}
                >
                  {cell.letter}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
