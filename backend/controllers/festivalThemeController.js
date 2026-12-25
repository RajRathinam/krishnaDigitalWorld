import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { FestivalTheme } from '../models/index.js';
import {
  FESTIVAL_PRESETS, PRESET_BY_KEY, FESTIVAL_ANIMATIONS, ANIMATION_SLOTS, ANIMATION_KEYS, SLOT_KEYS, SCREEN_KEYS, DEFAULT_SCREENS,
  COLOR_KEYS, presetToRow, RESETTABLE_FIELDS,
} from '../utils/festivalPresets.js';
import { SHOP_TIMEZONE } from '../utils/shopTime.js';
import { createTtlCache } from '../utils/ttlCache.js';
import { UPLOADS_DIR } from '../config/uploadPaths.js';
import { discardUnusedUploads } from '../middleware/upload.js';
import { SOUND_MAX_BYTES } from '../config/uploadLimits.js';
import { setAuditDetails } from '../utils/audit.js';

export const LIMITS = { name: 80, tamilName: 120, greeting: 150, headline: 80, subtitle: 160, offerText: 40, ctaText: 30, ctaLink: 500, cartMessage: 200, url: 500 };
export const LOTTIE_MAX_BYTES = 1024 * 1024; // 1 MB of JSON
export const LOTTIE_FOLDER = 'festival';
export const LOTTIE_PATH = /^\/uploads\/festival\/[a-f0-9]{24}\.json$/;

export const SOUND_PATH = /^\/uploads\/festival\/[a-f0-9]{24}\.(mp3|m4a|wav)$/;

const IN_APP_ROUTE = /^\/[A-Za-z0-9/_\-.~%?=&]*$/;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isHttpsUrl = (value) => { try { return new URL(value).protocol === 'https:'; } catch { return false; } };

// ─── pure helpers (exported for tests) ──────────────────────────────────────

/** today's calendar day in the shop's time zone, YYYY-MM-DD */
export const shopToday = (now = new Date(), tz = SHOP_TIMEZONE) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

const isRealDate = (s) => {
  if (!DATE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

/** JSON columns can come back as strings (MariaDB / older mysql2) */
export const parseJson = (value, fallback) => {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value;
  try { const v = JSON.parse(value); return v && typeof v === 'object' ? v : fallback; } catch { return fallback; }
};

const plain = (row) => (row && typeof row.get === 'function' ? row.get({ plain: true }) : row);

/** switched on and today inside its dates */
export const isLiveOn = (row, today) => Boolean(row && row.isEnabled)
  && (!row.startDate || row.startDate <= today)
  && (!row.endDate || row.endDate >= today);

/** the theme the app shows today: live ones, highest priority, then the most recent start, then the most recently edited */
export const pickActive = (rows, today) => {
  const live = rows.map(plain).filter((r) => isLiveOn(r, today));
  live.sort((a, b) => (b.priority || 0) - (a.priority || 0)
    || String(b.startDate || '').localeCompare(String(a.startDate || ''))
    || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
    || (a.sortOrder || 0) - (b.sortOrder || 0));
  return live[0] || null;
};

/** off | scheduled | live | waiting (live but another festival wins) | ended */
export const themeStatus = (row, today, activeId) => {
  if (!row.isEnabled) return 'off';
  if (row.endDate && row.endDate < today) return 'ended';
  if (row.startDate && row.startDate > today) return 'scheduled';
  return row.id === activeId ? 'live' : 'waiting';
};

const mergeKnown = (keys, base, patch, check) => {
  const out = {};
  for (const k of keys) {
    const v = patch && Object.prototype.hasOwnProperty.call(patch, k) ? patch[k] : base?.[k];
    out[k] = check(v, k);
  }
  return out;
};

/**
 * Validates an admin update. Only the fields present in `input` change; the rest is taken from `current` (the row) so that
 * combined rules (end date after start date) are checked on the result. Returns { errors, value } (value = changed fields only).
 */
export const validateThemeUpdate = (input = {}, current = {}) => {
  const errors = [];
  const value = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  if (has('isEnabled')) {
    if (typeof input.isEnabled !== 'boolean') errors.push('isEnabled must be true or false.');
    else value.isEnabled = input.isEnabled;
  }

  for (const k of ['startDate', 'endDate']) {
    if (!has(k)) continue;
    const v = input[k] === null || input[k] === undefined ? '' : String(input[k]).trim();
    if (v && !isRealDate(v)) errors.push(`${k === 'startDate' ? 'Start' : 'End'} date must be a real date (YYYY-MM-DD).`);
    else value[k] = v || null;
  }
  const start = has('startDate') ? value.startDate : current.startDate;
  const end = has('endDate') ? value.endDate : current.endDate;
  if (start && end && end < start) errors.push('End date cannot be before the start date.');

  if (has('priority')) {
    const n = Number(input.priority);
    if (!Number.isInteger(n) || n < -100 || n > 100) errors.push('Priority must be a whole number from -100 to 100.');
    else value.priority = n;
  }

  for (const k of ['name', 'tamilName', 'greeting', 'headline', 'subtitle', 'offerText', 'ctaText', 'cartMessage']) {
    if (!has(k)) continue;
    const v = input[k] === null || input[k] === undefined ? '' : String(input[k]).trim();
    if (v.length > LIMITS[k]) errors.push(`${k} can be at most ${LIMITS[k]} characters.`);
    else if (k === 'name' && !v) errors.push('Name is required.');
    else value[k] = v || null;
  }

  if (has('ctaLink')) {
    const v = input.ctaLink === null || input.ctaLink === undefined ? '' : String(input.ctaLink).trim();
    if (v && (v.length > LIMITS.ctaLink || !(IN_APP_ROUTE.test(v) || isHttpsUrl(v)))) errors.push('Button link must be an app screen starting with / (for example /deals) or a full https:// link.');
    else value.ctaLink = v || null;
  }

  if (has('cartGoalAmount')) {
    const raw = input.cartGoalAmount;
    if (raw === null || raw === undefined || raw === '') value.cartGoalAmount = null;
    else {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 1 || n > 10000000) errors.push('Cart goal must be an amount from 1 to 1,00,00,000 (or empty).');
      else value.cartGoalAmount = Math.round(n * 100) / 100;
    }
  }

  if (has('screens')) {
    if (!input.screens || typeof input.screens !== 'object' || Array.isArray(input.screens)) errors.push('screens must be an object.');
    else {
      const base = { ...DEFAULT_SCREENS, ...parseJson(current.screens, {}) };
      value.screens = mergeKnown(SCREEN_KEYS, base, input.screens, (v, k) => {
        if (typeof v !== 'boolean') { errors.push(`screens.${k} must be true or false.`); return base[k]; }
        return v;
      });
    }
  }

  if (has('colors')) {
    if (!input.colors || typeof input.colors !== 'object' || Array.isArray(input.colors)) errors.push('colors must be an object.');
    else {
      const base = parseJson(current.colors, {});
      value.colors = mergeKnown(COLOR_KEYS, base, input.colors, (v, k) => {
        if (typeof v !== 'string' || !HEX.test(v.trim())) { errors.push(`Colour "${k}" must look like #FF9900.`); return base[k] ?? null; }
        return v.trim().toUpperCase();
      });
    }
  }

  if (has('animations')) {
    if (!input.animations || typeof input.animations !== 'object' || Array.isArray(input.animations)) errors.push('animations must be an object.');
    else {
      const base = parseJson(current.animations, {});
      value.animations = mergeKnown(SLOT_KEYS, base, input.animations, (v, k) => {
        if (v === undefined || v === null) return 'none';
        if (!ANIMATION_KEYS.includes(v)) { errors.push(`Unknown animation "${String(v).slice(0, 40)}" for ${k}.`); return base[k] ?? 'none'; }
        return v;
      });
    }
  }

  if (has('customLottie')) {
    if (!input.customLottie || typeof input.customLottie !== 'object' || Array.isArray(input.customLottie)) errors.push('customLottie must be an object.');
    else {
      const base = parseJson(current.customLottie, {});
      const merged = mergeKnown(SLOT_KEYS, base, input.customLottie, (v, k) => {
        const s = v === null || v === undefined ? '' : String(v).trim();
        if (!s) return null;
        if (s.length > LIMITS.url || !(LOTTIE_PATH.test(s) || isHttpsUrl(s))) { errors.push(`Custom animation for ${k} must be an uploaded Lottie file or a full https:// link.`); return base[k] ?? null; }
        return s;
      });
      value.customLottie = Object.fromEntries(Object.entries(merged).filter(([, v]) => v));
    }
  }

  if (has('giftSound')) {
    const s = input.giftSound === null || input.giftSound === undefined ? '' : String(input.giftSound).trim();
    if (s && !SOUND_PATH.test(s)) errors.push('The gift sound must be an uploaded sound file.');
    else value.giftSound = s || null;
  }

  return { errors, value };
};

/** mp3 | m4a | wav by the first bytes of the file (the types both Android and iOS play), else null */
export const detectSound = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const text = (from, to) => buf.toString('latin1', from, to);
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(4, 8) === 'ftyp') return 'm4a';
  // ID3 tag, or an MPEG audio frame (layer bits 00 would be raw AAC, which phones do not reliably play)
  if (text(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0)) return 'mp3';
  return null;
};

/**
 * Checks that an uploaded file is a Lottie animation the app can play: the main fields, a sane size and length,
 * and images (if any) embedded as data: URLs, because the app cannot load an image folder next to the JSON.
 */
export const validateLottie = (data) => {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['The file is not a Lottie animation (JSON object expected).'];
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!num(data.fr) || data.fr <= 0 || data.fr > 120) errors.push('Frame rate (fr) is missing or invalid.');
  if (!num(data.ip) || !num(data.op) || data.op <= data.ip) errors.push('Start / end frame (ip / op) are missing or invalid.');
  if (!num(data.w) || !num(data.h) || data.w <= 0 || data.h <= 0 || data.w > 4000 || data.h > 4000) errors.push('Width / height (w / h) are missing or larger than 4000.');
  if (!Array.isArray(data.layers) || data.layers.length === 0) errors.push('The animation has no layers.');
  if (!errors.length && (data.op - data.ip) / data.fr > 60) errors.push('The animation is longer than 60 seconds.');
  if (Array.isArray(data.assets)) {
    for (const a of data.assets) {
      if (a && typeof a === 'object' && !Array.isArray(a.layers) && typeof a.p === 'string' && !a.p.startsWith('data:image/')) {
        errors.push('The animation uses image files. Export it with images embedded (LottieFiles: "Lottie JSON", or Bodymovin "Include in json").');
        break;
      }
    }
  }
  return errors;
};

/** what the app gets (camelCase, JSON columns parsed, colours / animations filled from the preset when missing) */
export const toPublicTheme = (row) => {
  const r = plain(row);
  if (!r) return null;
  const preset = PRESET_BY_KEY[r.festivalKey] || {};
  return {
    id: r.id,
    key: r.festivalKey,
    name: r.name,
    tamilName: r.tamilName || null,
    emoji: preset.emoji || '🎉',
    greeting: r.greeting || null,
    headline: r.headline || null,
    subtitle: r.subtitle || null,
    offerText: r.offerText || null,
    ctaText: r.ctaText || null,
    ctaLink: r.ctaLink || null,
    cartMessage: r.cartMessage || null,
    cartGoalAmount: r.cartGoalAmount === null || r.cartGoalAmount === undefined ? null : Number(r.cartGoalAmount),
    screens: { ...DEFAULT_SCREENS, ...parseJson(r.screens, {}) },
    colors: { ...(preset.colors || {}), ...parseJson(r.colors, {}) },
    animations: { ...(preset.animations || {}), ...parseJson(r.animations, {}) },
    customLottie: parseJson(r.customLottie, {}),
    giftSound: r.giftSound || null,
    startDate: r.startDate || null,
    endDate: r.endDate || null,
    version: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
  };
};

// ─── data access ─────────────────────────────────────────────────────────────

const activeCache = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 5 });
export const clearFestivalCache = () => activeCache.clear();

const isMissingTable = (e) => /doesn't exist|ER_NO_SUCH_TABLE/i.test(e?.message || '') || e?.original?.code === 'ER_NO_SUCH_TABLE';

/** creates a row for every preset that has none yet (new presets appear without a migration) */
export const ensurePresets = async () => {
  const existing = await FestivalTheme.findAll({ attributes: ['festivalKey'], raw: true });
  const have = new Set(existing.map((r) => r.festivalKey));
  const missing = FESTIVAL_PRESETS.filter((p) => !have.has(p.key)).map(presetToRow);
  if (missing.length) await FestivalTheme.bulkCreate(missing, { ignoreDuplicates: true });
  return missing.length;
};

const loadActive = async (today) => {
  const rows = await FestivalTheme.findAll({ where: { isEnabled: true } });
  return toPublicTheme(pickActive(rows, today));
};

let warnedMissing = false;

// ─── public ──────────────────────────────────────────────────────────────────

/**
 * @desc    The festival theme the app shows today (or null)
 * @route   GET /api/festival-theme
 * @access  Public
 */
export const getActiveFestivalTheme = async (req, res) => {
  const today = shopToday();
  try {
    const data = await activeCache.wrap(today, () => loadActive(today));
    res.set('Cache-Control', 'public, max-age=60');
    res.status(200).json({ success: true, data, today });
  } catch (error) {
    if (isMissingTable(error)) {
      if (!warnedMissing) { console.warn('[festival-theme] table festival_themes is missing: run docs/sql/festival_themes.sql (the app shows no theme until then)'); warnedMissing = true; }
      return res.status(200).json({ success: true, data: null, today });
    }
    console.error('Get festival theme error:', error);
    // the app must keep working without a theme
    res.status(200).json({ success: true, data: null, today });
  }
};

// ─── admin ───────────────────────────────────────────────────────────────────

const adminRow = (row, today, activeId) => {
  const r = plain(row);
  const preset = PRESET_BY_KEY[r.festivalKey] || {};
  return { ...toPublicTheme(r), isEnabled: Boolean(r.isEnabled), priority: r.priority || 0, sortOrder: r.sortOrder || 0, status: themeStatus(r, today, activeId), month: preset.month || null, isPreset: Boolean(PRESET_BY_KEY[r.festivalKey]), updatedAt: r.updatedAt };
};

const listPayload = async () => {
  const today = shopToday();
  const rows = await FestivalTheme.findAll({ order: [['sortOrder', 'ASC'], ['id', 'ASC']] });
  const active = pickActive(rows, today);
  return {
    today,
    timezone: SHOP_TIMEZONE,
    activeId: active ? active.id : null,
    themes: rows.map((r) => adminRow(r, today, active ? active.id : null)),
    animations: FESTIVAL_ANIMATIONS,
    slots: ANIMATION_SLOTS,
    screens: SCREEN_KEYS,
    limits: { ...LIMITS, lottieMaxBytes: LOTTIE_MAX_BYTES, soundMaxBytes: SOUND_MAX_BYTES },
  };
};

const missingTableResponse = (res) => res.status(503).json({
  success: false,
  code: 'FESTIVAL_TABLE_MISSING',
  message: 'The festival_themes table does not exist yet. Run docs/sql/festival_themes.sql (or restart the backend with DB_SYNC on), then reload this page.',
});

/**
 * @desc    All festival themes with their status
 * @route   GET /api/admin/festival-themes
 * @access  Admin / subadmin (catalog.manage)
 */
export const listFestivalThemes = async (req, res) => {
  try {
    const added = await ensurePresets();
    if (added) clearFestivalCache();
    res.status(200).json({ success: true, data: await listPayload() });
  } catch (error) {
    if (isMissingTable(error)) return missingTableResponse(res);
    console.error('List festival themes error:', error);
    res.status(500).json({ success: false, message: 'Server error while loading festival themes' });
  }
};

/**
 * @desc    Change a festival theme (switch, dates, texts, colours, animations); only the fields sent change
 * @route   PUT /api/admin/festival-themes/:id
 * @access  Admin / subadmin (catalog.manage)
 */
export const updateFestivalTheme = async (req, res) => {
  try {
    const row = await FestivalTheme.findByPk(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Festival theme not found' });

    const { errors, value } = validateThemeUpdate(req.body || {}, plain(row));
    if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });
    if (!Object.keys(value).length) return res.status(400).json({ success: false, message: 'Nothing to change.' });

    const oldLottie = Object.values(parseJson(row.customLottie, {}));
    const oldSound = row.giftSound;
    const beforeAudit = Object.fromEntries(Object.keys(value).map((k) => [k, row.get(k)]));
    await row.update({ ...value, updatedBy: req.user?.id ?? null });
    clearFestivalCache();

    // uploaded animations that this row no longer uses (and no other row uses) are removed
    if (value.customLottie) {
      const kept = new Set(Object.values(value.customLottie));
      const dropped = oldLottie.filter((u) => LOTTIE_PATH.test(u) && !kept.has(u));
      if (dropped.length) await discardUnusedUploads(dropped.map((url) => ({ url })));
    }

    if (oldSound && value.giftSound !== undefined && value.giftSound !== oldSound) await discardUnusedUploads([{ url: oldSound }]);

    setAuditDetails(res, { entityId: row.id, before: beforeAudit, after: Object.fromEntries(Object.keys(value).map((k) => [k, row.get(k)])), details: { festival: row.festivalKey } });
    const payload = await listPayload();
    res.status(200).json({ success: true, message: 'Festival theme saved', data: payload, theme: payload.themes.find((t) => t.id === row.id) });
  } catch (error) {
    if (isMissingTable(error)) return missingTableResponse(res);
    console.error('Update festival theme error:', error);
    res.status(500).json({ success: false, message: 'Server error while saving the festival theme' });
  }
};

/**
 * @desc    Put the texts, colours and animations of a festival back to the defaults (switch and dates are kept)
 * @route   POST /api/admin/festival-themes/:id/reset
 * @access  Admin / subadmin (catalog.manage)
 */
export const resetFestivalTheme = async (req, res) => {
  try {
    const row = await FestivalTheme.findByPk(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Festival theme not found' });
    const preset = PRESET_BY_KEY[row.festivalKey];
    if (!preset) return res.status(400).json({ success: false, message: 'This festival has no default to reset to.' });

    const oldFiles = [...Object.values(parseJson(row.customLottie, {})), row.giftSound];
    const defaults = presetToRow(preset);
    const patch = Object.fromEntries(RESETTABLE_FIELDS.map((k) => [k, defaults[k]]));
    await row.update({ ...patch, name: preset.name, tamilName: preset.tamilName, updatedBy: req.user?.id ?? null });
    clearFestivalCache();
    const dropped = oldFiles.filter((u) => LOTTIE_PATH.test(u) || SOUND_PATH.test(u));
    if (dropped.length) await discardUnusedUploads(dropped.map((url) => ({ url })));

    setAuditDetails(res, { entityId: row.id, details: { festival: row.festivalKey, reset: true } });
    const payload = await listPayload();
    res.status(200).json({ success: true, message: 'Festival theme reset to default', data: payload, theme: payload.themes.find((t) => t.id === row.id) });
  } catch (error) {
    if (isMissingTable(error)) return missingTableResponse(res);
    console.error('Reset festival theme error:', error);
    res.status(500).json({ success: false, message: 'Server error while resetting the festival theme' });
  }
};

/**
 * @desc    Upload a Lottie animation (JSON) for a festival screen. The admin page reads the .json file and sends its content.
 * @route   POST /api/admin/festival-themes/lottie    body { fileName, data }   (data = the parsed JSON)
 * @access  Admin / subadmin (catalog.manage)
 * Stored as uploads/festival/<content hash>.json; saving the theme with that URL in customLottie makes the app use it.
 */
export const uploadFestivalLottie = async (req, res) => {
  try {
    let data = req.body?.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { return res.status(400).json({ success: false, message: 'The file is not valid JSON.' }); }
    }
    const errors = validateLottie(data);
    if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });

    const json = JSON.stringify(data);
    const bytes = Buffer.byteLength(json, 'utf8');
    if (bytes > LOTTIE_MAX_BYTES) return res.status(400).json({ success: false, message: `The animation is too large (${(bytes / 1024 / 1024).toFixed(2)} MB). Maximum is 1 MB.` });

    const name = `${crypto.createHash('sha256').update(json).digest('hex').slice(0, 24)}.json`;
    const dir = path.join(UPLOADS_DIR, LOTTIE_FOLDER);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, name), json, 'utf8');

    res.status(201).json({
      success: true,
      message: 'Animation uploaded',
      data: { url: `/uploads/${LOTTIE_FOLDER}/${name}`, size: bytes, width: data.w, height: data.h, seconds: Math.round(((data.op - data.ip) / data.fr) * 10) / 10, fileName: String(req.body?.fileName || '').slice(0, 120) || null },
    });
  } catch (error) {
    console.error('Upload festival Lottie error:', error);
    res.status(500).json({ success: false, message: 'Server error while uploading the animation' });
  }
};

/**
 * @desc    Upload the sound of the app's "you won a gift" screen for a festival
 * @route   POST /api/admin/festival-themes/sound    multipart, field "sound"
 * @access  Admin / subadmin (catalog.manage)
 * Stored as uploads/festival/<content hash>.<type>; saving the theme with that URL in giftSound makes the app use it.
 */
export const uploadFestivalSound = async (req, res) => {
  try {
    const buf = req.file?.buffer;
    const type = detectSound(buf);
    if (!type) return res.status(400).json({ success: false, message: 'Choose an MP3, M4A or WAV sound file.' });
    const name = `${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24)}.${type}`;
    const dir = path.join(UPLOADS_DIR, LOTTIE_FOLDER);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, name), buf);
    res.status(201).json({ success: true, message: 'Sound uploaded', data: { url: `/uploads/${LOTTIE_FOLDER}/${name}`, size: buf.length } });
  } catch (error) {
    console.error('Upload festival sound error:', error);
    res.status(500).json({ success: false, message: 'Server error while uploading the sound' });
  }
};

/**
 * @desc    Remove an uploaded animation or sound that was not saved (admin removed or replaced it before saving)
 * @route   DELETE /api/admin/festival-themes/lottie   body { url }
 * @access  Admin / subadmin (catalog.manage)
 * A file that a saved theme uses is kept.
 */
export const deleteFestivalLottie = async (req, res) => {
  const url = String(req.body?.url ?? '').trim();
  if (!LOTTIE_PATH.test(url) && !SOUND_PATH.test(url)) return res.status(400).json({ success: false, message: 'Not an uploaded festival file.' });
  await discardUnusedUploads([{ url }]);
  res.status(200).json({ success: true, message: 'File removed' });
};
