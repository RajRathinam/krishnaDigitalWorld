// utils/jwt.js
import jwt from 'jsonwebtoken';
import crypto from 'crypto';

// SEC-012: no fallback secret. A server without a strong JWT_SECRET would sign tokens with a publicly known value, so it refuses to start.
export const MIN_JWT_SECRET_LENGTH = 32;
const KNOWN_PLACEHOLDERS = ['your-super-secret-jwt-key-change-this-in-production', 'secret', 'changeme', 'change-me'];
export const assertStrongJwtSecret = (secret) => {
  if (typeof secret !== 'string' || secret.length < MIN_JWT_SECRET_LENGTH || KNOWN_PLACEHOLDERS.includes(secret.trim().toLowerCase())) {
    throw new Error(`JWT_SECRET must be set in the environment and be at least ${MIN_JWT_SECRET_LENGTH} characters long (and not a placeholder value).`);
  }
  return secret;
};
const JWT_SECRET = assertStrongJwtSecret(process.env.JWT_SECRET);
const JWT_ALGORITHM = 'HS256'; // pinned for signing and verifying
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

/**
 * Generate JWT token
 */
export const generateToken = (user) => {
  const payload = {
    userId: user.id,
    phone: user.phone,
    slug: user.slug,
    role: user.role,
    isVerified: user.isVerified,
    iatMs: Date.now() // SEC-011: exact issue time, used to revoke "everything issued before X"
  };

  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: JWT_EXPIRES_IN,
    jwtid: crypto.randomUUID() // SEC-011: unique id of this token, so a logout can revoke just this one
  });
};

/**
 * Verify JWT token
 */
export const verifyToken = (token) => {
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new Error('Token expired');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new Error('Invalid token');
    }
    throw new Error('Invalid or expired token');
  }
};

/**
 * Decode token without verification
 */
export const decodeToken = (token) => {
  try {
    return jwt.decode(token);
  } catch (error) {
    console.error('JWT decode error:', error.message);
    throw new Error('Invalid token');
  }
};

/**
 * Generate refresh token
 */
export const generateRefreshToken = (user) => {
  const payload = {
    userId: user.id,
    phone: user.phone,
    type: 'refresh'
  };

  return jwt.sign(payload, JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    expiresIn: '30d'
  });
};

/**
 * Set token cookie
 */
export const setTokenCookie = (res, token, tokenName = 'token') => {
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 15 * 24 * 60 * 60 * 1000 // 15 days (the token itself expires per JWT_EXPIRES_IN)
  };

  res.cookie(tokenName, token, cookieOptions);
};

/**
 * Clear token cookie
 */
export const clearTokenCookie = (res, tokenName = 'token') => {
  res.clearCookie(tokenName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict'
  });
};