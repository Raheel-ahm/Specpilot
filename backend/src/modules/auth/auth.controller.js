const User = require('../../models/User');
const PasswordReset = require('../../models/PasswordReset');
const { sendPasswordResetOtp } = require('../../services/emailService');
const {
  SESSION_COOKIE,
  OTP_EXPIRY_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  RESET_SESSION_EXPIRY_MS,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  setCsrfCookie,
  signResetSessionCookie,
  verifyResetSessionCookie,
  clearResetSessionCookie,
  generateSecureOtp,
  generateResetToken,
  hashOtp,
  hashResetToken,
  timingSafeHexEqual,
  maskEmail,
  CSRF_COOKIE,
} = require('./auth.service');
const {
  isGoogleOAuthConfigured,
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
} = require('./googleAuth.service');

function getClientUrl() {
  return (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '';
}

function appendAuditEntry(user, action, details, ipAddress) {
  user.auditLog = [
    { action, details, ipAddress, timestamp: new Date() },
    ...(user.auditLog || []).slice(0, 49),
  ];
}

function formatUserResponse(user) {
  const providers = Array.isArray(user.authProviders) && user.authProviders.length
    ? user.authProviders
    : user.googleId
    ? ['google']
    : ['local'];

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    authProviders: providers,
    emailVerified: Boolean(user.emailVerified),
    avatarUrl: user.avatarUrl || '',
    hasGoogleLinked: Boolean(user.googleId),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    passwordChangedAt: user.passwordChangedAt || null,
    recentActivity: (user.auditLog || []).slice(0, 5),
  };
}

exports.getCsrfToken = (req, res) => {
  const token = setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);
  return res.status(200).json({
    success: true,
    csrfToken: token,
  });
};

// POST /api/auth/register — Engineer/Manager registration only
exports.register = async (req, res, next) => {
  try {
    // Reject any attempt to escalate or specify an unauthorized role
    if (req.body.role !== undefined && String(req.body.role).trim().toLowerCase() !== 'engineer') {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ROLE',
        message: 'Unauthorized role assignment is not permitted. Public registration is restricted to Manager/Engineer accounts.',
      });
    }

    const { name, email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email address already exists.',
        field: 'email',
      });
    }

    // Role is ALWAYS enforced server-side as 'engineer'
    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      password,
      authProviders: ['local'],
      role: 'engineer',
    });
    appendAuditEntry(user, 'register', 'Manager account created', getClientIp(req));
    await user.save();

    const token = signSessionToken(user, false);
    setSessionCookie(res, token, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(201).json({
      success: true,
      message: 'Manager account created successfully.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/login — Engineer/Manager sign in
exports.login = async (req, res, next) => {
  try {
    const { email, password, rememberMe = false } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const passwordMatches = await user.comparePassword(password);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    if (user.role !== 'engineer') {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ROLE',
        message: 'This portal is restricted to Manager/Engineer accounts.',
      });
    }

    appendAuditEntry(
      user,
      'login',
      rememberMe ? 'Signed in (Remember Me enabled)' : 'Signed in (session)',
      getClientIp(req)
    );
    await user.save();

    const token = signSessionToken(user, Boolean(rememberMe));
    setSessionCookie(res, token, Boolean(rememberMe));
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/auth/me — Authenticated Engineer/Manager profile
exports.me = async (req, res) => {
  setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);
  return res.status(200).json({
    success: true,
    user: formatUserResponse(req.user),
  });
};

// POST /api/auth/logout — Clear session cookie
exports.logout = async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE];
    if (rawToken) {
      try {
        const decoded = verifySessionToken(rawToken);
        const user = await User.findById(decoded.userId);
        if (user) {
          appendAuditEntry(user, 'logout', 'Signed out', getClientIp(req));
          await user.save();
        }
      } catch {
        // Ignore expired/invalid token on logout; always clear cookies
      }
    }
    clearSessionCookie(res);
    clearResetSessionCookie(res);
    clearOAuthStateCookie(res);
    clearGoogleLinkCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (err) {
    clearSessionCookie(res);
    return next(err);
  }
};

async function issuePasswordResetOtp({ user, req }) {
  const now = new Date();

  // Invalidate any previous active reset records for this account
  await PasswordReset.updateMany(
    { userId: user._id, used: false, invalidated: false },
    { $set: { invalidated: true } }
  );

  const otp = generateSecureOtp();
  const resetDoc = new PasswordReset({
    userId: user._id,
    email: user.email,
    otpHash: 'pending',
    otpExpiresAt: new Date(now.getTime() + OTP_EXPIRY_MS),
    failedAttempts: 0,
    verified: false,
    used: false,
    invalidated: false,
    lastSentAt: now,
  });

  // Bind HMAC hash to userId + resetDoc._id + otp
  resetDoc.otpHash = hashOtp(user._id, resetDoc._id, otp);
  await resetDoc.save();

  try {
    await sendPasswordResetOtp({
      to: user.email,
      name: user.name,
      otp,
      expiresMinutes: Math.round(OTP_EXPIRY_MS / 60000),
    });
  } catch (emailErr) {
    // Roll back un-delivered OTP record so we never leave an orphaned active OTP or falsely claim success
    await PasswordReset.deleteOne({ _id: resetDoc._id }).catch(() => {});
    throw emailErr;
  }

  appendAuditEntry(user, 'password_reset_requested', 'Verification OTP sent via email', getClientIp(req));
  await user.save();

  return resetDoc;
}

// POST /api/auth/forgot-password
exports.forgotPassword = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const genericResponse = {
      success: true,
      message: 'If a registered Manager account exists for that email address, a 6-digit verification code has been sent.',
      maskedEmail: maskEmail(normalizedEmail),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
    };

    // Only allow password-based Manager/Engineer accounts to recover passwords through this portal
    // Google-only accounts without a local password do not receive a password-reset OTP
    const user = await User.findOne({ email: normalizedEmail, role: 'engineer' }).select('+password');
    if (!user || !user.password) {
      return res.status(200).json(genericResponse);
    }

    // Enforce 60-second resend cooldown
    const latest = await PasswordReset.findOne({ userId: user._id }).sort({ createdAt: -1 });
    if (latest && latest.lastSentAt) {
      const elapsedMs = Date.now() - latest.lastSentAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        return res.status(429).json({
          success: false,
          code: 'OTP_COOLDOWN',
          message: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
          retryAfterSeconds,
        });
      }
    }

    await issuePasswordResetOtp({ user, req });

    return res.status(200).json(genericResponse);
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/resend-otp
exports.resendOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const genericResponse = {
      success: true,
      message: 'If a registered Manager account exists for that email address, a new 6-digit verification code has been sent.',
      maskedEmail: maskEmail(normalizedEmail),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
    };

    const user = await User.findOne({ email: normalizedEmail, role: 'engineer' }).select('+password');
    if (!user || !user.password) {
      return res.status(200).json(genericResponse);
    }

    const latest = await PasswordReset.findOne({ userId: user._id }).sort({ createdAt: -1 });
    if (latest && latest.lastSentAt) {
      const elapsedMs = Date.now() - latest.lastSentAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        return res.status(429).json({
          success: false,
          code: 'OTP_COOLDOWN',
          message: `Please wait ${retryAfterSeconds} seconds before requesting a new code.`,
          retryAfterSeconds,
        });
      }
    }

    await issuePasswordResetOtp({ user, req });

    return res.status(200).json(genericResponse);
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/verify-otp
exports.verifyOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const submittedOtp = String(req.body.otp).trim();

    const user = await User.findOne({ email: normalizedEmail, role: 'engineer' });
    if (!user) {
      return res.status(400).json({
        success: false,
        code: 'OTP_INVALID',
        message: 'Invalid or expired verification code.',
      });
    }

    const resetDoc = await PasswordReset.findOne({ userId: user._id })
      .sort({ createdAt: -1 })
      .select('+otpHash');

    if (!resetDoc) {
      return res.status(400).json({
        success: false,
        code: 'OTP_INVALID',
        message: 'Invalid or expired verification code. Please request a new one.',
      });
    }

    if (resetDoc.used || resetDoc.verified) {
      return res.status(400).json({
        success: false,
        code: 'OTP_ALREADY_USED',
        message: 'This verification code has already been used. Please request a new code.',
      });
    }

    if (resetDoc.invalidated) {
      const exceeded = resetDoc.failedAttempts >= OTP_MAX_ATTEMPTS;
      return res.status(exceeded ? 429 : 400).json({
        success: false,
        code: exceeded ? 'OTP_MAX_ATTEMPTS' : 'OTP_INVALIDATED',
        message: exceeded
          ? 'Maximum verification attempts exceeded. Please request a new verification code.'
          : 'This verification code is no longer valid. Please request a new code.',
      });
    }

    const now = new Date();
    if (resetDoc.otpExpiresAt <= now) {
      await PasswordReset.updateOne({ _id: resetDoc._id }, { $set: { invalidated: true } });
      return res.status(400).json({
        success: false,
        code: 'OTP_EXPIRED',
        message: 'This verification code has expired. Please request a new code.',
      });
    }

    if (resetDoc.failedAttempts >= OTP_MAX_ATTEMPTS) {
      await PasswordReset.updateOne({ _id: resetDoc._id }, { $set: { invalidated: true } });
      return res.status(429).json({
        success: false,
        code: 'OTP_MAX_ATTEMPTS',
        message: 'Maximum verification attempts exceeded. Please request a new verification code.',
      });
    }

    const expectedHash = hashOtp(user._id, resetDoc._id, submittedOtp);
    const isMatch = timingSafeHexEqual(expectedHash, resetDoc.otpHash);

    if (!isMatch) {
      const updated = await PasswordReset.findOneAndUpdate(
        { _id: resetDoc._id, verified: false, used: false, invalidated: false },
        { $inc: { failedAttempts: 1 } },
        { new: true }
      );

      const attemptsUsed = updated ? updated.failedAttempts : resetDoc.failedAttempts + 1;
      const attemptsRemaining = Math.max(OTP_MAX_ATTEMPTS - attemptsUsed, 0);

      if (attemptsRemaining === 0) {
        await PasswordReset.updateOne({ _id: resetDoc._id }, { $set: { invalidated: true } });
        return res.status(429).json({
          success: false,
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Maximum verification attempts exceeded. Please request a new verification code.',
          attemptsRemaining: 0,
        });
      }

      return res.status(400).json({
        success: false,
        code: 'OTP_INCORRECT',
        message: `Incorrect verification code. ${attemptsRemaining} ${
          attemptsRemaining === 1 ? 'attempt' : 'attempts'
        } remaining.`,
        attemptsRemaining,
      });
    }

    // Consume OTP atomically and issue single-use short-lived reset authorization
    const resetToken = generateResetToken();
    const resetTokenHash = hashResetToken(user._id, resetDoc._id, resetToken);
    const resetTokenExpiresAt = new Date(now.getTime() + RESET_SESSION_EXPIRY_MS);

    const consumed = await PasswordReset.findOneAndUpdate(
      {
        _id: resetDoc._id,
        verified: false,
        used: false,
        invalidated: false,
        otpExpiresAt: { $gt: now },
      },
      {
        $set: {
          verified: true,
          verifiedAt: now,
          resetTokenHash,
          resetTokenExpiresAt,
        },
      },
      { new: true }
    );

    if (!consumed) {
      return res.status(400).json({
        success: false,
        code: 'OTP_ALREADY_USED',
        message: 'This verification code has already been used or expired. Please request a new code.',
      });
    }

    signResetSessionCookie(res, {
      resetId: resetDoc._id,
      userId: user._id,
      resetToken,
    });
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Verification code confirmed. You can now set a new password.',
      expiresInSeconds: Math.round(RESET_SESSION_EXPIRY_MS / 1000),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/auth/reset-session — Verify whether caller holds a valid reset authorization cookie
exports.checkResetSession = async (req, res, next) => {
  try {
    const payload = verifyResetSessionCookie(req);
    if (!payload) {
      return res.status(401).json({
        success: false,
        code: 'RESET_SESSION_INVALID',
        message: 'Password reset session is missing or expired. Please verify your email again.',
      });
    }

    const expectedTokenHash = hashResetToken(payload.userId, payload.resetId, payload.resetToken);
    const now = new Date();
    const resetDoc = await PasswordReset.findOne({
      _id: payload.resetId,
      userId: payload.userId,
      verified: true,
      used: false,
      invalidated: false,
      resetTokenExpiresAt: { $gt: now },
    }).select('+resetTokenHash');

    if (!resetDoc || !timingSafeHexEqual(expectedTokenHash, resetDoc.resetTokenHash || '')) {
      clearResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'RESET_SESSION_INVALID',
        message: 'Password reset session is invalid or has expired. Please start again.',
      });
    }

    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      maskedEmail: maskEmail(resetDoc.email),
      expiresAt: resetDoc.resetTokenExpiresAt,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/reset-password
exports.resetPassword = async (req, res, next) => {
  try {
    const payload = verifyResetSessionCookie(req);
    if (!payload) {
      clearResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'RESET_UNAUTHORIZED',
        message: 'Password reset authorization is missing or expired. Please verify your email again.',
      });
    }

    const expectedTokenHash = hashResetToken(payload.userId, payload.resetId, payload.resetToken);
    const now = new Date();

    // Atomic single-use claim prevents replay and concurrent reuse
    const claimed = await PasswordReset.findOneAndUpdate(
      {
        _id: payload.resetId,
        userId: payload.userId,
        verified: true,
        used: false,
        invalidated: false,
        resetTokenHash: expectedTokenHash,
        resetTokenExpiresAt: { $gt: now },
      },
      {
        $set: {
          used: true,
          usedAt: now,
          invalidated: true,
        },
      },
      { new: true }
    );

    if (!claimed) {
      clearResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'RESET_TOKEN_INVALID_OR_USED',
        message: 'Password reset authorization is invalid, expired, or has already been used.',
      });
    }

    const user = await User.findOne({ _id: payload.userId, role: 'engineer' }).select('+password');
    if (!user || !user.password) {
      clearResetSessionCookie(res);
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_RESET_NOT_AVAILABLE',
        message: 'Password reset is not available for this account.',
      });
    }

    user.password = req.body.password;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordChangedAt = now;
    appendAuditEntry(user, 'password_reset', 'Password updated via OTP recovery', getClientIp(req));
    await user.save();

    // Clear both reset cookie and any existing session cookie (do NOT auto-login)
    clearResetSessionCookie(res);
    clearSessionCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset successfully. Please sign in with your new password.',
    });
  } catch (err) {
    return next(err);
  }
};

/* ---------------- Google OAuth 2.0 / OIDC (Manager Portal Only) ---------------- */

async function resolveGoogleIdentity({ identity, req }) {
  // 1. Existing user already linked with this stable Google subject ID
  const byGoogleId = await User.findOne({ googleId: identity.googleId });
  if (byGoogleId) {
    if (byGoogleId.role !== 'engineer') {
      return { outcome: 'unauthorized_role' };
    }

    const providers = new Set(byGoogleId.authProviders || []);
    providers.add('google');
    byGoogleId.authProviders = Array.from(providers);
    byGoogleId.emailVerified = true;
    if (!byGoogleId.avatarUrl && identity.avatarUrl) {
      byGoogleId.avatarUrl = identity.avatarUrl;
    }

    appendAuditEntry(byGoogleId, 'google_login', 'Signed in with Google', getClientIp(req));
    await byGoogleId.save();
    return { outcome: 'authenticated', user: byGoogleId, isNewUser: false };
  }

  // 2. Existing user with matching email (must NOT auto-merge without reauthentication)
  const byEmail = await User.findOne({ email: identity.email }).select('+password');
  if (byEmail) {
    if (byEmail.role !== 'engineer') {
      return { outcome: 'unauthorized_role' };
    }
    if (byEmail.googleId && byEmail.googleId !== identity.googleId) {
      return { outcome: 'account_conflict' };
    }
    if (!byEmail.googleId && byEmail.password) {
      return { outcome: 'requires_linking', user: byEmail };
    }
    return { outcome: 'account_conflict' };
  }

  // 3. New Manager account created exclusively with 'engineer' role and NO fake password
  try {
    const newUser = new User({
      name: identity.name,
      email: identity.email,
      googleId: identity.googleId,
      authProviders: ['google'],
      emailVerified: true,
      avatarUrl: identity.avatarUrl,
      role: 'engineer',
    });
    appendAuditEntry(newUser, 'google_register', 'Manager account created with Google', getClientIp(req));
    await newUser.save();
    return { outcome: 'authenticated', user: newUser, isNewUser: true };
  } catch (err) {
    if (err.code === 11000) {
      return { outcome: 'duplicate_account' };
    }
    throw err;
  }
}

// GET /api/auth/google/start — Initiates OAuth 2.0 + PKCE + state + nonce redirect to Google
exports.googleStart = (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  const intent = req.query.intent === 'register' ? 'register' : 'login';
  const returnPath = intent === 'register' ? '/register' : '/login';

  if (!isGoogleOAuthConfigured()) {
    console.error('[GoogleAuth] Start blocked: Google OAuth credentials are not configured.');
    return res.redirect(`${getClientUrl()}${returnPath}?oauth_error=unavailable`);
  }

  try {
    const { state, nonce, codeVerifier, codeChallenge } = createPkceAndSecurityParams();
    setOAuthStateCookie(res, { state, nonce, codeVerifier, intent });
    const authUrl = buildGoogleAuthUrl({ state, nonce, codeChallenge });
    return res.redirect(authUrl);
  } catch (err) {
    console.error(`[GoogleAuth] Failed to initiate OAuth flow: ${err.message}`);
    clearOAuthStateCookie(res);
    return res.redirect(`${getClientUrl()}${returnPath}?oauth_error=unavailable`);
  }
};

// GET /api/auth/google/callback — Validates state, exchanges PKCE code, verifies ID token & nonce
exports.googleCallback = async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  const savedState = readOAuthStateCookie(req);
  const returnPath = savedState?.intent === 'register' ? '/register' : '/login';
  clearOAuthStateCookie(res);

  const redirectError = (code) => res.redirect(`${getClientUrl()}${returnPath}?oauth_error=${encodeURIComponent(code)}`);

  if (req.query.error) {
    const isCancelled = req.query.error === 'access_denied';
    return redirectError(isCancelled ? 'cancelled' : 'failed');
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  if (!savedState || !code || !state || !timingSafeStringEqual(state, savedState.state)) {
    console.error('[GoogleAuth] Callback rejected due to missing or mismatched OAuth state.');
    return redirectError('invalid_state');
  }

  try {
    const idToken = await exchangeAuthorizationCode({
      code,
      codeVerifier: savedState.codeVerifier,
    });

    const identity = await verifyGoogleIdToken(idToken, {
      expectedNonce: savedState.nonce,
    });

    const result = await resolveGoogleIdentity({ identity, req });

    if (result.outcome === 'unauthorized_role') {
      return redirectError('unauthorized_role');
    }
    if (result.outcome === 'account_conflict') {
      return redirectError('account_conflict');
    }
    if (result.outcome === 'duplicate_account') {
      return redirectError('duplicate_account');
    }

    if (result.outcome === 'requires_linking') {
      setGoogleLinkCookie(res, {
        userId: result.user._id,
        googleId: identity.googleId,
        email: identity.email,
        avatarUrl: identity.avatarUrl,
      });
      setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);
      return res.redirect(`${getClientUrl()}/link-google`);
    }

    const token = signSessionToken(result.user, false);
    setSessionCookie(res, token, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);
    return res.redirect(`${getClientUrl()}/dashboard`);
  } catch (err) {
    if (err.code === 'GOOGLE_EMAIL_UNVERIFIED') {
      return redirectError('unverified_email');
    }
    if (err.code === 'GOOGLE_TOKEN_EXPIRED') {
      return redirectError('expired');
    }
    console.error(`[GoogleAuth] Callback error (${err.code || 'ERROR'}): ${err.message}`);
    return redirectError('failed');
  }
};

// POST /api/auth/google/verify — Direct backend verification of a Google ID token (strict server validation)
exports.googleVerifyToken = async (req, res, next) => {
  try {
    const identity = await verifyGoogleIdToken(req.body.idToken);
    const result = await resolveGoogleIdentity({ identity, req });

    if (result.outcome === 'unauthorized_role') {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ROLE',
        message: 'This portal is restricted to Manager/Engineer accounts.',
      });
    }
    if (result.outcome === 'account_conflict') {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_CONFLICT',
        message: 'This email is already linked to a different Google account.',
      });
    }
    if (result.outcome === 'duplicate_account') {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_ACCOUNT',
        message: 'An account with this email or Google identity already exists.',
      });
    }
    if (result.outcome === 'requires_linking') {
      setGoogleLinkCookie(res, {
        userId: result.user._id,
        googleId: identity.googleId,
        email: identity.email,
        avatarUrl: identity.avatarUrl,
      });
      setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);
      return res.status(200).json({
        success: true,
        requiresLinking: true,
        message: 'An existing SpecPilot Manager account matches this email. Please verify your password to link Google.',
        maskedEmail: maskEmail(identity.email),
      });
    }

    const token = signSessionToken(result.user, false);
    setSessionCookie(res, token, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(result.isNewUser ? 201 : 200).json({
      success: true,
      isNewUser: result.isNewUser,
      message: result.isNewUser ? 'Manager account created with Google.' : 'Signed in with Google.',
      user: formatUserResponse(result.user),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/auth/google/link-session — Confirms active pending Google account-linking session
exports.getGoogleLinkSession = async (req, res, next) => {
  try {
    const payload = readGoogleLinkCookie(req);
    if (!payload) {
      return res.status(401).json({
        success: false,
        code: 'GOOGLE_LINK_SESSION_INVALID',
        message: 'Your Google account linking session has expired. Please click Continue with Google again.',
      });
    }

    const user = await User.findOne({ _id: payload.userId, role: 'engineer' }).select('+password');
    if (!user || !user.password || user.googleId) {
      clearGoogleLinkCookie(res);
      return res.status(401).json({
        success: false,
        code: 'GOOGLE_LINK_SESSION_INVALID',
        message: 'Account linking is no longer available for this session. Please sign in again.',
      });
    }

    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      name: user.name,
      email: user.email,
      maskedEmail: maskEmail(user.email),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/google/link — Reauthenticates existing password-based Manager before linking Google ID
exports.confirmGoogleLink = async (req, res, next) => {
  try {
    const payload = readGoogleLinkCookie(req);
    if (!payload) {
      clearGoogleLinkCookie(res);
      return res.status(401).json({
        success: false,
        code: 'GOOGLE_LINK_SESSION_INVALID',
        message: 'Your Google account linking session has expired. Please sign in with Google again.',
      });
    }

    const user = await User.findOne({ _id: payload.userId, role: 'engineer' }).select('+password');
    if (!user || !user.password) {
      clearGoogleLinkCookie(res);
      return res.status(401).json({
        success: false,
        code: 'GOOGLE_LINK_UNAVAILABLE',
        message: 'Unable to link this account. Please sign in again.',
      });
    }

    if (user.googleId) {
      clearGoogleLinkCookie(res);
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ALREADY_LINKED',
        message: 'A Google account is already linked to this SpecPilot account.',
      });
    }

    const passwordMatches = await user.comparePassword(req.body.password);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect password. Please enter your current SpecPilot password to confirm account linking.',
      });
    }

    const existingGoogleOwner = await User.findOne({ googleId: payload.googleId }).lean();
    if (existingGoogleOwner) {
      clearGoogleLinkCookie(res);
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_IN_USE',
        message: 'This Google account is already linked to another SpecPilot account.',
      });
    }

    const providers = new Set(user.authProviders || ['local']);
    providers.add('local');
    providers.add('google');

    user.googleId = payload.googleId;
    user.authProviders = Array.from(providers);
    user.emailVerified = true;
    if (!user.avatarUrl && payload.avatarUrl) {
      user.avatarUrl = payload.avatarUrl;
    }
    appendAuditEntry(user, 'google_account_linked', 'Linked Google account after password verification', getClientIp(req));
    await user.save();

    clearGoogleLinkCookie(res);
    const token = signSessionToken(user, false);
    setSessionCookie(res, token, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Your Google account has been linked securely.',
      user: formatUserResponse(user),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/google/link/cancel — Cancels pending Google link session
exports.cancelGoogleLink = (req, res) => {
  clearGoogleLinkCookie(res);
  return res.status(200).json({
    success: true,
    message: 'Google account linking cancelled.',
  });
};

// Exported for controlled integration testing
exports._resolveGoogleIdentity = resolveGoogleIdentity;
