const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');

const GOOGLE_OAUTH_COOKIE = 'specpilot_google_oauth';
const GOOGLE_LINK_COOKIE = 'specpilot_google_link';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const LINK_SESSION_TTL_MS = 10 * 60 * 1000;
const VALID_GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

let cachedClient = null;
let cachedClientKey = null;

function isPlaceholder(val) {
  if (!val || !String(val).trim()) return true;
  const s = String(val).trim();
  return (
    /<[^>]+>/.test(s) ||
    /^your[_-]/i.test(s) ||
    /replace[_-]?with/i.test(s) ||
    s === 'your_google_client_id.apps.googleusercontent.com' ||
    s === 'your_google_client_secret'
  );
}

function getGoogleConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const callbackUrl = (
    process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback'
  ).trim();
  return { clientId, clientSecret, callbackUrl };
}

function isGoogleOAuthConfigured() {
  const cfg = getGoogleConfig();
  return !isPlaceholder(cfg.clientId) && !isPlaceholder(cfg.clientSecret) && Boolean(cfg.callbackUrl);
}

function isGoogleClientIdConfigured() {
  const cfg = getGoogleConfig();
  return !isPlaceholder(cfg.clientId);
}

function getOAuthClient({ requireSecret = true } = {}) {
  const cfg = getGoogleConfig();
  const ok = requireSecret ? isGoogleOAuthConfigured() : isGoogleClientIdConfigured();

  if (!ok) {
    console.error('[GoogleAuth] Google OAuth credentials are missing or contain placeholder values.');
    const err = new Error('Google Sign-In is temporarily unavailable. Please try again later.');
    err.status = 503;
    err.code = 'GOOGLE_OAUTH_NOT_CONFIGURED';
    throw err;
  }

  const key = `${cfg.clientId}:${requireSecret ? 'full' : 'id'}:${cfg.callbackUrl}`;
  if (cachedClient && cachedClientKey === key) {
    return { client: cachedClient, config: cfg };
  }

  cachedClient = new OAuth2Client(cfg.clientId, requireSecret ? cfg.clientSecret : undefined, cfg.callbackUrl);
  cachedClientKey = key;
  return { client: cachedClient, config: cfg };
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('Authentication service configuration error.');
  }
  return secret;
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function base64Url(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function createPkceAndSecurityParams() {
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(48));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  return { state, nonce, codeVerifier, codeChallenge };
}

function buildGoogleAuthUrl({ state, nonce, codeChallenge }) {
  const { client, config } = getOAuthClient({ requireSecret: true });
  return client.generateAuthUrl({
    redirect_uri: config.callbackUrl,
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
}

async function exchangeAuthorizationCode({ code, codeVerifier }) {
  const { client, config } = getOAuthClient({ requireSecret: true });
  try {
    const { tokens } = await client.getToken({
      code,
      codeVerifier,
      redirect_uri: config.callbackUrl,
    });
    if (!tokens || !tokens.id_token) {
      const err = new Error('Unable to verify your Google account. Please try again.');
      err.status = 401;
      err.code = 'GOOGLE_ID_TOKEN_MISSING';
      throw err;
    }
    // Intentionally return ONLY id_token — do not persist access or refresh tokens
    return tokens.id_token;
  } catch (err) {
    if (err.code === 'GOOGLE_ID_TOKEN_MISSING') throw err;
    console.error(`[GoogleAuth] Authorization code exchange failed: ${err.message}`);
    const wrapped = new Error('Google sign-in could not be completed. Please try again.');
    wrapped.status = 401;
    wrapped.code = 'GOOGLE_TOKEN_EXCHANGE_FAILED';
    throw wrapped;
  }
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyGoogleIdToken(idToken, { expectedNonce = null } = {}) {
  if (!idToken || typeof idToken !== 'string') {
    const err = new Error('Invalid Google authentication credential.');
    err.status = 401;
    err.code = 'GOOGLE_TOKEN_INVALID';
    throw err;
  }

  const { client, config } = getOAuthClient({ requireSecret: false });

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken,
      audience: config.clientId,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.error(`[GoogleAuth] ID token verification failed: ${err.message}`);
    const wrapped = new Error('Your Google credential is invalid or has expired. Please try again.');
    wrapped.status = 401;
    wrapped.code = 'GOOGLE_TOKEN_INVALID';
    throw wrapped;
  }

  if (!payload || !payload.sub || !payload.email) {
    const err = new Error('Incomplete Google account profile returned. Please try again.');
    err.status = 401;
    err.code = 'GOOGLE_PROFILE_INCOMPLETE';
    throw err;
  }

  if (!VALID_GOOGLE_ISSUERS.has(payload.iss)) {
    console.error(`[GoogleAuth] Unexpected token issuer: ${payload.iss}`);
    const err = new Error('Google token issuer verification failed.');
    err.status = 401;
    err.code = 'GOOGLE_ISSUER_INVALID';
    throw err;
  }

  if (payload.aud !== config.clientId) {
    console.error('[GoogleAuth] Audience mismatch on Google ID token.');
    const err = new Error('Google token audience verification failed.');
    err.status = 401;
    err.code = 'GOOGLE_AUDIENCE_INVALID';
    throw err;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSeconds) {
    const err = new Error('Your Google credential has expired. Please sign in again.');
    err.status = 401;
    err.code = 'GOOGLE_TOKEN_EXPIRED';
    throw err;
  }

  if (expectedNonce !== null && !timingSafeStringEqual(payload.nonce || '', expectedNonce)) {
    console.error('[GoogleAuth] Nonce mismatch detected during OIDC callback.');
    const err = new Error('Google sign-in security check failed. Please try again.');
    err.status = 401;
    err.code = 'GOOGLE_NONCE_MISMATCH';
    throw err;
  }

  if (payload.email_verified !== true) {
    const err = new Error('Your Google email address must be verified before signing in to SpecPilot.');
    err.status = 400;
    err.code = 'GOOGLE_EMAIL_UNVERIFIED';
    throw err;
  }

  const normalizedEmail = payload.email.toLowerCase().trim();
  const fallbackName = normalizedEmail.split('@')[0].replace(/[._-]+/g, ' ').trim() || 'SpecPilot Manager';
  const rawName = (payload.name || '').trim();
  const safeName = rawName.length >= 2 ? rawName.slice(0, 100) : fallbackName.slice(0, 100);

  return {
    googleId: String(payload.sub).trim(),
    email: normalizedEmail,
    name: safeName,
    avatarUrl: typeof payload.picture === 'string' ? payload.picture.trim() : '',
    emailVerified: true,
  };
}

function setOAuthStateCookie(res, { state, nonce, codeVerifier, intent }) {
  const signed = jwt.sign(
    {
      state,
      nonce,
      codeVerifier,
      intent: intent === 'register' ? 'register' : 'login',
      purpose: 'google_oauth_state',
    },
    getJwtSecret(),
    { expiresIn: '10m' }
  );

  res.cookie(GOOGLE_OAUTH_COOKIE, signed, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: OAUTH_STATE_TTL_MS,
  });
}

function readOAuthStateCookie(req) {
  const raw = req.cookies?.[GOOGLE_OAUTH_COOKIE];
  if (!raw) return null;
  try {
    const decoded = jwt.verify(raw, getJwtSecret());
    if (decoded.purpose !== 'google_oauth_state' || !decoded.state || !decoded.nonce || !decoded.codeVerifier) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function clearOAuthStateCookie(res) {
  res.clearCookie(GOOGLE_OAUTH_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/',
  });
}

function setGoogleLinkCookie(res, { userId, googleId, email, avatarUrl }) {
  const signed = jwt.sign(
    {
      userId: String(userId),
      googleId: String(googleId),
      email: String(email),
      avatarUrl: String(avatarUrl || ''),
      purpose: 'google_account_link',
    },
    getJwtSecret(),
    { expiresIn: '10m' }
  );

  res.cookie(GOOGLE_LINK_COOKIE, signed, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: LINK_SESSION_TTL_MS,
  });
}

function readGoogleLinkCookie(req) {
  const raw = req.cookies?.[GOOGLE_LINK_COOKIE];
  if (!raw) return null;
  try {
    const decoded = jwt.verify(raw, getJwtSecret());
    if (decoded.purpose !== 'google_account_link' || !decoded.userId || !decoded.googleId || !decoded.email) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function clearGoogleLinkCookie(res) {
  res.clearCookie(GOOGLE_LINK_COOKIE, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: 'lax',
    path: '/api/auth/google',
  });
}

module.exports = {
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_LINK_COOKIE,
  isGoogleOAuthConfigured,
  isGoogleClientIdConfigured,
  createPkceAndSecurityParams,
  buildGoogleAuthUrl,
  exchangeAuthorizationCode,
  verifyGoogleIdToken,
  timingSafeStringEqual,
  setOAuthStateCookie,
  readOAuthStateCookie,
  clearOAuthStateCookie,
  setGoogleLinkCookie,
  readGoogleLinkCookie,
  clearGoogleLinkCookie,
};
