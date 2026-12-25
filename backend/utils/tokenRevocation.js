/**
 * SEC-011: ending a session before its JWT expires.
 *  - revokeToken(decoded)        logout of THIS token (other devices stay logged in)
 *  - revokeAllUserTokens(userId) every token issued so far (role change, security reset)
 *  - isTokenRevoked(decoded)     checked by the auth middleware on every request (one indexed lookup)
 *  - purgeExpiredRevocations()   housekeeping
 * Tokens carry jti (unique id) and iatMs (issue time in ms). Tokens from before this change have neither: their issue time falls back
 * to iat (seconds) and a logout of such a token revokes everything issued up to the end of that second.
 */
import { Op } from 'sequelize';
import { TokenRevocation } from '../models/index.js';

const issuedAtMs = (decoded) => Number(decoded.iatMs) || (Number(decoded.iat) || 0) * 1000;
const expiresAtOf = (decoded) => (decoded.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 30 * 24 * 3600 * 1000));

let warnedMissingTable = false;
const tableMissing = (error) => /ER_NO_SUCH_TABLE|doesn't exist/i.test(String(error && (error.original?.code || error.message)));

const warnMissing = () => {
  if (!warnedMissingTable) { warnedMissingTable = true; console.warn('[token-revocation] table token_revocations does not exist yet - restart the server so sequelize.sync() creates it'); }
};

// A write that cannot happen because the table is not there yet must not break logout or the admin action that triggered it.
const safeCreate = async (row) => {
  try { await TokenRevocation.create(row); return true; }
  catch (error) { if (tableMissing(error)) { warnMissing(); return false; } throw error; }
};

export const revokeToken = async (decoded) => {
  if (!decoded || !decoded.userId) return false;
  if (decoded.jti) return safeCreate({ userId: decoded.userId, jti: String(decoded.jti), expiresAt: expiresAtOf(decoded) });
  return safeCreate({ userId: decoded.userId, revokeBefore: issuedAtMs(decoded) + 999, expiresAt: expiresAtOf(decoded) });
};

export const revokeAllUserTokens = async (userId, { maxLifetimeMs = 31 * 24 * 3600 * 1000 } = {}) =>
  safeCreate({ userId, revokeBefore: Date.now(), expiresAt: new Date(Date.now() + maxLifetimeMs) });

export const isTokenRevoked = async (decoded) => {
  if (!decoded || !decoded.userId) return false;
  try {
    const or = [{ revokeBefore: { [Op.gte]: issuedAtMs(decoded) } }];
    if (decoded.jti) or.push({ jti: String(decoded.jti) });
    const hit = await TokenRevocation.findOne({ attributes: ['id'], where: { userId: decoded.userId, [Op.or]: or } });
    return !!hit;
  } catch (error) {
    if (tableMissing(error)) {
      // table not created yet (the server has not been restarted since the update): behave as before instead of locking everybody out
      warnMissing();
      return false;
    }
    throw error;
  }
};

export const purgeExpiredRevocations = async () => {
  try { return await TokenRevocation.destroy({ where: { expiresAt: { [Op.lt]: new Date() } } }); }
  catch (error) { if (!tableMissing(error)) console.error('[token-revocation] purge failed:', error.message); return 0; }
};
