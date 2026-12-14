const ClientNotification = require('../models/ClientNotification');
const Project = require('../models/Project');

async function createClientNotification({
  userId,
  project = null,
  projectId = '',
  category = 'project',
  requirementId,
  title,
  message,
}) {
  if (!userId || !title || !message) return null;
  return ClientNotification.create({
    userId,
    project,
    projectId: String(projectId || '').toUpperCase(),
    category,
    requirementId,
    title: String(title).slice(0, 160),
    message: String(message).slice(0, 500),
  });
}

function appendProjectActivity(project, { action, message, category = 'project', actor = null }) {
  const entry = {
    action,
    message: String(message || action).slice(0, 300),
    category,
    actorId: actor?._id || null,
    actorName: actor?.name || 'System',
    actorRole: actor?.role === 'engineer' || actor?.role === 'client' ? actor.role : 'system',
    timestamp: new Date(),
  };
  project.activityLog = [entry, ...(project.activityLog || []).slice(0, 99)];
  return entry;
}

async function pushProjectActivity(projectId, { action, message, category = 'project', actor = null }) {
  if (!projectId) return null;
  const entry = {
    action,
    message: String(message || action).slice(0, 300),
    category,
    actorId: actor?._id || null,
    actorName: actor?.name || 'System',
    actorRole: actor?.role === 'engineer' || actor?.role === 'client' ? actor.role : 'system',
    timestamp: new Date(),
  };
  await Project.updateOne(
    { _id: projectId },
    {
      $push: {
        activityLog: {
          $each: [entry],
          $position: 0,
          $slice: 100,
        },
      },
    }
  );
  return entry;
}

function getProjectAuthorizedClientIds(project) {
  const set = new Set();
  if (project?.clientId) {
    set.add(String(project.clientId._id || project.clientId));
  }
  if (Array.isArray(project?.clients)) {
    for (const c of project.clients) {
      if (c) set.add(String(c._id || c));
    }
  }
  return Array.from(set);
}

function isUserAuthorizedForProject(project, user) {
  if (!project || !user) return false;
  const userIdStr = String(user._id);
  if (user.role === 'engineer') {
    const engId = String(project.engineerId?._id || project.engineerId || '');
    return engId === userIdStr;
  }
  if (user.role === 'client') {
    const clientIds = getProjectAuthorizedClientIds(project);
    return clientIds.includes(userIdStr);
  }
  return false;
}

module.exports = {
  createClientNotification,
  appendProjectActivity,
  pushProjectActivity,
  getProjectAuthorizedClientIds,
  isUserAuthorizedForProject,
};
