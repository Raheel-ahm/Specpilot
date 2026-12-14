export function buildDirectory(projects) {
  const directory = new Map();
  const contacts = new Map();
  for (const project of projects) {
    const members = [...(project.clients || [])];
    if (project.clientEmail && !['Expired', 'Revoked'].includes(project.invitationStatus)) {
      members.push({ email: project.clientEmail, name: project.clientName, pending: project.invitationStatus !== 'Accepted' });
    }
    const linked = new Map();
    for (const member of members) {
      const key = member.email?.trim().toLowerCase() || member.id;
      if (!key || linked.has(key)) continue;
      const client = directory.get(key) || { key, email: member.email, projects: [], pending: true };
      client.routeId = member.id || client.routeId || project.projectId;
      if (!client.name || !member.pending) client.name = member.name || member.email;
      if (!member.pending) client.pending = false;
      client.projects.push(project);
      directory.set(key, client);
      linked.set(key, { client, pending: Boolean(member.pending) });
    }
    contacts.set(project.projectId, [...linked.values()]);
  }
  const clients = [...directory.values()].sort((a, b) =>
    b.projects.length - a.projects.length || a.name.localeCompare(b.name));
  return { clients, contacts };
}
