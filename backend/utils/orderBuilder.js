// utils/orderBuilder.js
// TECH-004: one implementation of the order-building rules that createOrder (COD) and initiatePaymentHandler (online)
// used to duplicate: cart parsing, valid-line filter, shipping cost, item image, per-line pricing + stock check,
// final amount and the cadre-based gift assignment. The controllers keep their own HTTP responses / persistence.
import { Product, Gift } from '../models/index.js';
import { checkItemStock } from './stockService.js';
import { parseOrderItems } from './orderStock.js';
import { cadreForAmount, loadCadres } from './giftHelper.js';

export const EXPRESS_SHIPPING_COST = 99;

/** Cart items column -> array (JSON string, array or anything else -> []). Same rule as stored order items. */
export const parseCartItems = (raw) => parseOrderItems(raw);

/** A cart line is usable when it has a numeric product id (self-healing for corrupted carts). */
export const isValidCartItem = (item) =>
  !!item &&
  !!item.productId &&
  item.productId !== 'undefined' &&
  item.productId !== 'null' &&
  !Number.isNaN(parseInt(item.productId, 10));

export const filterValidCartItems = (items) => (Array.isArray(items) ? items : []).filter(isValidCartItem);

export const shippingCostFor = (deliveryType) => (deliveryType === 'express' ? EXPRESS_SHIPPING_COST : 0);

/** Image of the chosen colour (main, else first); otherwise the first product image; otherwise the first colour's main/first image. */
export const resolveItemImage = (product, colorName) => {
  const byColor = product?.colorsAndImages;
  if (colorName && byColor && byColor[colorName]) {
    const imgs = byColor[colorName];
    const main = imgs.find((img) => img.type === 'main');
    return main ? main.url : (imgs[0] ? imgs[0].url : null);
  }
  if (product?.images && product.images.length > 0) return product.images[0].url;
  if (byColor) {
    const firstColor = Object.keys(byColor)[0];
    if (firstColor && byColor[firstColor] && byColor[firstColor].length > 0) {
      const imgs = byColor[firstColor];
      const main = imgs.find((img) => img.type === 'main');
      return main ? main.url : imgs[0].url;
    }
  }
  return null;
};

/** One query for all products of the order (was one per line in the payment flow). Returns Map<String(id), Product>. */
export const loadProductsById = async (items, transaction) => {
  const ids = [...new Set(items.map((i) => i.productId))];
  if (!ids.length) return new Map();
  const products = await Product.findAll({ where: { id: ids }, transaction });
  return new Map(products.map((p) => [String(p.id), p]));
};

/**
 * Turn valid cart lines into order lines, validating product existence and (early, non-locking) stock.
 * Returns { ok: true, orderItems, totalPrice } or { ok: false, status, message }.
 * The authoritative locked stock check still happens in deductStock().
 */
export const buildOrderItems = (validItems, productById) => {
  const orderItems = [];
  let totalPrice = 0;

  for (const item of validItems) {
    const product = productById.get(String(item.productId)) || null;
    if (!product) return { ok: false, status: 404, message: `Product ${item.productId} not found` };

    const stockCheck = checkItemStock(product, item.colorName, item.quantity);
    if (!stockCheck.ok) return { ok: false, status: 400, message: stockCheck.message };

    const price = product.discountPrice || product.price;
    const total = price * item.quantity;

    orderItems.push({
      productId: product.id,
      name: product.name,
      code: product.code,
      price,
      quantity: item.quantity,
      colorName: item.colorName || null,
      total,
      image: resolveItemImage(product, item.colorName),
      variant: product.variant,
    });
    totalPrice += total;
  }

  return { ok: true, orderItems, totalPrice };
};

/** Never negative. No tax is charged (taxAmount stays 0). */
export const computeFinalAmount = ({ totalPrice, shippingCost = 0, taxAmount = 0, discountAmount = 0 }) =>
  Math.max(0, totalPrice + shippingCost + taxAmount - discountAmount);

export const onlineGiftsEnabled = (shopInfo) => (shopInfo ? shopInfo.enableOnlineGifts !== false : true);

/** The "order delivery partners / ordering" switch in shop settings (stored as bool, 0 or '0'). */
export const orderingDisabled = (shopInfo) =>
  !!shopInfo && (shopInfo.enable_add_to_cart_btn === false || shopInfo.enable_add_to_cart_btn === 0 || shopInfo.enable_add_to_cart_btn === '0');

/** A random active gift of the cadre that matches the order amount, or null when the cadre has none. */
export const drawGiftForAmount = async (finalAmount, transaction, random = Math.random) => {
  const cadre = cadreForAmount(await loadCadres(transaction), finalAmount).code;
  const gifts = await Gift.findAll({ where: { status: true, cadre }, ...(transaction ? { transaction } : {}) });
  return gifts.length > 0 ? gifts[Math.floor(random() * gifts.length)] : null;
};

/**
 * Cadre-based gift for an order: a random active gift of the cadre for the final amount.
 * Returns { giftScanned, giftStatus, giftId } ('won' with an id, 'lost' when the cadre has no gift, 'pending' when gifts are off).
 * Pass shopInfo = null to skip the shop switch (payment settlement of an order that was created with gifts pending).
 */
export const assignOrderGift = async ({ finalAmount, shopInfo, transaction, random = Math.random }) => {
  if (!onlineGiftsEnabled(shopInfo)) return { giftScanned: false, giftStatus: 'pending', giftId: null };
  const gift = await drawGiftForAmount(finalAmount, transaction, random);
  return gift
    ? { giftScanned: true, giftStatus: 'won', giftId: gift.id }
    : { giftScanned: true, giftStatus: 'lost', giftId: null };
};
