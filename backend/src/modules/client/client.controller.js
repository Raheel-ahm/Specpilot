const User = require('../../models/User');
const Project = require('../../models/Project');
const ProjectInvitation = require('../../models/ProjectInvitation');
const {
  SESSION_COOKIE,
  CSRF_COOKIE,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  clearResetSessionCookie,
  setCsrfCookie,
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

function formatClientProject(project) {
  return {
    id: project._id.toString(),
    projectId: project.projectId,
    name: project.name,
    description: project.description || '',
    status: project.status === 'completed' ? 'Completed' : 'Active',
    consultationStatus: 'Awaiting Backend AI',
    createdAt: project.createdAt,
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

    return res.status(200).json({
      success: true,
      state: existingUser ? 'existing_client' : 'valid',
      invitation: payload,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/invitations/:token/activate — Set Client password (new) or accept invite (existing)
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

    const invitation = await ProjectInvitation.findOne({ tokenHash })
      .populate('project', 'projectId name description status clientId');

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

    const existingUser = await User.findOne({ email: invitation.clientEmail });
    if (existingUser && existingUser.role !== 'client') {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_BELONGS_TO_MANAGER',
        message: 'This email address is registered as a Manager account.',
      });
    }

    let clientUser = existingUser;
    let isExistingClient = Boolean(existingUser);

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
    await Project.updateOne({ _id: invitation.project._id }, { $set: { clientId: clientUser._id } });

    return res.status(isExistingClient ? 200 : 201).json({
      success: true,
      isExistingClient,
      message: isExistingClient
        ? `Project ${invitation.project.projectId} has been added to your Client account. Please sign in.`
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

    const projects = await Project.find({ clientId: user._id })
      .populate('engineerId', 'name email role')
      .sort({ createdAt: -1 });

    const token = signSessionToken(user, Boolean(rememberMe));
    setSessionCookie(res, token, Boolean(rememberMe));
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Signed in to Client Portal successfully.',
      user: formatClientUser(user),
      projects: projects.map(formatClientProject),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/client/auth/me — Authenticated Client profile & assigned projects
exports.clientMe = async (req, res, next) => {
  try {
    const projects = await Project.find({ clientId: req.user._id })
      .populate('engineerId', 'name email role')
      .sort({ createdAt: -1 });

    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      user: formatClientUser(req.user),
      projects: projects.map(formatClientProject),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/client/auth/logout — Clear Client session cookie
exports.clientLogout = async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE];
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
    clearSessionCookie(res);
    clearResetSessionCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Signed out successfully.',
    });
  } catch (err) {
    clearSessionCookie(res);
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

    // Rotate active cookie cleanly while invalidating any other devices
    const freshToken = signSessionToken(user, false);
    setSessionCookie(res, freshToken, false);
    setCsrfCookie(res, req.cookies?.[CSRF_COOKIE]);

    return res.status(200).json({
      success: true,
      message: 'Your password has been updated successfully.',
    });
  } catch (err) {
    return next(err);
  }
};
