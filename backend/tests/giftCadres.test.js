import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GIFT_QR_SECRET = 'test-secret-test-secret';
const H = await import('../utils/giftHelper.js');
const Q = await import('../utils/giftQr.js');
const C = await import('../controllers/giftCadreController.js');
const G = await import('../controllers/giftController.js');
const { sequelize, Gift, GiftCadre, OfflineGiftClaim, User } = await import('../models/index.js');
const router = (await import('../routes/giftRoutes.js')).default;

const mkRes = () => ({ statusCode: 200, locals: {}, set() { return this; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const five = [
  { id: 3, code: 'Standard', name: 'Gold', maxAmount: '75000.00' }, { id: 1, code: 'Basic', name: 'Basic', maxAmount: '10000.00' },
  { id: 5, code: 'Platinum', name: 'Platinum', maxAmount: null }, { id: 2, code: 'Economy', name: 'Silver', maxAmount: '30000.00' },
  { id: 4, code: 'Premium', name: 'Premium', maxAmount: '150000.00' },
];

test.after(async () => { await sequelize.close().catch(() => {}); });

test('ranges: sorted, each starts where the one below ends, the upper amount is included', () => {
  const list = H.withRanges(five);
  assert.deepEqual(list.map((c) => [c.name, c.minAmount, c.maxAmount]), [['Basic', 0, 10000], ['Silver', 10000, 30000], ['Gold', 30000, 75000], ['Premium', 75000, 150000], ['Platinum', 150000, null]]);
  const at = (n) => H.cadreForAmount(list, n).name;
  assert.deepEqual([1, 10000, 10000.01, 30000, '75000.00', 150001, 9999999].map(at), ['Basic', 'Basic', 'Silver', 'Silver', 'Gold', 'Platinum', 'Platinum']);
});

test('defaults: same ranges as the old fixed store QR ones; used while the master is empty or its table is missing', async () => {
  const orig = GiftCadre.findAll;
  try {
    for (const findAll of [async () => [], async () => { throw Object.assign(new Error('x'), { original: { code: 'ER_NO_SUCH_TABLE' } }); }]) {
      GiftCadre.findAll = findAll;
      const list = await H.loadCadres();
      const at = (n) => H.cadreForAmount(list, n).code;
      assert.deepEqual([1, 5000, 5001, 10000, 25000, 50000, 75000, 100000, 100001].map(at), ['Basic', 'Basic', 'Economy', 'Economy', 'Standard', 'Premium', 'Elite', 'Luxury', 'Platinum']);
    }
    GiftCadre.findAll = async () => { throw new Error('connection lost'); };
    await assert.rejects(() => H.loadCadres(), /connection lost/);
  } finally { GiftCadre.findAll = orig; }
});

test('validateCadres: refuses lists that would leave an amount without exactly one cadre', () => {
  const ok = [{ key: 'a', id: 1, name: ' Basic ', maxAmount: '5000' }, { key: 'b', id: null, name: 'Top', maxAmount: null }];
  assert.deepEqual(H.validateCadres({ cadres: ok, removed: [{ id: 2, moveTo: 'b' }] }), {
    cadres: [{ key: 'a', id: 1, name: 'Basic', maxAmount: 5000 }, { key: 'b', id: null, name: 'Top', maxAmount: null }], removed: [{ id: 2, moveTo: 'b' }] });
  const err = (cadres, removed) => H.validateCadres({ cadres, removed }).error;
  assert.match(err([]), /at least one/);
  assert.match(err([ok[0]]), /highest cadre empty/);
  assert.match(err([{ ...ok[0], maxAmount: '' }, ok[1]]), /Only the highest/);
  assert.match(err([ok[0], { ...ok[0], key: 'c', id: 9, name: 'Other' }, ok[1]]), /same upper limit/);
  assert.match(err([{ ...ok[0], name: 'TOP' }, ok[1]]), /named/);
  assert.match(err([{ ...ok[0], name: ' ' }, ok[1]]), /needs a name/);
  for (const bad of ['abc', -1, 0, 10000001]) assert.match(err([{ ...ok[0], maxAmount: bad }, ok[1]]), /upper limit must be/);
  assert.match(err(ok, [{ id: 2, moveTo: 'nope' }]), /existing cadre/);
  assert.match(err(ok, [{ id: 1, moveTo: 'b' }]), /not valid/, 'kept and removed at once');
  assert.match(H.validateCadres(undefined).error, /list of cadres/);
});

test('QR: content is what the printed QRs always held; a new cadre never takes over a used code', () => {
  assert.deepEqual(JSON.parse(Q.buildQrPayload('Basic')), { secret: 'test-secret-test-secret', category: 'Basic' });
  assert.equal(H.newCadreCode('Mega Gold!', []), 'Mega-Gold');
  assert.equal(H.newCadreCode('basic', ['Basic', 'basic-2']), 'basic-3');
  assert.equal(H.newCadreCode('தங்கம்', []), 'Cadre');
});

test('routes: both cadre routes need gifts.manage (the QR holds the store secret) and come before /:id', () => {
  const routes = router.stack.filter((l) => l.route);
  const cadre = routes.filter((l) => l.route.path === '/cadres');
  assert.equal(cadre.length, 2);
  for (const l of cadre) assert.ok(l.route.stack.some((s) => s.handle.requiredPermission === 'gifts.manage'));
  for (const method of ['get', 'put']) assert.ok(routes.findIndex((l) => l.route.path === '/cadres' && l.route.methods[method]) < routes.findIndex((l) => l.route.path === '/:id' && l.route.methods[method]));
});

test('save: new cadres are refused while gifts.cadre is still the old fixed list', async () => {
  const orig = sequelize.query;
  sequelize.query = async () => [{ t: 'enum' }];
  try {
    const res = mkRes();
    await C.saveGiftCadres({ body: { cadres: [{ key: 'n', id: null, name: 'All', maxAmount: null }] } }, res);
    assert.equal(res.statusCode, 503); assert.match(res.body.message, /gift_cadres_and_sound\.sql/);
  } finally { sequelize.query = orig; }
});

test('store scan: follows the master; the QR of a removed cadre and a wrong amount are refused', async () => {
  const orig = [GiftCadre.findAll, OfflineGiftClaim.findOne, User.findByPk];
  GiftCadre.findAll = async () => five; OfflineGiftClaim.findOne = async () => null; User.findByPk = async () => ({ profileImage: '/x.jpg' });
  const scan = async (category, purchasedAmount) => { const res = mkRes(); await G.scanOfflineGift({ user: { id: 1 }, body: { billNumber: 'B1', purchasedAmount, secretKey: Q.buildQrPayload(category) } }, res); return res; };
  try {
    let res = await scan('Elite', '60000');
    assert.equal(res.body.code, 'INVALID_QR'); assert.match(res.body.message, /no longer in use/); assert.equal(res.body.reason, 'QR_RETIRED');
    res = await scan('Basic', '20000');
    assert.equal(res.body.code, 'INVALID_QR'); assert.match(res.body.message, /expected the Silver counter QR/);
    assert.equal(res.body.reason, 'AMOUNT_MISMATCH');
    assert.equal(res.body.detail, 'Your bill amount is ₹20,000, but you scanned the "Basic" QR. Please scan the "Silver" QR.');
    res = mkRes(); await G.scanOfflineGift({ user: { id: 1 }, body: { billNumber: 'B1', purchasedAmount: '20000', secretKey: '{"secret":"other","category":"Basic"}' } }, res);
    assert.equal(res.body.code, 'INVALID_QR'); assert.equal(res.body.reason, undefined, 'a foreign QR stays plain invalid');
  } finally { [GiftCadre.findAll, OfflineGiftClaim.findOne, User.findByPk] = orig; }
});
