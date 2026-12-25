/**
 * LOG-012: server-side shipping address rules (before, only the web/mobile checkout screens enforced the delivery area).
 *
 * - Only the known fields are kept (name, phone, street, city, state, zipCode, country, lat, lng, landmark): arbitrary or huge
 *   client objects are never stored.
 * - Lengths are limited; the pincode must be 6 digits and, unless the restriction is switched off, in the serviceable list.
 * - A missing/invalid phone falls back to the customer's account phone.
 *
 * Serviceable pincodes: the same list the web and mobile checkouts use. Override without a code change with the env variable
 * SERVICEABLE_PINCODES="611001,611002,..." ; SERVICEABLE_PINCODES="*" switches the delivery-area check off.
 */
const DEFAULT_PINCODES = [
  '611001', '611003', '611002', '611111', '611108', '611104', '611105', '611106',
  '611110', '614806', '614810', '614807', '614808', '614809', '614404', '610001',
  '609701', '609702', '609307', '609309', '609313', '609001', '609801', '609117', '609110'
];

export const getServiceablePincodes = () => {
  const raw = process.env.SERVICEABLE_PINCODES;
  if (raw === undefined || String(raw).trim() === '') return DEFAULT_PINCODES;
  if (String(raw).trim() === '*') return null; // no restriction
  return String(raw).split(',').map((s) => s.trim()).filter((s) => /^\d{6}$/.test(s));
};

const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const coord = (v, lo, hi) => { const n = Number(v); return v !== null && v !== '' && v !== undefined && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

/** 10-digit Indian mobile number from "9876543210", "+91 98765 43210", "09876543210" ...; null when it is not one. */
export const normalizePhone = (v) => {
  const digits = String(v ?? '').replace(/\D/g, '');
  const last10 = digits.length >= 10 ? digits.slice(-10) : '';
  return /^[6-9]\d{9}$/.test(last10) && digits.length <= 13 ? last10 : null;
};

/**
 * @param raw           the address object from the request body
 * @param opts.fallbackPhone  account phone used when the address has no valid phone
 * @param opts.requireServiceable  false for billing addresses
 * @returns { ok: true, address } | { ok: false, message }
 */
export const sanitizeShippingAddress = (raw, { fallbackPhone = null, requireServiceable = true } = {}) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, message: 'Shipping address is required' };

  const name = text(raw.name, 100);
  const street = text(raw.street, 300);
  const city = text(raw.city, 100);
  const state = text(raw.state, 100);
  const zipCode = text(raw.zipCode ?? raw.pincode, 12);

  if (!name) return { ok: false, message: 'Name is required in the shipping address' };
  if (street.length < 3) return { ok: false, message: 'Street address is required in the shipping address' };
  if (!city) return { ok: false, message: 'City is required in the shipping address' };
  if (!state) return { ok: false, message: 'State is required in the shipping address' };
  if (!/^\d{6}$/.test(zipCode)) return { ok: false, message: 'A valid 6-digit pincode is required in the shipping address' };

  if (requireServiceable) {
    const list = getServiceablePincodes();
    if (list && !list.includes(zipCode)) {
      return { ok: false, code: 'PINCODE_NOT_SERVICEABLE', message: `Sorry, we do not deliver to pincode ${zipCode} yet.` };
    }
  }

  const phone = normalizePhone(raw.phone) || normalizePhone(fallbackPhone);
  if (!phone) return { ok: false, message: 'A valid phone number is required in the shipping address' };

  const address = {
    name, phone, street, city, state, zipCode,
    country: text(raw.country, 60) || 'India',
    lat: coord(raw.lat, -90, 90),
    lng: coord(raw.lng, -180, 180)
  };
  const landmark = text(raw.landmark, 200);
  if (landmark) address.landmark = landmark;
  return { ok: true, address };
};
