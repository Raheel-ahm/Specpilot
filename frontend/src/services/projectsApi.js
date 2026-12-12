import api from '../api/client';

export async function listProjects() {
  const { data } = await api.get('/projects');
  return data;
}

export async function createProjectAndInvite({ name, description, clientName, clientEmail }) {
  const { data } = await api.post('/projects', {
    name,
    description,
    clientName,
    clientEmail,
  });
  return data;
}

export async function resendProjectInvitation(projectId) {
  const { data } = await api.post(`/projects/${encodeURIComponent(projectId)}/invite/resend`);
  return data;
}
