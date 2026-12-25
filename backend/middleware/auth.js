// middleware/auth.js
import { verifyToken } from '../utils/jwt.js';
import { isTokenRevoked } from '../utils/tokenRevocation.js'; // SEC-011
import { User } from '../models/index.js';

/**
 * SEC-010: the token is read only from "Authorization: Bearer <token>" or the auth cookie.
 * It is NOT accepted from the request body or the query string (those end up in access logs, browser history and Referer headers).
 */
export const extractToken = (req) => {
  const header = req.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const t = header.substring(7).trim();
    if (t) return t;
  }
  const cookieToken = req.cookies?.token;
  return typeof cookieToken === 'string' && cookieToken ? cookieToken : null;
};

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 * (SEC-010: no token, header, cookie or decoded-payload logging; failures log only the reason)
 */
export const authenticate = async (req, res, next) => {
  try {
    const token = extractToken(req);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided.'
      });
    }

    const decoded = verifyToken(token);

    // SEC-011: a token that was logged out / revoked is refused even though it has not expired
    if (await isTokenRevoked(decoded)) {
      return res.status(401).json({
        success: false,
        message: 'Session ended. Please login again.'
      });
    }

    // Check if user still exists
    const user = await User.findByPk(decoded.userId);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User no longer exists.'
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated.'
      });
    }

    // Attach user to request
    req.user = {
      id: user.id,
      phone: user.phone,
      slug: user.slug,
      role: user.role,
      isVerified: user.isVerified
    };
    req.token = decoded; // SEC-011: the verified payload (jti, iatMs, exp) for logout

    next();
  } catch (error) {
    console.warn(`[auth] ${req.method} ${String(req.originalUrl).split('?')[0]} rejected: ${error.message}`);

    let message = 'Invalid or expired token.';
    if (error.message === 'Token expired') {
      message = 'Token expired. Please login again.';
    } else if (error.message === 'Invalid token') {
      message = 'Invalid token format.';
    }

    return res.status(401).json({
      success: false,
      message: message
    });
  }
};

/**
 * Optional authentication middleware
 * Doesn't fail if no token, but attaches user if valid token exists
 */
export const optionalAuthenticate = async (req, res, next) => {
  try {
    const token = extractToken(req);

    if (!token) {
      return next(); // No token, continue without user
    }

    const decoded = verifyToken(token);
    if (await isTokenRevoked(decoded)) return next(); // SEC-011: revoked token = anonymous

    // Check if user still exists
    const user = await User.findByPk(decoded.userId);

    if (user && user.isActive) {
      // Attach user to request
      req.user = {
        id: user.id,
        phone: user.phone,
        slug: user.slug,
        role: user.role,
        isVerified: user.isVerified
      };
    }

    next();
  } catch (error) {
    // Invalid token, continue without user
    next();
  }
};

/**
 * Check if user is verified
 */
export const requireVerified = (req, res, next) => {
  if (!req.user || !req.user.isVerified) {
    return res.status(403).json({
      success: false,
      message: 'Account verification required.'
    });
  }
  next();
};

/**
 * Roles that can shop on the store (web + mobile app): customer accounts, and also admin/subadmin, so staff use
 * their one account on the store too and never need a separate customer signup.
 */
export const SHOPPER_ROLES = ['customer', 'admin', 'subadmin'];
export const isShopperRole = (role) => SHOPPER_ROLES.includes(role);

/**
 * Store (shopper) middleware: cart, orders, profile, reviews, coupons.
 * Allows customer, admin and subadmin. Admin-panel routes keep using requireAdmin / requirePermission.
 */
export const requireCustomer = (req, res, next) => {
  if (!req.user || !isShopperRole(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Customer account required.'
    });
  }
  next();
};

/**
 * Verified shopper middleware (same roles as requireCustomer)
 */
export const requireVerifiedCustomer = (req, res, next) => {
  if (!req.user || !isShopperRole(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Customer account required.'
    });
  }

  if (!req.user.isVerified) {
    return res.status(403).json({
      success: false,
      message: 'Account verification required.'
    });
  }
  next();
};

/**
 * Admin middleware
 * Checks if user has admin role
 */
export const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin privileges required.'
    });
  }
  next();
};

/**
 * Admin or Subadmin middleware
 * Checks if user has admin or subadmin role
 */
export const requireAdminOrSubadmin = (req, res, next) => {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'subadmin')) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Admin or Subadmin privileges required.'
    });
  }
  next();
};