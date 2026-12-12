const Project = require('../../models/Project');
const ProjectInvitation = require('../../models/ProjectInvitation');
const User = require('../../models/User');
const { sendClientInvitationEmail } = require('../../services/emailService');
const {
  INVITE_EXPIRY_HOURS,
  INVITE_EXPIRY_MS,
  generateInviteToken,
  hashInviteToken,
  buildClientInviteUrl,
  formatInvitationStatus,
} = require('./projects.service');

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

function serializeProjectWithInvite(project, invitation, inviteUrl = null) {
  return {
    id: project._id.toString(),
    projectId: project.projectId,
    name: project.name,
    description: project.description || '',
    status: project.status,
    clientName: invitation?.clientName || project.clientId?.name || '',
    clientEmail: invitation?.clientEmail || project.invitedClientEmail || project.clientId?.email || '',
    invitationStatus: formatInvitationStatus(invitation),
    invitationExpiresAt: invitation?.expiresAt || null,
    invitationAcceptedAt: invitation?.acceptedAt || null,
    resentCount: invitation?.resentCount || 0,
    ...(inviteUrl ? { inviteUrl } : {}),
    createdAt: project.createdAt,
  };
}

// GET /api/projects — List Engineer's projects with Client invitation status
exports.listProjects = async (req, res, next) => {
  try {
    const projects = await Project.find({ engineerId: req.user._id })
      .populate('clientId', 'name email role')
      .sort({ createdAt: -1 });

    const projectObjectIds = projects.map((p) => p._id);
    const invitations = await ProjectInvitation.find({ project: { $in: projectObjectIds } }).sort({
      createdAt: -1,
    });

    const latestByProject = new Map();
    for (const inv of invitations) {
      const key = inv.project.toString();
      if (!latestByProject.has(key)) {
        latestByProject.set(key, inv);
      }
    }

    const items = projects.map((proj) =>
      serializeProjectWithInvite(proj, latestByProject.get(proj._id.toString()) || null)
    );

    return res.status(200).json({
      success: true,
      projects: items,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/projects — Create project & send Nodemailer Client invitation email
exports.createProjectAndInvite = async (req, res, next) => {
  let createdProject = null;
  let createdInvitation = null;

  try {
    const name = req.body.name.trim();
    const description = req.body.description.trim();
    const clientName = req.body.clientName.trim();
    const clientEmail = req.body.clientEmail.toLowerCase().trim();

    if (clientEmail === req.user.email.toLowerCase()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_CLIENT_EMAIL',
        field: 'clientEmail',
        message: 'You cannot invite your own Manager email as a Client.',
      });
    }

    const existingManager = await User.findOne({ email: clientEmail, role: 'engineer' }).lean();
    if (existingManager) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_BELONGS_TO_MANAGER',
        field: 'clientEmail',
        message: 'This email address is already registered as a Manager/Engineer account.',
      });
    }

    createdProject = new Project({
      name,
      description,
      engineerId: req.user._id,
      invitedClientEmail: clientEmail,
      status: 'active',
    });
    await createdProject.save();

    const rawToken = generateInviteToken();
    const tokenHash = hashInviteToken(rawToken);
    const inviteUrl = buildClientInviteUrl(rawToken);
    const now = new Date();

    createdInvitation = new ProjectInvitation({
      project: createdProject._id,
      projectId: createdProject.projectId,
      engineerId: req.user._id,
      clientName,
      clientEmail,
      tokenHash,
      status: 'pending',
      expiresAt: new Date(now.getTime() + INVITE_EXPIRY_MS),
      lastSentAt: now,
    });
    await createdInvitation.save();

    await sendClientInvitationEmail({
      to: clientEmail,
      clientName,
      managerName: req.user.name,
      projectId: createdProject.projectId,
      projectName: createdProject.name,
      projectDescription: createdProject.description,
      inviteUrl,
      expiresHours: INVITE_EXPIRY_HOURS,
    });

    appendAuditEntry(
      req.user,
      'project_created_and_client_invited',
      `Created ${createdProject.projectId} and emailed invitation to ${clientEmail}`,
      getClientIp(req)
    );
    await req.user.save();

    return res.status(201).json({
      success: true,
      message: `Project ${createdProject.projectId} created and invitation email sent to ${clientEmail}.`,
      project: serializeProjectWithInvite(createdProject, createdInvitation, inviteUrl),
    });
  } catch (err) {
    // Roll back un-delivered records cleanly if SMTP or DB fails
    if (createdInvitation) {
      await ProjectInvitation.deleteOne({ _id: createdInvitation._id }).catch(() => {});
    }
    if (createdProject) {
      await Project.deleteOne({ _id: createdProject._id }).catch(() => {});
    }
    return next(err);
  }
};

// POST /api/projects/:projectId/invite/resend — Revoke prior invite and email fresh link
exports.resendInvitation = async (req, res, next) => {
  let freshInvitation = null;
  try {
    const projectIdParam = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({
      projectId: projectIdParam,
      engineerId: req.user._id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    const latest = await ProjectInvitation.findOne({ project: project._id }).sort({ createdAt: -1 });
    if (!latest) {
      return res.status(404).json({
        success: false,
        code: 'INVITATION_NOT_FOUND',
        message: 'No Client invitation found for this project.',
      });
    }

    if (latest.status === 'accepted') {
      return res.status(409).json({
        success: false,
        code: 'INVITATION_ALREADY_ACCEPTED',
        message: 'This Client has already accepted the invitation for this project.',
      });
    }

    const rawToken = generateInviteToken();
    const tokenHash = hashInviteToken(rawToken);
    const inviteUrl = buildClientInviteUrl(rawToken);
    const now = new Date();

    freshInvitation = new ProjectInvitation({
      project: project._id,
      projectId: project.projectId,
      engineerId: req.user._id,
      clientName: latest.clientName,
      clientEmail: latest.clientEmail,
      tokenHash,
      status: 'pending',
      expiresAt: new Date(now.getTime() + INVITE_EXPIRY_MS),
      resentCount: (latest.resentCount || 0) + 1,
      lastSentAt: now,
    });
    await freshInvitation.save();

    await sendClientInvitationEmail({
      to: latest.clientEmail,
      clientName: latest.clientName,
      managerName: req.user.name,
      projectId: project.projectId,
      projectName: project.name,
      projectDescription: project.description,
      inviteUrl,
      expiresHours: INVITE_EXPIRY_HOURS,
    });

    await ProjectInvitation.updateMany(
      { project: project._id, _id: { $ne: freshInvitation._id }, status: 'pending' },
      { $set: { status: 'revoked' } }
    );

    appendAuditEntry(
      req.user,
      'client_invitation_resent',
      `Resent invitation for ${project.projectId} to ${latest.clientEmail}`,
      getClientIp(req)
    );
    await req.user.save();

    return res.status(200).json({
      success: true,
      message: `A fresh invitation email has been sent to ${latest.clientEmail}.`,
      project: serializeProjectWithInvite(project, freshInvitation, inviteUrl),
    });
  } catch (err) {
    if (freshInvitation) {
      await ProjectInvitation.deleteOne({ _id: freshInvitation._id }).catch(() => {});
    }
    return next(err);
  }
};
