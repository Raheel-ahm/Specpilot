const mongoose = require('mongoose');
const User = require('../../models/User');
const Project = require('../../models/Project');
const ProjectInvitation = require('../../models/ProjectInvitation');
const ProjectFile = require('../../models/ProjectFile');
const RequirementCandidate = require('../../models/RequirementCandidate');
const PasswordReset = require('../../models/PasswordReset');
const ClientNotification = require('../../models/ClientNotification');
const Consultation = require('../consultation/consultation.model');
const { sendPasswordResetOtp } = require('../../services/emailService');
const {
  createClientNotification,
  appendProjectActivity,
  pushProjectActivity,
  isUserAuthorizedForProject,
} = require('../../services/notificationService');
const {
  CLIENT_SESSION_COOKIE,
  CSRF_COOKIE,
  OTP_EXPIRY_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  RESET_SESSION_EXPIRY_MS,
  signSessionToken,
  verifySessionToken,
  setClientSessionCookie,
  clearClientSessionCookie,
  signClientResetSessionCookie,
  verifyClientResetSessionCookie,
  clearClientResetSessionCookie,
  setCsrfCookie,
  generateSecureOtp,
  generateResetToken,
  hashOtp,
  hashResetToken,
  timingSafeHexEqual,
  maskEmail,
} = require('../auth/auth.service');
const { hashInviteToken } = require('../projects/projects.service');
const { validatePasswordRules } = require('./client.validation');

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

function formatClientUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: Boolean(user.emailVerified),
    activatedAt: user.createdAt,
    createdAt: user.createdAt,
    recentActivity: (user.auditLog || []).slice(0, 8),
  };
}

const CLIENT_VISIBLE_ACTIVITY_ACTIONS = new Set([
  'project_created',
  'project_updated',
  'client_account_activated',
  'client_project_joined',
  'files_uploaded',
  'file_deleted',
  'document_processed',
  'document_needs_review',
  'document_processing_failed',
  'requirement_shared',
  'requirement_unshared',
]);

function filterClientVisibleActivity(activityLog = [], limit = 15) {
  return (activityLog || [])
    .filter((entry) => CLIENT_VISIBLE_ACTIVITY_ACTIONS.has(entry?.action))
    .slice(0, limit)
    .map((entry) => ({
      id: entry._id ? entry._id.toString() : `act_${entry.timestamp}`,
      action: entry.action,
      title: entry.message,
      category: entry.category || 'project',
      type: entry.category || 'project',
      actorName: entry.actorName || '',
      timestamp: entry.timestamp,
    }));
}

function formatClientProject(project, fileStats = null, sharedRequirementsCount = 0, hasChat = false) {
  const stats = fileStats || { total: 0, documents: 0, images: 0 };
  return {
    id: project._id.toString(),
    projectId: project.projectId,
    name: project.name,
    description: project.description || '',
    status: project.status === 'completed' ? 'Completed' : 'Active',
    consultationStatus: hasChat ? 'Started' : 'Not Started',
    documentsCount: stats.documents,
    imagesCount: stats.images,
    filesCount: stats.total,
    sharedRequirementsCount: Number(sharedRequirementsCount) || 0,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    manager: project.engineerId
      ? {
          name: project.engineerId.name,
          email: project.engineerId.email,
          role: 'Requirements Manager / Engineer',
        }
      : {
          name: 'Assigned Manager',
          email: '',
          role: 'Requirements Manager / Engineer',
        },
  };
}

async function getClientProjectsWithStats(clientUserId, includeActivity = false) {
  const projects = await Project.find({
    $or: [{ clientId: clientUserId }, { clients: clientUserId }],
  })
    .populate('engineerId', 'name email role')
    .sort({ createdAt: -1 });

  const projectObjectIds = projects.map((p) => p._id);
  const statsMap = new Map();
  const sharedReqMap = new Map();
  const startedChats = new Set();

  if (projectObjectIds.length > 0) {
    const [agg, reqAgg, chats] = await Promise.all([
      // Counts and consultation state are scoped to this client's projects.
      ProjectFile.aggregate([
        { $match: { project: { $in: projectObjectIds } } },
        {
          $group: {
            _id: { project: '$project', category: '$category' },
            count: { $sum: 1 },
          },
        },
      ]),
      RequirementCandidate.aggregate([
        {
          $match: {
            project: { $in: projectObjectIds },
            sharedWithClient: true,
            reviewStatus: { $in: ['Accepted', 'Edited'] },
          },
        },
        { $group: { _id: '$project', count: { $sum: 1 } } },
      ]),
      Consultation.distinct('projectId', { clientId: clientUserId, projectId: { $in: projectObjectIds }, mode: 'chat' }),
    ]);
    for (const id of chats) startedChats.add(String(id));
    for (const row of agg) {
      const key = row._id.project.toString();
      const cur = statsMap.get(key) || { total: 0, documents: 0, images: 0 };
      if (row._id.category === 'image') cur.images += row.count;
      else cur.documents += row.count;
      cur.total = cur.documents + cur.images;
      statsMap.set(key, cur);
    }
    for (const row of reqAgg) {
      sharedReqMap.set(row._id.toString(), row.count);
    }
  }

  return projects.map((proj, index) => {
    const summary = formatClientProject(
      proj,
      statsMap.get(proj._id.toString()) || null,
      sharedReqMap.get(proj._id.toString()) || 0,
      startedChats.has(String(proj._id))
    );
    if (includeActivity && index === 0) {
      summary.recentActivity = filterClientVisibleActivity(proj.activityLog, 15);
    }
    return summary;
  });
}

async function getAuthenticatedClientFromCookie(req) {
  const rawToken = req.cookies?.[CLIENT_SESSION_COOKIE];
  if (!rawToken) return null;
  try {
    const decoded = verifySessionToken(rawToken);
    if (decoded.role !== 'client' || !decoded.userId) return null;
    const user = await User.findById(decoded.userId);
    if (!user || user.role !== 'client') return null;
    if ((user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) return null;
    return user;
  } catch {
    return null;
  }
}

// GET /api/client/invitations/:token — Validate invitation link & return state
exports.getInvitation = async (req, res, next) => {
  try {
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 16) {
      return res.status(404).json({
        success: false,
        state: 'invalid',
        code: 'INVITATION_INVALID',
        message: 'This invitation link is invalid.',
      });
    }

    const tokenHash = hashInviteToken(rawToken);
    const invitation = await ProjectInvitation.findOne({ tokenHash })
      .populate('project', 'projectId name description status')
      .populate('engineerId', 'name email');

    if (!invitation || !invitation.project) {
      return res.status(404).json({
        success: false,
        state: 'invalid',
        code: 'INVITATION_INVALID',
        message: 'This invitation link is invalid or cannot be verified.',
      });
    }

    const payload = {
      clientName: invitation.clientName,
      clientEmail: invitation.clientEmail,
      projectId: invitation.project.projectId,
      projectName: invitation.project.name,
      projectDescription: invitation.project.description || '',
      managerName: invitation.engineerId?.name || 'Project Manager',
      managerEmail: invitation.engineerId?.email || '',
      expiresAt: invitation.expiresAt,
    };

    if (invitation.status === 'accepted') {
      return res.status(409).json({
        success: false,
        state: 'already_accepted',
        code: 'INVITATION_ALREADY_ACCEPTED',
        message: 'This invitation has already been accepted.',
        invitation: payload,
      });
    }

    if (invitation.status === 'revoked') {
      return res.status(410).json({
        success: false,
        state: 'invalid',
        code: 'INVITATION_REVOKED',
        message: 'This invitation link is no longer valid. Please use the latest email from your Manager.',
        invitation: payload,
      });
    }

    if (invitation.status === 'expired' || invitation.expiresAt <= new Date()) {
      if (invitation.status !== 'expired') {
        invitation.status = 'expired';
        await invitation.save();
      }
      return res.status(410).json({
        success: false,
        state: 'expired',
        code: 'INVITATION_EXPIRED',
        message: 'This invitation link has expired. Please ask your Manager to resend it.',
        invitation: payload,
      });
    }

    const existingUser = await User.findOne({ email: invitation.clientEmail }).lean();
    if (existingUser && existingUser.role !== 'client') {
      return res.status(409).json({
        success: false,
        state: 'invalid',
        code: 'EMAIL_BELONGS_TO_MANAGER',
        message: 'This email address is associated with a Manager account and cannot be activated as a Client.',
      });
    }

    let authenticatedAsInvitedClient = false;
    if (existingUser) {
      const authedClient = await getAuthenticatedClientFromCookie(req);
      if (authedClient && String(authedClient._id) === String(existingUser._id)) {
        authenticatedAsInvitedClient = true;
      }
    }

    return res.status(200).json({
      success: true,
      state: existingUser ? 'existing_client' : 'valid',
      authenticatedAsInvitedClient,
      invitation: payload,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/invitations/:token/activate — Set Client password (new) or verify & link (existing)
exports.activateInvitation = async (req, res, next) => {
  try {
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 16) {
      return res.status(404).json({
        success: false,
        code: 'INVITATION_INVALID',
        message: 'This invitation link is invalid.',
      });
    }

    const tokenHash = hashInviteToken(rawToken);
    const now = new Date();

    const invitation = await ProjectInvitation.findOne({ tokenHash }).populate('project');

    if (!invitation || !invitation.project) {
      return res.status(404).json({
        success: false,
        code: 'INVITATION_INVALID',
        message: 'This invitation link is invalid.',
      });
    }

    if (invitation.status === 'accepted') {
      return res.status(409).json({
        success: false,
        code: 'INVITATION_ALREADY_ACCEPTED',
        message: 'This invitation has already been accepted. Please sign in to the Client Portal.',
      });
    }

    if (invitation.status === 'revoked') {
      return res.status(410).json({
        success: false,
        code: 'INVITATION_REVOKED',
        message: 'This invitation link is no longer valid.',
      });
    }

    if (invitation.status === 'expired' || invitation.expiresAt <= now) {
      invitation.status = 'expired';
      await invitation.save();
      return res.status(410).json({
        success: false,
        code: 'INVITATION_EXPIRED',
        message: 'This invitation link has expired. Please ask your Manager to resend it.',
      });
    }

    const existingUser = await User.findOne({ email: invitation.clientEmail }).select('+password');
    if (existingUser && existingUser.role !== 'client') {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_BELONGS_TO_MANAGER',
        message: 'This email address is registered as a Manager account and cannot be converted into a Client account.',
      });
    }

    let clientUser = existingUser;
    const isExistingClient = Boolean(existingUser);

    if (!isExistingClient) {
      const { password, confirmPassword } = req.body;
      const pwCheck = validatePasswordRules(password);
      if (!pwCheck.valid) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          field: 'password',
          message: pwCheck.errors[0],
        });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({
          success: false,
          code: 'VALIDATION_ERROR',
          field: 'confirmPassword',
          message: 'Passwords do not match.',
        });
      }
    } else {
      // Existing Client Account Security: require authenticated matching Client session OR valid existing password
      const authedClient = await getAuthenticatedClientFromCookie(req);
      const isMatchingSession = authedClient && String(authedClient._id) === String(existingUser._id);

      if (!isMatchingSession) {
        const submittedPassword = typeof req.body.password === 'string' ? req.body.password : '';
        if (!submittedPassword) {
          return res.status(401).json({
            success: false,
            code: 'AUTHENTICATION_REQUIRED',
            field: 'password',
            message: 'Please enter your existing Client password to verify your identity and accept this project invitation.',
          });
        }
        if (Buffer.byteLength(submittedPassword, 'utf8') > 72) {
          return res.status(401).json({
            success: false,
            code: 'INVALID_CREDENTIALS',
            field: 'password',
            message: 'Incorrect Client account password.',
          });
        }
        const passwordMatches = await existingUser.comparePassword(submittedPassword);
        if (!passwordMatches) {
          return res.status(401).json({
            success: false,
            code: 'INVALID_CREDENTIALS',
            field: 'password',
            message: 'Incorrect password. Please enter your existing Client account password.',
          });
        }
      }
    }

    // Atomically claim the single-use invitation to prevent replay/race conditions
    const claimed = await ProjectInvitation.findOneAndUpdate(
      {
        _id: invitation._id,
        status: 'pending',
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: 'accepted',
          acceptedAt: now,
        },
      },
      { new: true }
    );

    if (!claimed) {
      return res.status(409).json({
        success: false,
        code: 'INVITATION_ALREADY_ACCEPTED',
        message: 'This invitation has already been used or expired.',
      });
    }

    if (!isExistingClient) {
      clientUser = new User({
        name: invitation.clientName,
        email: invitation.clientEmail,
        password: req.body.password,
        role: 'client',
        authProviders: ['local'],
        emailVerified: true,
      });
      appendAuditEntry(
        clientUser,
        'client_account_activated',
        `Activated Client account for project ${invitation.project.projectId}`,
        getClientIp(req)
      );
      await clientUser.save();
    } else {
      appendAuditEntry(
        clientUser,
        'client_project_joined',
        `Accepted invitation for project ${invitation.project.projectId}`,
        getClientIp(req)
      );
      await clientUser.save();
    }

    await ProjectInvitation.updateOne({ _id: claimed._id }, { $set: { clientUserId: clientUser._id } });

    // Associate Client with project without losing existing members
    const projectUpdate = {
      $addToSet: { clients: clientUser._id },
    };
    if (!invitation.project.clientId) {
      projectUpdate.$set = { clientId: clientUser._id };
    }
    await Project.updateOne({ _id: invitation.project._id }, projectUpdate);

    const projectDoc = await Project.findById(invitation.project._id);
    if (projectDoc) {
      appendProjectActivity(projectDoc, {
        action: isExistingClient ? 'client_project_joined' : 'client_account_activated',
        message: isExistingClient
          ? `${clientUser.name} accepted the invitation and joined project ${projectDoc.projectId}`
          : `${clientUser.name} activated their Client account for project ${projectDoc.projectId}`,
        category: 'invitation',
        actor: clientUser,
      });
      await projectDoc.save();
    }

    await createClientNotification({
      userId: clientUser._id,
      project: invitation.project._id,
      projectId: invitation.project.projectId,
      category: 'invitation',
      title: isExistingClient ? 'Project Access Activated' : 'Client Account Activated',
      message: `You now have authorized access to project "${invitation.project.name}" (${invitation.project.projectId}).`,
    }).catch(() => {});

    return res.status(isExistingClient ? 200 : 201).json({
      success: true,
      isExistingClient,
      message: isExistingClient
        ? `Project ${invitation.project.projectId} has been added to your Client account.`
        : 'Your Client account has been activated. Please sign in with your new password.',
      clientEmail: clientUser.email,
      projectId: invitation.project.projectId,
      projectName: invitation.project.name,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/login — Client-only authentication (no public Client Sign Up)
exports.clientLogin = async (req, res, next) => {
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

    if (user.role !== 'client') {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ROLE',
        message: 'This portal is restricted to Client accounts. Managers should use the Manager Sign In page.',
      });
    }

    appendAuditEntry(
      user,
      'client_login',
      rememberMe ? 'Client signed in (Remember Me enabled)' : 'Client signed in (session)',
      getClientIp(req)
    );
    await user.save();

    const [projects, unreadNotificationsCount] = await Promise.all([
      getClientProjectsWithStats(user._id),
      ClientNotification.countDocuments({ userId: user._id, read: false }),
    ]);

    const token = signSessionToken(user, Boolean(rememberMe));
    setClientSessionCookie(res, token, Boolean(rememberMe));
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Signed in to Client Portal successfully.',
      user: formatClientUser(user),
      projects,
      unreadNotificationsCount,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/client/auth/me — Authenticated Client profile & assigned projects with real stats
exports.clientMe = async (req, res, next) => {
  try {
    const [projects, unreadNotificationsCount] = await Promise.all([
      getClientProjectsWithStats(req.user._id, true),
      ClientNotification.countDocuments({ userId: req.user._id, read: false }),
    ]);

    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      user: formatClientUser(req.user),
      projects,
      unreadNotificationsCount,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/client/projects/:projectId/summary — Real project dashboard summary for authorized Client
exports.getClientProjectSummary = async (req, res, next) => {
  try {
    const code = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({ projectId: code }).populate('engineerId', 'name email role');

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (!isUserAuthorizedForProject(project, req.user)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to access this project.',
      });
    }

    const [documentsCount, imagesCount, sharedRequirementsCount, chat] = await Promise.all([
      ProjectFile.countDocuments({ project: project._id, category: 'document' }),
      ProjectFile.countDocuments({ project: project._id, category: 'image' }),
      RequirementCandidate.countDocuments({
        project: project._id,
        sharedWithClient: true,
        reviewStatus: { $in: ['Accepted', 'Edited'] },
      }),
      Consultation.exists({ projectId: project._id, clientId: req.user._id, mode: 'chat' }),
    ]);

    return res.status(200).json({
      success: true,
      project: formatClientProject(
        project,
        {
          documents: documentsCount,
          images: imagesCount,
          total: documentsCount + imagesCount,
        },
        sharedRequirementsCount,
        Boolean(chat)
      ),
      recentActivity: filterClientVisibleActivity(project.activityLog, 15),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/logout — Clear Client session cookie
exports.clientLogout = async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[CLIENT_SESSION_COOKIE];
    if (rawToken) {
      try {
        const decoded = verifySessionToken(rawToken);
        const user = await User.findById(decoded.userId);
        if (user) {
          appendAuditEntry(user, 'client_logout', 'Client signed out', getClientIp(req));
          await user.save();
        }
      } catch {
        // Ignore expired/invalid token on logout
      }
    }
    clearClientSessionCookie(res);
    clearClientResetSessionCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (err) {
    clearClientSessionCookie(res);
    return next(err);
  }
};

// POST /api/client/auth/change-password — Authenticated Client password change
exports.clientChangePassword = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.user._id, role: 'client' }).select('+password');
    if (!user) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'Client account not found.',
      });
    }

    const matches = await user.comparePassword(req.body.currentPassword);
    if (!matches) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        field: 'currentPassword',
        message: 'Current password is incorrect.',
      });
    }

    user.password = req.body.newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordChangedAt = new Date();
    appendAuditEntry(user, 'client_password_changed', 'Client updated account password', getClientIp(req));
    await user.save();

    const freshToken = signSessionToken(user, false);
    setClientSessionCookie(res, freshToken, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Your password has been updated successfully.',
    });
  } catch (err) {
    return next(err);
  }
};

// --- Client Password Recovery (OTP via Nodemailer, Strictly Client Role Only) ---

async function issueClientResetOtp({ user, req }) {
  const now = new Date();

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
    await PasswordReset.deleteOne({ _id: resetDoc._id }).catch(() => {});
    throw emailErr;
  }

  appendAuditEntry(user, 'client_password_reset_requested', 'Client verification OTP sent via email', getClientIp(req));
  await user.save();

  return resetDoc;
}

// POST /api/client/auth/forgot-password
exports.clientForgotPassword = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const genericResponse = {
      success: true,
      message: 'If an active Client account exists for that email address, a 6-digit verification code has been sent.',
      maskedEmail: maskEmail(normalizedEmail),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
    };

    // Strictly scoped to Client accounts only (never recover Manager accounts via Client portal)
    const user = await User.findOne({ email: normalizedEmail, role: 'client' }).select('+password');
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
          message: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
          retryAfterSeconds,
        });
      }
    }

    await issueClientResetOtp({ user, req });
    return res.status(200).json(genericResponse);
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/resend-otp
exports.clientResendOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const genericResponse = {
      success: true,
      message: 'If an active Client account exists for that email address, a new 6-digit verification code has been sent.',
      maskedEmail: maskEmail(normalizedEmail),
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
    };

    const user = await User.findOne({ email: normalizedEmail, role: 'client' }).select('+password');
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

    await issueClientResetOtp({ user, req });
    return res.status(200).json(genericResponse);
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/verify-otp
exports.clientVerifyOtp = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.toLowerCase().trim();
    const submittedOtp = String(req.body.otp).trim();

    const user = await User.findOne({ email: normalizedEmail, role: 'client' });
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
        message: `Incorrect verification code. ${attemptsRemaining} attempt${attemptsRemaining === 1 ? '' : 's'} remaining.`,
        attemptsRemaining,
      });
    }

    const rawResetToken = generateResetToken();
    const resetTokenHash = hashResetToken(user._id, resetDoc._id, rawResetToken);
    const resetExpiresAt = new Date(now.getTime() + RESET_SESSION_EXPIRY_MS);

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
          resetTokenExpiresAt: resetExpiresAt,
        },
      },
      { new: true }
    );

    if (!consumed) {
      return res.status(400).json({
        success: false,
        code: 'OTP_ALREADY_USED',
        message: 'This verification code has already been used or expired.',
      });
    }

    signClientResetSessionCookie(res, {
      resetId: consumed._id.toString(),
      userId: user._id.toString(),
      resetToken: rawResetToken,
    });

    appendAuditEntry(user, 'client_otp_verified', 'Client password reset OTP verified', getClientIp(req));
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Verification code confirmed. You may now set a new password.',
      expiresInSeconds: Math.round(RESET_SESSION_EXPIRY_MS / 1000),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/client/auth/reset-session
exports.clientResetSessionStatus = async (req, res, next) => {
  try {
    const cookiePayload = verifyClientResetSessionCookie(req);
    if (!cookiePayload) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_RESET_SESSION',
        message: 'Your password reset session is invalid or has expired. Please request a new code.',
      });
    }

    const resetDoc = await PasswordReset.findOne({
      _id: cookiePayload.resetId,
      userId: cookiePayload.userId,
      verified: true,
      used: false,
      invalidated: false,
      resetTokenExpiresAt: { $gt: new Date() },
    }).select('+resetTokenHash');

    if (!resetDoc || !resetDoc.resetTokenHash) {
      clearClientResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'INVALID_RESET_SESSION',
        message: 'Your password reset session has expired or was already used.',
      });
    }

    const expectedHash = hashResetToken(cookiePayload.userId, cookiePayload.resetId, cookiePayload.resetToken);
    if (!timingSafeHexEqual(expectedHash, resetDoc.resetTokenHash)) {
      clearClientResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'INVALID_RESET_SESSION',
        message: 'Invalid password reset authorization.',
      });
    }

    return res.status(200).json({
      success: true,
      maskedEmail: maskEmail(resetDoc.email),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/reset-password
exports.clientResetPassword = async (req, res, next) => {
  try {
    const cookiePayload = verifyClientResetSessionCookie(req);
    if (!cookiePayload) {
      clearClientResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'INVALID_RESET_SESSION',
        message: 'Password reset authorization is missing or expired. Please verify a new code.',
      });
    }

    const now = new Date();
    const expectedHash = hashResetToken(cookiePayload.userId, cookiePayload.resetId, cookiePayload.resetToken);

    const resetDoc = await PasswordReset.findOneAndUpdate(
      {
        _id: cookiePayload.resetId,
        userId: cookiePayload.userId,
        verified: true,
        used: false,
        invalidated: false,
        resetTokenHash: expectedHash,
        resetTokenExpiresAt: { $gt: now },
      },
      {
        $set: {
          used: true,
          usedAt: now,
          invalidated: true,
        },
        $unset: {
          resetTokenHash: 1,
        },
      },
      { new: true }
    );

    if (!resetDoc) {
      clearClientResetSessionCookie(res);
      return res.status(401).json({
        success: false,
        code: 'INVALID_RESET_SESSION',
        message: 'This password reset authorization is invalid, expired, or has already been used.',
      });
    }

    const user = await User.findOne({ _id: cookiePayload.userId, role: 'client' }).select('+password');
    if (!user) {
      clearClientResetSessionCookie(res);
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        message: 'Client account not found.',
      });
    }

    user.password = req.body.newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordChangedAt = now;
    appendAuditEntry(user, 'client_password_reset_completed', 'Client password updated via OTP recovery', getClientIp(req));
    await user.save();

    await PasswordReset.updateMany(
      { userId: user._id, _id: { $ne: resetDoc._id }, invalidated: false },
      { $set: { invalidated: true } }
    );

    clearClientResetSessionCookie(res);
    clearClientSessionCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Your Client password has been reset successfully. Please sign in with your new password.',
    });
  } catch (err) {
    return next(err);
  }
};

// --- Real Backend Client Notifications ---

function serializeNotification(doc) {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId || '',
    requirementId: doc.requirementId || doc.message.match(/\bREQ-\d+\b/i)?.[0],
    category: doc.category,
    title: doc.title,
    message: doc.message,
    read: Boolean(doc.read),
    readAt: doc.readAt || null,
    timestamp: doc.createdAt,
  };
}

// GET /api/client/notifications
exports.listClientNotifications = async (req, res, next) => {
  try {
    const notifications = await ClientNotification.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    const unreadCount = notifications.filter((n) => !n.read).length;

    return res.status(200).json({
      success: true,
      unreadCount,
      notifications: notifications.map(serializeNotification),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/client/notifications/:notificationId/read
exports.markNotificationRead = async (req, res, next) => {
  try {
    const id = String(req.params.notificationId || '').trim();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_ID',
        message: 'Invalid notification identifier.',
      });
    }

    const updated = await ClientNotification.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      { $set: { read: true, readAt: new Date() } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({
        success: false,
        code: 'NOTIFICATION_NOT_FOUND',
        message: 'Notification not found.',
      });
    }

    return res.status(200).json({
      success: true,
      notification: serializeNotification(updated),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/client/notifications/read-all
exports.markAllNotificationsRead = async (req, res, next) => {
  try {
    const now = new Date();
    const result = await ClientNotification.updateMany(
      { userId: req.user._id, read: false },
      { $set: { read: true, readAt: now } }
    );

    return res.status(200).json({
      success: true,
      updatedCount: result.modifiedCount || 0,
      message: 'All notifications have been marked as read.',
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/client/projects/:projectId/requirements — Read-only Manager-shared requirements ONLY
exports.listClientSharedRequirements = async (req, res, next) => {
  try {
    const code = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({ projectId: code });

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (!isUserAuthorizedForProject(project, req.user)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to access requirements for this project.',
      });
    }

    // Strictly return ONLY explicitly Manager-shared Approved (Accepted/Edited) requirements
    const docs = await RequirementCandidate.find({
      project: project._id,
      sharedWithClient: true,
      reviewStatus: { $in: ['Accepted', 'Edited'] },
    })
      .select('candidateId projectId originalSentence editedSentence ambiguityFlags clarificationReplies reviewStatus sourceDocumentName sourceRef sharedAt updatedAt')
      .sort({ candidateId: 1 })
      .lean();

    const requirements = docs.map((d) => {
      const description = d.editedSentence || d.originalSentence;
      const title =
        description.length > 72 ? `${description.slice(0, 69).trim()}...` : description;
      return {
        id: d.candidateId,
        questions: (d.ambiguityFlags || []).map(flag => flag.clarificationQuestion),
        reply: (d.clarificationReplies || []).find(r => String(r.author) === String(req.user._id)
          && r.sharedAt?.getTime() === d.sharedAt?.getTime())?.text || '',
        projectId: d.projectId,
        title,
        description,
        status: d.reviewStatus === 'Edited' ? 'Updated' : 'Approved',
        sourceDocument: d.sourceDocumentName || '',
        sourceRef: d.sourceRef || '',
        sharedAt: d.sharedAt || d.updatedAt,
      };
    });

    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      count: requirements.length,
      requirements,
    });
  } catch (err) {
    return next(err);
  }
};

exports.replyToClarification = async (req, res, next) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const sharedAt = new Date(req.body?.sharedAt);
    if (!text || text.length > 2000 || !req.body?.sharedAt || !Number.isFinite(sharedAt.getTime())) {
      return res.status(400).json({ message: 'Enter a clarification of up to 2,000 characters.' });
    }
    const project = await Project.findOne({ projectId: req.params.projectId.toUpperCase() });
    if (!project || !isUserAuthorizedForProject(project, req.user)) {
      return res.status(403).json({ message: 'You do not have access to this project.' });
    }
    const author = req.user._id;
    const result = await RequirementCandidate.updateOne({
      project: project._id, candidateId: req.params.candidateId,
      sharedWithClient: true, sharedAt, reviewStatus: { $in: ['Accepted', 'Edited'] },
      'ambiguityFlags.0': { $exists: true },
      clarificationReplies: { $not: { $elemMatch: { author, sharedAt } } },
    }, {
      $push: { clarificationReplies: { author, name: req.user.name, sharedAt, text, sentAt: new Date() } },
    }, { runValidators: true });
    if (!result.modifiedCount) {
      return res.status(409).json({ message: 'This request has changed or already has a reply. Reopen the requirement.' });
    }
    await pushProjectActivity(project._id, {
      action: 'requirement_clarified', category: 'requirements', actor: req.user,
      message: `${req.user.name} sent a clarification for ${req.params.candidateId}.`,
    });
    return res.status(201).json({ success: true, reply: text });
  } catch (err) {
    return next(err);
  }
};
