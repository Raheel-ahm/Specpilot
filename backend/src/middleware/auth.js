const crypto = require('crypto');
const User = require('../models/User');
const {
  SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  RESET_COOKIE,
  CLIENT_RESET_COOKIE,
  CSRF_COOKIE,
  verifySessionToken,
  clearSessionCookie,
  clearClientSessionCookie,
  setCsrfCookie,
} = require('../modules/auth/auth.service');

exports.ensureCsrfCookie = (req, res, next) => {
  if (!req.cookies?.[CSRF_COOKIE]) {
    setCsrfCookie(res);
  }
  next();
};

exports.verifyCsrf = (req, res, next) => {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return next();
  }

  const allowedOrigin = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  const origin = req.headers.origin;
  if (origin && origin.replace(/\/$/, '') !== allowedOrigin) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_ORIGIN_MISMATCH',
      message: 'Request origin is not allowed.',
    });
  }

  const hasAuthCookie = Boolean(
    req.cookies?.[SESSION_COOKIE] ||
      req.cookies?.[CLIENT_SESSION_COOKIE] ||
      req.cookies?.[RESET_COOKIE] ||
      req.cookies?.[CLIENT_RESET_COOKIE] ||
      req.cookies?.specpilot_google_link
  );
  if (!hasAuthCookie) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISSING',
      message: 'Security token is missing. Please refresh the page and try again.',
    });
  }

  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_INVALID',
      message: 'Security token verification failed. Please refresh the page and try again.',
    });
  }

  return next();
};

exports.protect = async (req, res, next) => {
  try {
    const portalHeader = String(req.headers['x-specpilot-portal'] || '').trim().toLowerCase();
    const isClientRoute = String(req.originalUrl || '').startsWith('/api/client');
    const useClientCookie = isClientRoute || portalHeader === 'client';

    let activeCookie = useClientCookie ? CLIENT_SESSION_COOKIE : SESSION_COOKIE;
    let token = req.cookies?.[activeCookie];

    // Backward-compatible fallback if a legacy client session is still stored in specpilot_session
    if (!token && useClientCookie && req.cookies?.[SESSION_COOKIE]) {
      activeCookie = SESSION_COOKIE;
      token = req.cookies[SESSION_COOKIE];
    }

    const clearActiveCookie = () => {
      if (activeCookie === CLIENT_SESSION_COOKIE) {
        clearClientSessionCookie(res);
      } else {
        clearSessionCookie(res);
      }
    };

    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in to continue.',
      });
    }

    let decoded;
    try {
      decoded = verifySessionToken(token);
    } catch (err) {
      clearActiveCookie();
      return res.status(401).json({
        success: false,
        code: err.name === 'TokenExpiredError' ? 'SESSION_EXPIRED' : 'INVALID_SESSION',
        message:
          err.name === 'TokenExpiredError'
            ? 'Your session has expired. Please sign in again.'
            : 'Invalid authentication session. Please sign in again.',
      });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      clearActiveCookie();
      return res.status(401).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'Your session is no longer valid. Please sign in again.',
      });
    }

    if ((user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
      clearActiveCookie();
      return res.status(401).json({
        success: false,
        code: 'SESSION_INVALIDATED',
        message: 'Your session was invalidated after a security update. Please sign in again.',
      });
    }

    req.user = user;
    req.auth = decoded;
    return next();
  } catch (err) {
    return next(err);
  }
};

exports.requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'You do not have permission to access this resource.',
    });
  }
  return next();
};

exports.engineerOnly = exports.requireRole('engineer');
exports.clientOnly = exports.requireRole('client');
