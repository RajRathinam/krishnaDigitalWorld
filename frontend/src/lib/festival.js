// Festival themes (admin > Festival Themes): colour helpers, the Lottie player and the animation files.
// Same rules as the mobile app (mobile-app/components/festival/festivalUtils.ts) so the website and the app look alike.

// ─────────────────────────────── colours ───────────────────────────────

const HEX = /^#[0-9A-Fa-f]{6}$/;
export const isHex = (v) => typeof v === "string" && HEX.test(v);

export const withAlpha = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

/** mixes the colour toward black (amount 0..1) */
export const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  const k = 1 - Math.min(1, Math.max(0, amount));
  const ch = (v) => Math.round(v * k).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`.toUpperCase();
};

/** relative luminance 0..1 (WCAG) */
export const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};

export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** the first candidate readable on `bg` (3 = large bold text, 4.5 = normal text), else black / white */
export const readableColor = (bg, candidates, min = 3) =>
  candidates.find((c) => isHex(c) && contrast(c, bg) >= min) || (luminance(bg) > 0.45 ? "#1A1A1A" : "#FFFFFF");

/** black or white text, whichever reads better on the colour */
export const readableOn = (hex, dark = "#1A1A1A") => (luminance(hex) > 0.45 ? dark : "#FFFFFF");

/**
 * Colours for the TINT_* layers of the built-in animations, for the surface they sit on (same as the app's tintFilters):
 * TINT_PRIMARY (gift box, sale tag) takes the festival colour that stands out, TINT_LINE (kolam, footprints) black / white.
 */
export const tintColors = (c, onColor) => {
  const darkBg = luminance(onColor) < 0.45;
  const solid = Math.abs(luminance(c.primary) - luminance(onColor)) > 0.15 ? c.primary : c.accent;
  return {
    TINT_PRIMARY: solid,
    TINT_ACCENT: solid === c.accent ? (darkBg ? "#FFFFFF" : c.primary) : c.accent,
    TINT_LINE: darkBg ? "#FFFFFF" : c.primary,
  };
};

// ─────────────────────────────── animations ───────────────────────────────

/** built-in animations (copies of the app's files, public/festival-animations); names match FESTIVAL_ANIMATIONS on the server */
export const BUILTIN_ANIMATIONS = [
  "pongal_pot", "sun_rise", "diya", "diya_row", "fireworks", "sparkles", "petals", "kolam", "thoranam", "string_lights", "lanterns",
  "peacock_feather", "footprints", "gift_box", "confetti", "xmas_star", "snow", "crescent", "temple_bell", "vel", "sale_tag", "waves", "modak",
];

/** strip-shaped animations that look wrong stretched over a whole area */
export const STRIP_ANIMATIONS = ["waves", "thoranam", "string_lights", "diya_row"];
/** width / height of the wide built-in animations (the rest are square) */
export const ANIMATION_ASPECT = { thoranam: 400 / 70, string_lights: 400 / 70, diya_row: 400 / 110, waves: 300 / 120, sparkles: 300 / 200 };

const API_ROOT = import.meta.env.VITE_API_URL || "";
const PUBLIC = import.meta.env.BASE_URL || "/";

/** an uploaded animation (/uploads/festival/...) or an https link; anything else is ignored */
export const lottieUrl = (u) => {
  if (!u || typeof u !== "string") return null;
  if (u.startsWith("https://")) return u;
  if (/^\/uploads\/festival\/[a-f0-9]{24}\.json$/.test(u)) return `${API_ROOT}${u}`;
  return null;
};

/** a built-in animation file; an unknown name (newer server) falls back to sparkles, 'none' to nothing */
export const builtinUrl = (name) => {
  if (!name || name === "none") return null;
  return `${PUBLIC}festival-animations/${BUILTIN_ANIMATIONS.includes(name) ? name : "sparkles"}.json`;
};

export const slotAnimation = (theme, slot) => ({ name: theme.animations?.[slot] || "none", url: theme.customLottie?.[slot] || null });
export const hasAnimation = (theme, slot) => {
  const a = slotAnimation(theme, slot);
  return Boolean(lottieUrl(a.url)) || (a.name && a.name !== "none");
};

let player = null;
/** lottie-web "light" (MIT, public/vendor): no expressions, like the phones; loaded the first time a festival animation is shown */
export const loadLottiePlayer = () => {
  if (!player) {
    player = new Promise((resolve, reject) => {
      if (window.lottie) { resolve(window.lottie); return; }
      const s = document.createElement("script");
      s.src = `${PUBLIC}vendor/lottie_light.min.js`;
      s.async = true;
      s.onload = () => (window.lottie ? resolve(window.lottie) : reject(new Error("lottie missing")));
      s.onerror = () => reject(new Error("lottie player could not load"));
      document.head.appendChild(s);
    });
    player.catch(() => { player = null; });
  }
  return player;
};

const files = new Map();
/** every animation file is downloaded once and shared by every section */
export const loadLottieFile = (url) => {
  let p = files.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => (j && typeof j === "object" && Array.isArray(j.layers) ? j : Promise.reject(new Error("not a Lottie file"))));
    p.catch(() => files.delete(url));
    files.set(url, p);
  }
  return p;
};

const rgb01 = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
};

/** recolours the solid fills / strokes inside layers named TINT_* (what the app does with colorFilters "TINT_X.**") */
export const tintLottie = (data, colors) => {
  if (!colors) return data;
  const paint = (node, color) => {
    if (Array.isArray(node)) { node.forEach((n) => paint(n, color)); return; }
    if (!node || typeof node !== "object") return;
    if ((node.ty === "fl" || node.ty === "st") && node.c) node.c = { a: 0, k: color };
    Object.values(node).forEach((v) => paint(v, color));
  };
  const visit = (layers) => (layers || []).forEach((l) => {
    const color = colors[l?.nm];
    if (color && isHex(color)) paint(l.shapes || [], rgb01(color));
  });
  visit(data.layers);
  (data.assets || []).forEach((a) => visit(a.layers));
  return data;
};

export const formatRupees = (n) => `₹${Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-IN")}`;

/** the admin's link: a site path or a full link */
export const openFestivalLink = (navigate, link) => {
  const to = typeof link === "string" && link.trim() ? link.trim() : "/deals";
  if (/^https?:\/\//i.test(to)) window.open(to, "_blank", "noopener,noreferrer");
  else navigate(to.startsWith("/") ? to : `/${to}`);
};
