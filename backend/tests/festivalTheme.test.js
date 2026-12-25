import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

const { sequelize, FestivalTheme } = await import('../models/index.js');
const C = await import('../controllers/festivalThemeController.js');
const P = await import('../utils/festivalPresets.js');
const R = await import('../routes/festivalThemeRoutes.js');

const mkRes = () => ({ statusCode: 200, locals: {}, headers: {}, set(k, v) { this.headers[k] = v; return this; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const row = (o) => ({ id: 1, festivalKey: 'pongal', name: 'Pongal', isEnabled: true, startDate: null, endDate: null, priority: 0, sortOrder: 10, updatedAt: new Date('2026-12-01T00:00:00Z'), ...o });

test.after(async () => { await sequelize.close().catch(() => {}); });

test('shopToday uses the shop time zone, not the server clock', () => {
  assert.equal(C.shopToday(new Date('2026-12-25T20:00:00Z'), 'Asia/Kolkata'), '2026-12-26');
  assert.equal(C.shopToday(new Date('2026-12-25T18:00:00Z'), 'Asia/Kolkata'), '2026-12-25');
});

test('live theme: switched on and inside its dates (both ends inclusive); priority, then latest start wins', () => {
  const today = '2027-01-14';
  assert.equal(C.isLiveOn(row({ startDate: '2027-01-14', endDate: '2027-01-14' }), today), true);
  assert.equal(C.isLiveOn(row({ startDate: '2027-01-15' }), today), false);
  assert.equal(C.isLiveOn(row({ endDate: '2027-01-13' }), today), false);
  assert.equal(C.isLiveOn(row({ isEnabled: false }), today), false);
  assert.equal(C.isLiveOn(row({}), today), true, 'no dates = on until switched off');

  const a = row({ id: 1, priority: 0, startDate: '2027-01-01' });
  const b = row({ id: 2, priority: 0, startDate: '2027-01-10' });
  const c = row({ id: 3, priority: 5, startDate: '2026-12-01' });
  assert.equal(C.pickActive([a, b], today).id, 2, 'more recent start wins on equal priority');
  assert.equal(C.pickActive([a, b, c], today).id, 3, 'higher priority wins');
  assert.equal(C.pickActive([row({ isEnabled: false })], today), null);

  assert.equal(C.themeStatus(c, today, 3), 'live');
  assert.equal(C.themeStatus(a, today, 3), 'waiting');
  assert.equal(C.themeStatus(row({ startDate: '2027-02-01' }), today, null), 'scheduled');
  assert.equal(C.themeStatus(row({ endDate: '2027-01-01' }), today, null), 'ended');
  assert.equal(C.themeStatus(row({ isEnabled: false }), today, null), 'off');
});

test('validateThemeUpdate: only sent fields change, combined date rule uses the stored value', () => {
  const current = row({ startDate: '2027-01-10', colors: JSON.stringify({ primary: '#111111', secondary: '#222222', accent: '#333333', background: '#444444', text: '#555555' }), animations: { home: 'diya' }, screens: { home: true, cart: false } });

  let r = C.validateThemeUpdate({ isEnabled: true }, current);
  assert.deepEqual(r, { errors: [], value: { isEnabled: true } });

  r = C.validateThemeUpdate({ endDate: '2027-01-05' }, current);
  assert.match(r.errors[0], /before the start date/);
  r = C.validateThemeUpdate({ startDate: '2027-02-30' }, current);
  assert.match(r.errors[0], /real date/);
  r = C.validateThemeUpdate({ startDate: '', endDate: '2027-01-05' }, current);
  assert.deepEqual(r.value, { startDate: null, endDate: '2027-01-05' });

  r = C.validateThemeUpdate({ colors: { primary: '#abcdef' } }, current);
  assert.equal(r.errors.length, 0);
  assert.equal(r.value.colors.primary, '#ABCDEF');
  assert.equal(r.value.colors.text, '#555555', 'other colours kept (JSON string column parsed)');
  assert.match(C.validateThemeUpdate({ colors: { accent: 'red' } }, current).errors[0], /#FF9900/);

  r = C.validateThemeUpdate({ animations: { cart: 'gift_box' } }, current);
  assert.equal(r.value.animations.home, 'diya');
  assert.equal(r.value.animations.cart, 'gift_box');
  assert.equal(r.value.animations.shop, 'none', 'unset slot becomes none');
  assert.match(C.validateThemeUpdate({ animations: { home: '../x' } }, current).errors[0], /Unknown animation/);

  r = C.validateThemeUpdate({ screens: { shop: false } }, current);
  assert.deepEqual(r.value.screens, { home: true, shop: false, cart: false, account: true, intro: true });
  assert.match(C.validateThemeUpdate({ screens: { shop: 'no' } }, current).errors[0], /true or false/);

  assert.deepEqual(C.validateThemeUpdate({ ctaLink: '/product/abc?x=1' }, current).value, { ctaLink: '/product/abc?x=1' });
  assert.match(C.validateThemeUpdate({ ctaLink: 'javascript:alert(1)' }, current).errors[0], /app screen/);
  assert.match(C.validateThemeUpdate({ ctaLink: 'http://x.com' }, current).errors[0], /https/);

  assert.deepEqual(C.validateThemeUpdate({ cartGoalAmount: '4999.999' }, current).value, { cartGoalAmount: 5000 });
  assert.deepEqual(C.validateThemeUpdate({ cartGoalAmount: '' }, current).value, { cartGoalAmount: null });
  assert.match(C.validateThemeUpdate({ cartGoalAmount: -1 }, current).errors[0], /Cart goal/);

  r = C.validateThemeUpdate({ customLottie: { home: '/uploads/festival/0123456789abcdef01234567.json', cart: '', shop: 'https://cdn.example.com/a.json' } }, current);
  assert.deepEqual(r.value.customLottie, { home: '/uploads/festival/0123456789abcdef01234567.json', shop: 'https://cdn.example.com/a.json' });
  assert.match(C.validateThemeUpdate({ customLottie: { home: '/uploads/../.env' } }, current).errors[0], /uploaded Lottie/);

  assert.match(C.validateThemeUpdate({ headline: 'x'.repeat(81) }, current).errors[0], /at most 80/);
  assert.deepEqual(C.validateThemeUpdate({ headline: '  ' }, current).value, { headline: null });
  assert.match(C.validateThemeUpdate({ name: '' }, current).errors[0], /Name is required/);
  assert.match(C.validateThemeUpdate({ priority: 1.5 }, current).errors[0], /whole number/);
  assert.match(C.validateThemeUpdate({ isEnabled: 'yes' }, current).errors[0], /true or false/);
  assert.deepEqual(C.validateThemeUpdate({ festivalKey: 'hack', id: 9 }, current).value, {}, 'unknown fields are ignored');
});

test('validateLottie: needs the main fields; images must be embedded', () => {
  const ok = { v: '5.7.4', fr: 30, ip: 0, op: 90, w: 200, h: 200, layers: [{ ty: 4 }], assets: [{ id: 'c', layers: [] }, { id: 'i', p: 'data:image/png;base64,AAA' }] };
  assert.deepEqual(C.validateLottie(ok), []);
  assert.match(C.validateLottie({ ...ok, layers: [] })[0], /no layers/);
  assert.match(C.validateLottie({ ...ok, assets: [{ id: 'i', u: 'images/', p: 'img_0.png' }] })[0], /embedded/);
  assert.match(C.validateLottie({ ...ok, op: 0 })[0], /ip \/ op/);
  assert.match(C.validateLottie({ ...ok, op: 30 * 61 })[0], /60 seconds/);
  assert.match(C.validateLottie([])[0], /JSON object/);
});

test('toPublicTheme: JSON columns parsed, preset colours / animations fill gaps', () => {
  const t = C.toPublicTheme(row({ colors: '{"primary":"#000000"}', animations: null, screens: '{"intro":false}', cartGoalAmount: '5000.00', customLottie: '{"home":"/uploads/festival/a.json"}' }));
  assert.equal(t.key, 'pongal');
  assert.equal(t.colors.primary, '#000000');
  assert.equal(t.colors.secondary, P.PRESET_BY_KEY.pongal.colors.secondary);
  assert.equal(t.animations.home, 'pongal_pot');
  assert.deepEqual(t.screens, { home: true, shop: true, cart: true, account: true, intro: false });
  assert.equal(t.cartGoalAmount, 5000);
  assert.equal(t.customLottie.home, '/uploads/festival/a.json');
  assert.equal(t.emoji, '🌾');
});

test('presets: valid colours and animations; the app knows every animation name', () => {
  const keys = new Set();
  for (const p of P.FESTIVAL_PRESETS) {
    assert.ok(!keys.has(p.key), `duplicate ${p.key}`); keys.add(p.key);
    for (const c of P.COLOR_KEYS) assert.match(p.colors[c], /^#[0-9A-F]{6}$/i, `${p.key} ${c}`);
    for (const s of P.SLOT_KEYS) assert.ok(P.ANIMATION_KEYS.includes(p.animations[s]), `${p.key} ${s}`);
    const r = P.presetToRow(p);
    assert.equal(r.isEnabled, false, 'presets start switched off');
    assert.ok(C.validateThemeUpdate({ ctaLink: r.ctaLink }, r).errors.length === 0);
    for (const f of ['greeting', 'headline', 'subtitle', 'offerText', 'ctaText', 'cartMessage']) assert.ok(String(r[f]).length <= C.LIMITS[f], `${p.key} ${f} too long`);
  }
  const mobile = path.resolve(import.meta.dirname, '..', '..', 'mobile-app', 'constants', 'festivalAnimations.ts');
  if (fs.existsSync(mobile)) {
    const src = fs.readFileSync(mobile, 'utf8');
    for (const k of P.ANIMATION_KEYS.filter((k) => k !== 'none')) assert.match(src, new RegExp(`\\b${k}:`), `mobile app has no animation "${k}"`);
  }
});

test('routes: admin routes need catalog.manage and are audited; public route is open', () => {
  const guards = R.adminFestivalRouter.stack.filter((l) => !l.route).map((l) => l.handle.requiredPermission).filter(Boolean);
  assert.deepEqual(guards, ['catalog.manage']);
  const audited = R.adminFestivalRouter.stack.filter((l) => l.route).flatMap((l) => l.route.stack.map((s) => s.handle.auditedAction)).filter(Boolean);
  assert.deepEqual(audited.sort(), ['festival_theme.reset', 'festival_theme.update']);
  assert.ok(R.publicFestivalRouter.stack.some((l) => l.route?.path === '/' && l.route.methods.get));
});

test('GET /api/festival-theme: picks the live theme, cached; never fails the app', async () => {
  C.clearFestivalCache();
  let calls = 0;
  const today = C.shopToday();
  FestivalTheme.findAll = async () => { calls++; return [row({ id: 7, festivalKey: 'deepavali', name: 'Deepavali', startDate: today, endDate: today }), row({ id: 8, startDate: '2999-01-01' })]; };
  let res = mkRes();
  await C.getActiveFestivalTheme({}, res);
  assert.equal(res.body.data.id, 7);
  assert.equal(res.body.data.animations.intro, 'fireworks');
  await C.getActiveFestivalTheme({}, mkRes());
  assert.equal(calls, 1, 'second call from cache');

  C.clearFestivalCache();
  FestivalTheme.findAll = async () => { const e = new Error("Table 'x.festival_themes' doesn't exist"); throw e; };
  res = mkRes();
  await C.getActiveFestivalTheme({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data, null);
});

test('admin list seeds missing presets; update saves only valid changes and clears the cache', async () => {
  C.clearFestivalCache();
  const created = [];
  let stored = [row({ id: 1 })];
  FestivalTheme.findAll = async (opts) => (opts?.attributes ? stored.map((r) => ({ festivalKey: r.festivalKey })) : stored);
  FestivalTheme.bulkCreate = async (rows) => { created.push(...rows); stored = [...stored, ...rows.map((r, i) => ({ ...r, id: 100 + i }))]; return rows; };
  let res = mkRes();
  await C.listFestivalThemes({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(created.length, P.FESTIVAL_PRESETS.length - 1, 'every preset except the existing pongal row');
  assert.equal(res.body.data.themes.length, P.FESTIVAL_PRESETS.length);
  assert.ok(res.body.data.animations.some((a) => a.key === 'kolam'));

  const target = { ...row({ id: 1, isEnabled: false }), get(k) { if (typeof k === 'string') return this[k]; const { get, update, ...rest } = this; return rest; }, async update(v) { Object.assign(this, v); } };
  FestivalTheme.findByPk = async (id) => (Number(id) === 1 ? target : null);
  stored = [target];
  res = mkRes();
  await C.updateFestivalTheme({ params: { id: '1' }, body: { isEnabled: true, endDate: '2026-01-01', startDate: '2026-02-01' }, user: { id: 3 } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(target.isEnabled, false, 'nothing saved on a validation error');

  res = mkRes();
  await C.updateFestivalTheme({ params: { id: '1' }, body: { isEnabled: true, headline: 'Pongal 2027' }, user: { id: 3 } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(target.isEnabled, true);
  assert.equal(target.headline, 'Pongal 2027');
  assert.equal(target.updatedBy, 3);
  assert.equal(res.body.theme.status, 'live');
  assert.equal(res.locals.audit.after.headline, 'Pongal 2027');

  res = mkRes();
  await C.updateFestivalTheme({ params: { id: '99' }, body: { isEnabled: true } }, res);
  assert.equal(res.statusCode, 404);

  res = mkRes();
  await C.resetFestivalTheme({ params: { id: '1' }, user: { id: 3 } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(target.headline, P.PRESET_BY_KEY.pongal.headline);
  assert.equal(target.isEnabled, true, 'reset keeps the switch');
});

test('Lottie upload: validated, stored by content hash under uploads/festival', async () => {
  const data = { v: '5.7.4', fr: 30, ip: 0, op: 30, w: 100, h: 100, layers: [{ ty: 4, nm: 'x' }] };
  let res = mkRes();
  await C.uploadFestivalLottie({ body: { fileName: 'a.json', data } }, res);
  assert.equal(res.statusCode, 201);
  assert.match(res.body.data.url, C.LOTTIE_PATH);
  const { UPLOADS_DIR } = await import('../config/uploadPaths.js');
  const file = path.join(UPLOADS_DIR, 'festival', path.basename(res.body.data.url));
  assert.ok(fs.existsSync(file));
  fs.unlinkSync(file);

  res = mkRes();
  await C.uploadFestivalLottie({ body: { data: '{"not":"lottie"}' } }, res);
  assert.equal(res.statusCode, 400);
  res = mkRes();
  await C.uploadFestivalLottie({ body: { data: '{oops' } }, res);
  assert.equal(res.statusCode, 400);
  res = mkRes();
  await C.uploadFestivalLottie({ body: { data: { ...data, layers: [{ ty: 4, nm: 'x'.repeat(1024 * 1024) }] } } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /too large/);

  res = mkRes();
  await C.deleteFestivalLottie({ body: { url: '/uploads/products/x.jpg' } }, res);
  assert.equal(res.statusCode, 400, 'only festival animations can be removed here');
});

test('gift sound: only real MP3 / M4A / WAV files, stored by content hash; saved, sent to the app and reset', async () => {
  const pad = Buffer.alloc(32);
  const at = (bytes, offset = 0) => { const b = Buffer.from(pad); Buffer.from(bytes, 'latin1').copy(b, offset); return b; };
  const wav = Buffer.concat([at('RIFF'), pad]); wav.write('WAVE', 8, 'latin1');
  assert.equal(C.detectSound(wav), 'wav');
  assert.equal(C.detectSound(at('ID3')), 'mp3');
  assert.equal(C.detectSound(at('\xff\xfb')), 'mp3');
  assert.equal(C.detectSound(at('\xff\xf1')), null, 'raw AAC');
  assert.equal(C.detectSound(at('ftypM4A ', 4)), 'm4a');
  assert.equal(C.detectSound(at('<html>')), null);
  assert.equal(C.detectSound(undefined), null);

  let res = mkRes();
  await C.uploadFestivalSound({ file: { buffer: at('<script>') } }, res);
  assert.equal(res.statusCode, 400);
  res = mkRes();
  await C.uploadFestivalSound({ file: { buffer: at('ID3 unit test') } }, res);
  assert.equal(res.statusCode, 201);
  assert.match(res.body.data.url, C.SOUND_PATH);
  const { UPLOADS_DIR } = await import('../config/uploadPaths.js');
  fs.unlinkSync(path.join(UPLOADS_DIR, 'festival', path.basename(res.body.data.url)));

  const giftSound = '/uploads/festival/0123456789abcdef01234567.mp3';
  assert.deepEqual(C.validateThemeUpdate({ giftSound }, row({})).value, { giftSound });
  assert.deepEqual(C.validateThemeUpdate({ giftSound: '' }, row({})).value, { giftSound: null });
  for (const bad of ['https://x.com/a.mp3', '/uploads/festival/../a.mp3', '/uploads/festival/0123456789abcdef01234567.json']) assert.equal(C.validateThemeUpdate({ giftSound: bad }, row({})).errors.length, 1);
  assert.equal(C.toPublicTheme(row({ giftSound })).giftSound, giftSound);
  assert.equal(C.toPublicTheme(row({})).giftSound, null);
  assert.ok(P.RESETTABLE_FIELDS.includes('giftSound') && P.presetToRow(P.FESTIVAL_PRESETS[0]).giftSound === null);
});
