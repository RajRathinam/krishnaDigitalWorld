import { API_BASE_URL } from '@/services/api';
import type { FestivalColors, FestivalTheme, FestivalSlot } from '@/contexts/FestivalThemeContext';

export const withAlpha = (hex: string, alpha: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

/** mixes the colour toward black (amount 0..1); used for the deep "night sky" backgrounds */
export const shade = (hex: string, amount: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const k = 1 - Math.min(1, Math.max(0, amount));
  const ch = (v: number) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`.toUpperCase();
};

/** relative luminance 0..1 (WCAG) */
export const luminance = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};

/** WCAG contrast ratio of two colours (1..21) */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** the first candidate readable on `bg` (ratio >= min: 3 for large bold text, 4.5 for normal text), else black/white */
export const readableColor = (bg: string, candidates: string[], min = 3) => {
  for (const c of candidates) if (contrast(c, bg) >= min) return c;
  return luminance(bg) > 0.45 ? '#1A1A1A' : '#FFFFFF';
};

/** black or white text, whichever reads better on the colour */
export const readableOn = (hex: string, dark = '#1A1A1A') => (luminance(hex) > 0.45 ? dark : '#FFFFFF');

export type ColorFilter = { keypath: string; color: string };

/**
 * Recolours the TINT_* layers of the bundled animations for the surface they sit on.
 *   onColor = the background colour behind the animation
 * TINT_PRIMARY (gift box, sale tag) takes the festival colour that stands out on that background,
 * TINT_LINE (kolam, steam, footprints, notes) takes black/white or the text colour.
 */
export const tintFilters = (c: FestivalColors, onColor: string): ColorFilter[] => {
  const darkBg = luminance(onColor) < 0.45;
  const solid = Math.abs(luminance(c.primary) - luminance(onColor)) > 0.15 ? c.primary : c.accent;
  return [
    { keypath: 'TINT_PRIMARY', color: solid },
    { keypath: 'TINT_ACCENT', color: solid === c.accent ? (darkBg ? '#FFFFFF' : c.primary) : c.accent },
    { keypath: 'TINT_LINE', color: darkBg ? '#FFFFFF' : c.primary },
  ];
};

/** an uploaded (/uploads/festival/...) or https Lottie link the phone can load, else null */
export const resolveLottieUrl = (u?: string | null) => {
  if (!u || typeof u !== 'string') return null;
  if (u.startsWith('https://')) return u;
  if (u.startsWith('/uploads/festival/')) return `${API_BASE_URL}${u}`;
  return null;
};

/** the uploaded gift sound the phone can load, else null (= play the bundled cracker sound) */
export const resolveSoundUrl = (u?: string | null) =>
  u && /^\/uploads\/festival\/[a-f0-9]+\.(mp3|m4a|wav)$/.test(u) ? `${API_BASE_URL}${u}` : null;

/** bundled animation name + optional uploaded override for a slot */
export const slotAnimation = (theme: FestivalTheme, slot: FestivalSlot) => ({
  name: theme.animations?.[slot] || 'none',
  url: theme.customLottie?.[slot] || null,
});

export const hasAnimation = (theme: FestivalTheme, slot: FestivalSlot) => {
  const a = slotAnimation(theme, slot);
  return Boolean(a.url) || (a.name && a.name !== 'none');
};

/** strip-shaped animations that look wrong stretched over a whole screen */
export const STRIP_ANIMATIONS = ['waves', 'thoranam', 'string_lights', 'diya_row'];

export const formatRupees = (n: number) => `₹${Math.max(0, Math.round(n)).toLocaleString('en-IN')}`;
