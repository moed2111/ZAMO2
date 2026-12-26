import React from 'react';

export const AVATAR_OPTIONS = [
  { id: 'avatar-1', bg: '#0EA5E9', accent: '#E0F2FE', label: 'Sky' },
  { id: 'avatar-2', bg: '#7C3AED', accent: '#EDE9FE', label: 'Violet' },
  { id: 'avatar-3', bg: '#0284C7', accent: '#BAE6FD', label: 'Ocean' },
  { id: 'avatar-4', bg: '#6D28D9', accent: '#DDD6FE', label: 'Royal' },
  { id: 'avatar-5', bg: '#0F766E', accent: '#CCFBF1', label: 'Teal' },
  { id: 'avatar-6', bg: '#4338CA', accent: '#E0E7FF', label: 'Indigo' },
  { id: 'avatar-7', bg: '#BE185D', accent: '#FCE7F3', label: 'Berry' },
  { id: 'avatar-8', bg: '#B45309', accent: '#FEF3C7', label: 'Amber' },
];

export function PlayerAvatar({
  avatarId,
  avatarUrl,
  name,
  size = 40,
}: {
  avatarId?: string;
  avatarUrl?: string;
  name: string;
  size?: number;
}) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className="rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
      />
    );
  }

  const preset = AVATAR_OPTIONS.find((a) => a.id === avatarId) || AVATAR_OPTIONS[0];
  const initial = (name || 'Z').trim().charAt(0).toUpperCase();

  return (
    <div
      style={{ width: size, height: size, backgroundColor: preset.bg, color: preset.accent }}
      className="rounded-xl flex items-center justify-center font-display font-bold shrink-0 select-none"
      aria-hidden="true"
    >
      <span style={{ fontSize: Math.max(13, Math.round(size * 0.42)) }}>{initial}</span>
    </div>
  );
}
