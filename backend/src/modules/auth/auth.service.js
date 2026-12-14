const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const SESSION_COOKIE = 'specpilot_session';
const CLIENT_SESSION_COOKIE = 'specpilot_client_session';
const RESET_COOKIE = 'specpilot_reset';
const CLIENT_RESET_COOKIE = 'specpilot_client_reset';
const CSRF_COOKIE = 'specpilot_csrf';

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const RESET_SESSION_EXPIRY_MS = 10 * 60 * 1000;
const REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || /replace_with/i.test(secret)) {
    throw new Error('JWT_SECRET is missing or insecure in backend environment variables.');
  }
  return secret;
}

function getOtpSecret() {
  const secret = process.env.OTP_SECRET;
  if (!secret || secret.length < 32 || /replace_with/i.test(secret)) {
    throw new Error('OTP_SECRET is missing or insecure in backend environment variables.');
  }
  return secret;
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function signSessionToken(user, rememberMe = false) {
  const expiresIn = rememberMe
    ? process.env.JWT_REMEMBER_EXPIRES_IN || '30d'
    : process.env.JWT_EXPIRES_IN || '12h';

  return jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion || 0,
    },
    getJwtSecret(),
    { expiresIn }
  );
}

function verifySessionToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function setSessionCookie(res, token, rememberMe = false) {
  const options = {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  };
  if (rememberMe) {
    options.maxAge = REMEMBER_ME_MAX_AGE_MS;
  }
  res.cookie(SESSION_COOKIE, token, options);
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  });
}

function setClientSessionCookie(res, token, rememberMe = false) {
  const options = {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  };
  if (rememberMe) {
    options.maxAge = REMEMBER_ME_MAX_AGE_MS;
  }
  res.cookie(CLIENT_SESSION_COOKIE, token, options);
}

function clearClientSessionCookie(res) {
  res.clearCookie(CLIENT_SESSION_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  });
}

function setCsrfCookie(res, existingToken) {
  const token = existingToken || crypto.randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  });
  return token;
}

function signResetSessionCookie(res, { resetId, userId, resetToken }) {
  const signed = jwt.sign(
    {
      resetId: String(resetId),
      userId: String(userId),
      resetToken,
      purpose: 'password_reset',
    },
    getJwtSecret(),
    { expiresIn: '10m' }
  );

  res.cookie(RESET_COOKIE, signed, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: RESET_SESSION_EXPIRY_MS,
  });
}

function verifyResetSessionCookie(req) {
  const raw = req.cookies?.[RESET_COOKIE];
  if (!raw) return null;
  try {
    const decoded = jwt.verify(raw, getJwtSecret());
    if (decoded.purpose !== 'password_reset' || !decoded.resetId || !decoded.userId || !decoded.resetToken) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function clearResetSessionCookie(res) {
  res.clearCookie(RESET_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/auth',
  });
}

function signClientResetSessionCookie(res, { resetId, userId, resetToken }) {
  const signed = jwt.sign(
    {
      resetId: String(resetId),
      userId: String(userId),
      resetToken,
      purpose: 'client_password_reset',
    },
    getJwtSecret(),
    { expiresIn: '10m' }
  );

  res.cookie(CLIENT_RESET_COOKIE, signed, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/client/auth',
    maxAge: RESET_SESSION_EXPIRY_MS,
  });
}

function verifyClientResetSessionCookie(req) {
  const raw = req.cookies?.[CLIENT_RESET_COOKIE];
  if (!raw) return null;
  try {
    const decoded = jwt.verify(raw, getJwtSecret());
    if (
      decoded.purpose !== 'client_password_reset' ||
      !decoded.resetId ||
      !decoded.userId ||
      !decoded.resetToken
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function clearClientResetSessionCookie(res) {
  res.clearCookie(CLIENT_RESET_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/client/auth',
  });
}

function generateSecureOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function generateResetToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashOtp(userId, resetId, otp) {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`otp:${String(userId)}:${String(resetId)}:${String(otp)}`)
    .digest('hex');
}

function hashResetToken(userId, resetId, token) {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`reset:${String(userId)}:${String(resetId)}:${String(token)}`)
    .digest('hex');
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function maskEmail(email) {
  const [local = '', domain = ''] = String(email).split('@');
  if (!domain) return '***';
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local[0]}${'*'.repeat(Math.min(Math.max(local.length - 2, 3), 6))}${local[local.length - 1]}@${domain}`;
}

module.exports = {
  SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  RESET_COOKIE,
  CLIENT_RESET_COOKIE,
  CSRF_COOKIE,
  OTP_EXPIRY_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  RESET_SESSION_EXPIRY_MS,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  setClientSessionCookie,
  clearClientSessionCookie,
  setCsrfCookie,
  signResetSessionCookie,
  verifyResetSessionCookie,
  clearResetSessionCookie,
  signClientResetSessionCookie,
  verifyClientResetSessionCookie,
  clearClientResetSessionCookie,
  generateSecureOtp,
  generateResetToken,
  hashOtp,
  hashResetToken,
  timingSafeHexEqual,
  maskEmail,
};
