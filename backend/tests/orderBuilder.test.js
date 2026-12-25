import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// TECH-004: the order-building rules shared by createOrder (COD) and initiatePaymentHandler (online)
const B = await import('../utils/orderBuilder.js');
const { Product, Gift, GiftCadre } = await import('../models/index.js');

const product = (over = {}) => ({
  id: 1, name: 'Fan', code: 'F1', price: 1000, discountPrice: null, variant: null,
  stock: JSON.stringify({ Red: 5, Blue: 0 }),
  images: [{ url: '/img/fan.jpg' }],
  colorsAndImages: { Red: [{ type: 'extra', url: '/r2.jpg' }, { type: 'main', url: '/r1.jpg' }], Blue: [{ type: 'main', url: '/b1.jpg' }] },
  ...over,
});

test('parseCartItems / filterValidCartItems: JSON string, array, garbage and corrupted lines', () => {
  assert.deepEqual(B.parseCartItems('[{"productId":1}]'), [{ productId: 1 }]);
  assert.deepEqual(B.parseCartItems([{ productId: 2 }]), [{ productId: 2 }]);
  assert.deepEqual(B.parseCartItems('not json'), []);
  assert.deepEqual(B.parseCartItems(null), []);
  assert.deepEqual(B.parseCartItems('{"a":1}'), []);
  const valid = B.filterValidCartItems([{ productId: 1 }, { productId: 'undefined' }, { productId: 'null' }, { productId: 'abc' }, {}, null, { productId: '7' }]);
  assert.deepEqual(valid, [{ productId: 1 }, { productId: '7' }]);
  assert.deepEqual(B.filterValidCartItems(undefined), []);
});

test('shipping cost, final amount and shop switches', () => {
  assert.equal(B.shippingCostFor('express'), 99);
  assert.equal(B.shippingCostFor('standard'), 0);
  assert.equal(B.shippingCostFor(undefined), 0);
  assert.equal(B.computeFinalAmount({ totalPrice: 1000, shippingCost: 99, discountAmount: 100 }), 999);
  assert.equal(B.computeFinalAmount({ totalPrice: 100, discountAmount: 500 }), 0); // never negative
  assert.equal(B.orderingDisabled(null), false);
  assert.equal(B.orderingDisabled({ enable_add_to_cart_btn: true }), false);
  for (const v of [false, 0, '0']) assert.equal(B.orderingDisabled({ enable_add_to_cart_btn: v }), true);
  assert.equal(B.onlineGiftsEnabled(null), true);
  assert.equal(B.onlineGiftsEnabled({ enableOnlineGifts: false }), false);
  assert.equal(B.onlineGiftsEnabled({ enableOnlineGifts: true }), true);
});

test('resolveItemImage: colour main, colour first, product image, first colour fallback, none', () => {
  const p = product();
  assert.equal(B.resolveItemImage(p, 'Red'), '/r1.jpg');
  assert.equal(B.resolveItemImage(p, 'Blue'), '/b1.jpg');
  assert.equal(B.resolveItemImage(p, undefined), '/img/fan.jpg');
  assert.equal(B.resolveItemImage(product({ colorsAndImages: { Red: [{ type: 'extra', url: '/x.jpg' }] } }), 'Red'), '/x.jpg');
  assert.equal(B.resolveItemImage(product({ images: [] }), undefined), '/r1.jpg'); // first colour's main image
  assert.equal(B.resolveItemImage(product({ images: [], colorsAndImages: null }), undefined), null);
});

test('buildOrderItems: prices (discount wins), totals, image, and the early errors', () => {
  const map = new Map([['1', product()], ['2', product({ id: 2, name: 'Lamp', price: 500, discountPrice: 400, stock: JSON.stringify({ Gold: 3 }) })]]);
  const ok = B.buildOrderItems([{ productId: 1, colorName: 'Red', quantity: 2 }, { productId: '2', colorName: 'Gold', quantity: 1 }], map);
  assert.equal(ok.ok, true);
  assert.equal(ok.totalPrice, 2400);
  assert.deepEqual(ok.orderItems[0], {
    productId: 1, name: 'Fan', code: 'F1', price: 1000, quantity: 2, colorName: 'Red', total: 2000, image: '/r1.jpg', variant: null,
  });
  assert.equal(ok.orderItems[1].price, 400);

  const missing = B.buildOrderItems([{ productId: 9, quantity: 1 }], map);
  assert.deepEqual([missing.ok, missing.status, missing.message], [false, 404, 'Product 9 not found']);
  const oos = B.buildOrderItems([{ productId: 1, colorName: 'Blue', quantity: 1 }], map);
  assert.equal(oos.ok, false); assert.equal(oos.status, 400);
  const tooMany = B.buildOrderItems([{ productId: 1, colorName: 'Red', quantity: 6 }], map);
  assert.equal(tooMany.ok, false); assert.equal(tooMany.status, 400);
});

test('loadProductsById: one batched query, de-duplicated ids', async () => {
  const orig = Product.findAll; const calls = [];
  Product.findAll = async (opts) => { calls.push(opts); return [{ id: 1 }, { id: 2 }]; };
  try {
    const map = await B.loadProductsById([{ productId: 1 }, { productId: '1' }, { productId: 2 }], 'tx');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].where.id, [1, '1', 2]);
    assert.equal(calls[0].transaction, 'tx');
    assert.equal(map.get('2').id, 2);
    assert.equal((await B.loadProductsById([], 'tx')).size, 0);
    assert.equal(calls.length, 1); // no query for an empty cart
  } finally { Product.findAll = orig; }
});

test('assignOrderGift: cadre by amount, won / lost / gifts disabled', async () => {
  const orig = Gift.findAll; const origCadres = GiftCadre.findAll; const seen = [];
  GiftCadre.findAll = async () => []; // master still empty: the default cadres apply
  Gift.findAll = async (opts) => { seen.push(opts.where.cadre); return opts.where.cadre === 'Basic' ? [{ id: 10 }, { id: 11 }] : []; };
  try {
    const won = await B.assignOrderGift({ finalAmount: 999, shopInfo: null, transaction: 't', random: () => 0.99 });
    assert.deepEqual(won, { giftScanned: true, giftStatus: 'won', giftId: 11 });
    const lost = await B.assignOrderGift({ finalAmount: 6000, shopInfo: {}, transaction: 't' });
    assert.deepEqual(lost, { giftScanned: true, giftStatus: 'lost', giftId: null });
    const off = await B.assignOrderGift({ finalAmount: 999, shopInfo: { enableOnlineGifts: false } });
    assert.deepEqual(off, { giftScanned: false, giftStatus: 'pending', giftId: null });
    assert.deepEqual(seen, ['Basic', 'Economy']); // disabled shop never queries
    assert.equal((await B.drawGiftForAmount(999, undefined, () => 0)).id, 10); // used by the gift scan
  } finally { Gift.findAll = orig; GiftCadre.findAll = origCadres; }
});
