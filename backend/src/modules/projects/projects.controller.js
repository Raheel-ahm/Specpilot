const RequirementCandidate = require('../../models/RequirementCandidate');
const Project = require('../../models/Project');
const ProjectInvitation = require('../../models/ProjectInvitation');
const ProjectFile = require('../../models/ProjectFile');
const User = require('../../models/User');
const { sendClientInvitationEmail } = require('../../services/emailService');
const {
  createClientNotification,
  appendProjectActivity,
  getProjectAuthorizedClientIds,
} = require('../../services/notificationService');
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

function serializeProjectWithInvite(project, invitation, inviteUrl = null, fileStats = null) {
  const stats = fileStats || { total: 0, documents: 0, images: 0 };
  const clientUsers = [];
  const seen = new Set();

  if (project.clientId && typeof project.clientId === 'object' && project.clientId._id) {
    seen.add(project.clientId._id.toString());
    clientUsers.push({
      id: project.clientId._id.toString(),
      name: project.clientId.name,
      email: project.clientId.email,
    });
  }
  if (Array.isArray(project.clients)) {
    for (const c of project.clients) {
      if (c && typeof c === 'object' && c._id && !seen.has(c._id.toString())) {
        seen.add(c._id.toString());
        clientUsers.push({
          id: c._id.toString(),
          name: c.name,
          email: c.email,
        });
      }
    }
  }

  return {
    id: project._id.toString(),
    projectId: project.projectId,
    name: project.name,
    description: project.description || '',
    status: project.status,
    clientName: invitation?.clientName || clientUsers[0]?.name || '',
    clientEmail: invitation?.clientEmail || project.invitedClientEmail || clientUsers[0]?.email || '',
    clients: clientUsers,
    invitationStatus: formatInvitationStatus(invitation),
    emailDeliveryStatus: invitation?.emailDeliveryStatus || 'pending',
    emailDeliveryError: invitation?.emailDeliveryError || '',
    invitationExpiresAt: invitation?.expiresAt || null,
    invitationAcceptedAt: invitation?.acceptedAt || null,
    invitationRevokedAt: invitation?.revokedAt || null,
    resentCount: invitation?.resentCount || 0,
    filesCount: stats.total,
    documentsCount: stats.documents,
    imagesCount: stats.images,
    ...(inviteUrl ? { inviteUrl } : {}),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

async function getFileStatsByProjectIds(projectObjectIds) {
  if (!projectObjectIds.length) return new Map();
  const agg = await ProjectFile.aggregate([
    { $match: { project: { $in: projectObjectIds } } },
    {
      $group: {
        _id: { project: '$project', category: '$category' },
        count: { $sum: 1 },
      },
    },
  ]);

  const map = new Map();
  for (const row of agg) {
    const key = row._id.project.toString();
    const current = map.get(key) || { total: 0, documents: 0, images: 0 };
    if (row._id.category === 'image') current.images += row.count;
    else current.documents += row.count;
    current.total = current.documents + current.images;
    map.set(key, current);
  }
  return map;
}

async function findOwnedProject(projectIdParam, engineerId) {
  const code = String(projectIdParam || '').trim().toUpperCase();
  if (!code) return null;
  return Project.findOne({ projectId: code, engineerId });
}

// GET /api/projects — List Engineer's projects with Client invitation status & file counts
exports.listProjects = async (req, res, next) => {
  try {
    const projects = await Project.find({ engineerId: req.user._id })
      .populate('clientId', 'name email role')
      .populate('clients', 'name email role')
      .sort({ createdAt: -1 });

    const projectObjectIds = projects.map((p) => p._id);
    const includeReviews = req.query.overview === 'true';
    const [invitations, fileStatsMap, reviews] = await Promise.all([
      ProjectInvitation.find({ project: { $in: projectObjectIds } }).sort({ createdAt: -1 }),
      getFileStatsByProjectIds(projectObjectIds),
      includeReviews && projectObjectIds.length ? RequirementCandidate.aggregate([
        { $match: { project: { $in: projectObjectIds } } },
        { $group: {
          _id: '$project',
          total: { $sum: 1 },
          rejected: { $sum: { $cond: [{ $eq: ['$reviewStatus', 'Rejected'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ['$reviewStatus', 'Pending'] }, 1, 0] } },
        } },
      ]) : [],
    ]);
    const counts = new Map(reviews.map(({ _id, total, pending, rejected }) => [String(_id), { total, pending, rejected }]));

    const latestByProject = new Map();
    for (const inv of invitations) {
      const key = inv.project.toString();
      if (!latestByProject.has(key)) {
        latestByProject.set(key, inv);
      }
    }

    const items = projects.map((proj) =>
      serializeProjectWithInvite(
        proj,
        latestByProject.get(proj._id.toString()) || null,
        null,
        fileStatsMap.get(proj._id.toString()) || null
      )
    );

    return res.status(200).json({
      success: true,
      projects: includeReviews ? items.map((item, i) => ({
        ...item,
        reviews: counts.get(item.id) || { total: 0, pending: 0, rejected: 0 },
        recentActivity: (projects[i].activityLog || []).slice(0, 5).map(({ message, timestamp, category }) =>
          ({ message, timestamp, category })),
      })) : items,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId — Retrieve Manager's project details, members, activity & file counts
exports.getProjectDetails = async (req, res, next) => {
  try {
    const code = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({ projectId: code })
      .populate('engineerId', 'name email role')
      .populate('clientId', 'name email role')
      .populate('clients', 'name email role');

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (String(project.engineerId?._id || project.engineerId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to access this project.',
      });
    }

    const [latestInvite, fileStatsMap] = await Promise.all([
      ProjectInvitation.findOne({ project: project._id }).sort({ createdAt: -1 }),
      getFileStatsByProjectIds([project._id]),
    ]);

    const serialized = serializeProjectWithInvite(
      project,
      latestInvite,
      null,
      fileStatsMap.get(project._id.toString()) || null
    );

    return res.status(200).json({
      success: true,
      project: {
        ...serialized,
        activity: (project.activityLog || []).slice(0, 30),
      },
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/projects/:projectId — Update project information (Manager only)
exports.updateProject = async (req, res, next) => {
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

    if (String(project.engineerId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to modify this project.',
      });
    }

    const changes = [];
    if (typeof req.body.name === 'string' && req.body.name.trim() !== project.name) {
      project.name = req.body.name.trim();
      changes.push('name');
    }
    if (typeof req.body.description === 'string' && req.body.description.trim() !== project.description) {
      project.description = req.body.description.trim();
      changes.push('description');
    }
    if (typeof req.body.status === 'string' && req.body.status !== project.status) {
      project.status = req.body.status;
      changes.push(`status (${req.body.status})`);
    }

    if (changes.length === 0) {
      const latestInvite = await ProjectInvitation.findOne({ project: project._id }).sort({ createdAt: -1 });
      return res.status(200).json({
        success: true,
        message: 'No project changes detected.',
        project: serializeProjectWithInvite(project, latestInvite),
      });
    }

    appendProjectActivity(project, {
      action: 'project_updated',
      message: `${req.user.name} updated project ${changes.join(', ')}`,
      category: 'project',
      actor: req.user,
    });
    await project.save();

    const clientIds = getProjectAuthorizedClientIds(project);
    await Promise.all(
      clientIds.map((cid) =>
        createClientNotification({
          userId: cid,
          project: project._id,
          projectId: project.projectId,
          category: 'project',
          title: 'Project Details Updated',
          message: `${req.user.name} updated ${changes.join(', ')} for project ${project.name} (${project.projectId}).`,
        }).catch(() => {})
      )
    );

    const [latestInvite, fileStatsMap] = await Promise.all([
      ProjectInvitation.findOne({ project: project._id }).sort({ createdAt: -1 }),
      getFileStatsByProjectIds([project._id]),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Project updated successfully.',
      project: serializeProjectWithInvite(
        project,
        latestInvite,
        null,
        fileStatsMap.get(project._id.toString()) || null
      ),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId/members — View project Manager, assigned Clients & invitations
exports.getProjectMembers = async (req, res, next) => {
  try {
    const code = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({ projectId: code })
      .populate('engineerId', 'name email role')
      .populate('clientId', 'name email role createdAt')
      .populate('clients', 'name email role createdAt');

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (String(project.engineerId?._id || project.engineerId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to view members of this project.',
      });
    }

    const invitations = await ProjectInvitation.find({ project: project._id })
      .sort({ createdAt: -1 })
      .limit(20);

    const clientMap = new Map();
    const allClients = [project.clientId, ...(project.clients || [])].filter(Boolean);
    for (const c of allClients) {
      const cid = String(c._id || c);
      if (!clientMap.has(cid)) {
        clientMap.set(cid, {
          id: cid,
          name: c.name,
          email: c.email,
          role: 'client',
          joinedAt: c.createdAt,
        });
      }
    }

    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      manager: {
        id: project.engineerId._id.toString(),
        name: project.engineerId.name,
        email: project.engineerId.email,
        role: 'engineer',
      },
      clients: Array.from(clientMap.values()),
      invitations: invitations.map((inv) => ({
        id: inv._id.toString(),
        clientName: inv.clientName,
        clientEmail: inv.clientEmail,
        status: formatInvitationStatus(inv),
        emailDeliveryStatus: inv.emailDeliveryStatus || 'pending',
        expiresAt: inv.expiresAt,
        acceptedAt: inv.acceptedAt,
        revokedAt: inv.revokedAt,
        resentCount: inv.resentCount || 0,
        lastSentAt: inv.lastSentAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/projects/:projectId/activity — Retrieve project activity log
exports.getProjectActivity = async (req, res, next) => {
  try {
    const code = String(req.params.projectId || '').trim().toUpperCase();
    const project = await Project.findOne({ projectId: code }).select('projectId engineerId activityLog');

    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'PROJECT_NOT_FOUND',
        message: 'Project not found.',
      });
    }

    if (String(project.engineerId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        code: 'PROJECT_ACCESS_DENIED',
        message: 'You do not have permission to view activity for this project.',
      });
    }

    return res.status(200).json({
      success: true,
      projectId: project.projectId,
      activity: (project.activityLog || []).slice(0, 50),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/projects — Create project & send Nodemailer Client invitation email
// Tracks emailDeliveryStatus separately so SMTP failures allow retry without duplicate projects
exports.createProjectAndInvite = async (req, res, next) => {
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

    const createdProject = new Project({
      name,
      description,
      engineerId: req.user._id,
      invitedClientEmail: clientEmail,
      status: 'active',
    });
    appendProjectActivity(createdProject, {
      action: 'project_created',
      message: `${req.user.name} created project ${createdProject.projectId} and invited ${clientEmail}`,
      category: 'invitation',
      actor: req.user,
    });
    await createdProject.save();

    const rawToken = generateInviteToken();
    const tokenHash = hashInviteToken(rawToken);
    const inviteUrl = buildClientInviteUrl(rawToken);
    const now = new Date();

    const createdInvitation = new ProjectInvitation({
      project: createdProject._id,
      projectId: createdProject.projectId,
      engineerId: req.user._id,
      clientName,
      clientEmail,
      tokenHash,
      status: 'pending',
      emailDeliveryStatus: 'pending',
      expiresAt: new Date(now.getTime() + INVITE_EXPIRY_MS),
      lastSentAt: now,
    });
    await createdInvitation.save();

    try {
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

      createdInvitation.emailDeliveryStatus = 'sent';
      createdInvitation.emailDeliveryError = '';
      await createdInvitation.save();
    } catch (emailErr) {
      // Preserve project so Manager can retry delivery via Resend without creating duplicates
      createdInvitation.emailDeliveryStatus = 'failed';
      createdInvitation.emailDeliveryError = emailErr.code || 'EMAIL_DELIVERY_FAILED';
      await createdInvitation.save();

      appendProjectActivity(createdProject, {
        action: 'invitation_email_failed',
        message: `Invitation email delivery to ${clientEmail} failed; ready to retry`,
        category: 'invitation',
        actor: req.user,
      });
      await createdProject.save();

      return res.status(502).json({
        success: false,
        code: emailErr.code || 'EMAIL_DELIVERY_FAILED',
        projectCreated: true,
        emailDelivered: false,
        message:
          'The project was created, but the invitation email could not be delivered. Click Resend Invitation to retry without creating a duplicate project.',
        project: serializeProjectWithInvite(createdProject, createdInvitation, inviteUrl),
      });
    }

    // If an existing Client account matches this email, create an in-app notification
    const existingClient = await User.findOne({ email: clientEmail, role: 'client' }).select('_id');
    if (existingClient) {
      await createClientNotification({
        userId: existingClient._id,
        project: createdProject._id,
        projectId: createdProject.projectId,
        category: 'invitation',
        title: 'New Project Invitation',
        message: `${req.user.name} invited you to project "${createdProject.name}" (${createdProject.projectId}). Check your email to accept.`,
      }).catch(() => {});
    }

    appendAuditEntry(
      req.user,
      'project_created_and_client_invited',
      `Created ${createdProject.projectId} and emailed invitation to ${clientEmail}`,
      getClientIp(req)
    );
    await req.user.save();

    return res.status(201).json({
      success: true,
      emailDelivered: true,
      message: `Project ${createdProject.projectId} created and invitation email sent to ${clientEmail}.`,
      project: serializeProjectWithInvite(createdProject, createdInvitation, inviteUrl),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/projects/:projectId/invite/resend — Revoke prior invite and email fresh link
exports.resendInvitation = async (req, res, next) => {
  try {
    const project = await findOwnedProject(req.params.projectId, req.user._id);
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

    const freshInvitation = new ProjectInvitation({
      project: project._id,
      projectId: project.projectId,
      engineerId: req.user._id,
      clientName: latest.clientName,
      clientEmail: latest.clientEmail,
      tokenHash,
      status: 'pending',
      emailDeliveryStatus: 'pending',
      expiresAt: new Date(now.getTime() + INVITE_EXPIRY_MS),
      resentCount: (latest.resentCount || 0) + 1,
      lastSentAt: now,
    });
    await freshInvitation.save();

    try {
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

      freshInvitation.emailDeliveryStatus = 'sent';
      freshInvitation.emailDeliveryError = '';
      await freshInvitation.save();
    } catch (emailErr) {
      freshInvitation.emailDeliveryStatus = 'failed';
      freshInvitation.emailDeliveryError = emailErr.code || 'EMAIL_DELIVERY_FAILED';
      await freshInvitation.save();

      return res.status(502).json({
        success: false,
        code: emailErr.code || 'EMAIL_DELIVERY_FAILED',
        emailDelivered: false,
        message: 'Unable to send the invitation email right now. Please check email settings and retry.',
        project: serializeProjectWithInvite(project, freshInvitation, inviteUrl),
      });
    }

    await ProjectInvitation.updateMany(
      { project: project._id, _id: { $ne: freshInvitation._id }, status: 'pending' },
      { $set: { status: 'revoked', revokedAt: now } }
    );

    appendProjectActivity(project, {
      action: 'client_invitation_resent',
      message: `${req.user.name} resent the Client invitation to ${latest.clientEmail}`,
      category: 'invitation',
      actor: req.user,
    });
    await project.save();

    appendAuditEntry(
      req.user,
      'client_invitation_resent',
      `Resent invitation for ${project.projectId} to ${latest.clientEmail}`,
      getClientIp(req)
    );
    await req.user.save();

    const fileStatsMap = await getFileStatsByProjectIds([project._id]);

    return res.status(200).json({
      success: true,
      emailDelivered: true,
      message: `A fresh invitation email has been sent to ${latest.clientEmail}.`,
      project: serializeProjectWithInvite(
        project,
        freshInvitation,
        inviteUrl,
        fileStatsMap.get(project._id.toString()) || null
      ),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/projects/:projectId/invite/revoke — Revoke pending Client invitation
exports.revokeInvitation = async (req, res, next) => {
  try {
    const project = await findOwnedProject(req.params.projectId, req.user._id);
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
        message: 'Cannot revoke an invitation that has already been accepted.',
      });
    }

    if (latest.status === 'revoked') {
      const fileStatsMap = await getFileStatsByProjectIds([project._id]);
      return res.status(200).json({
        success: true,
        message: 'This invitation is already revoked.',
        project: serializeProjectWithInvite(
          project,
          latest,
          null,
          fileStatsMap.get(project._id.toString()) || null
        ),
      });
    }

    const now = new Date();
    await ProjectInvitation.updateMany(
      { project: project._id, status: 'pending' },
      { $set: { status: 'revoked', revokedAt: now } }
    );
    latest.status = 'revoked';
    latest.revokedAt = now;

    appendProjectActivity(project, {
      action: 'client_invitation_revoked',
      message: `${req.user.name} revoked the pending invitation for ${latest.clientEmail}`,
      category: 'invitation',
      actor: req.user,
    });
    await project.save();

    appendAuditEntry(
      req.user,
      'client_invitation_revoked',
      `Revoked invitation for ${project.projectId} (${latest.clientEmail})`,
      getClientIp(req)
    );
    await req.user.save();

    const fileStatsMap = await getFileStatsByProjectIds([project._id]);

    return res.status(200).json({
      success: true,
      message: `Invitation for ${latest.clientEmail} has been revoked.`,
      project: serializeProjectWithInvite(
        project,
        latest,
        null,
        fileStatsMap.get(project._id.toString()) || null
      ),
    });
  } catch (err) {
    return next(err);
  }
};
