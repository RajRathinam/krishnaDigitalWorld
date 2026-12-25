/**
 * SEC-014: only these fields can be changed through the customer profile endpoints
 * (PUT /api/auth/me and PUT /api/users/profile). Everything else - isVerified, giftReceived, otpSendCount,
 * otpLastResetDate, slug, customerCode, expoPushToken, isActive, role, phone ... - is ignored.
 */
export const PROFILE_EDITABLE_FIELDS = ['name', 'email', 'dateOfBirth', 'address'];

/** Copy only the allowed fields (own properties) from a request body. */
export const pickProfileFields = (body) => {
  const out = {};
  if (!body || typeof body !== 'object') return out;
  for (const key of PROFILE_EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = body[key];
  }
  if (typeof out.name === 'string') out.name = out.name.trim().slice(0, 100);
  return out;
};
