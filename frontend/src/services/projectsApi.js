import { peekRead, readOnce } from '../api/workspaceCache';
import api from '../api/client';

export const cachedProjects = () => peekRead('projects')?.projects;

export function listProjects() {
  return readOnce('projects', () =>
    api.get('/projects', { params: { overview: true } }).then(r => r.data), 30000);
}

export async function getProjectDetails(projectId) {
  const { data } = await api.get(`/projects/${encodeURIComponent(projectId)}`);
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

export async function updateProject(projectId, payload) {
  const { data } = await api.patch(`/projects/${encodeURIComponent(projectId)}`, payload);
  return data;
}

export async function getProjectMembers(projectId) {
  const { data } = await api.get(`/projects/${encodeURIComponent(projectId)}/members`);
  return data;
}

export async function getProjectActivity(projectId) {
  const { data } = await api.get(`/projects/${encodeURIComponent(projectId)}/activity`);
  return data;
}

export async function resendProjectInvitation(projectId) {
  const { data } = await api.post(`/projects/${encodeURIComponent(projectId)}/invite/resend`);
  return data;
}

export async function revokeProjectInvitation(projectId) {
  const { data } = await api.post(`/projects/${encodeURIComponent(projectId)}/invite/revoke`);
  return data;
}

// --- Project-Scoped GridFS File Management (Authorized Manager & Assigned Client) ---

export async function listProjectFiles(projectId, category = '') {
  const params = category && category !== 'all' ? { category } : undefined;
  const url = `/projects/${encodeURIComponent(projectId)}/files`;
  return readOnce([url, params?.category], () => api.get(url, { params }).then(r => r.data), 12000,
    data => data.files.every(f => ['Completed', 'Needs Review', 'Failed'].includes(f.processingStatus)));
}

export async function uploadProjectFiles(projectId, items, onUploadProgress) {
  const formData = new FormData();
  const descriptions = [];

  items.forEach((item) => {
    formData.append('files', item.file);
    descriptions.push((item.description || '').trim());
  });
  formData.append('descriptions', JSON.stringify(descriptions));

  const { data } = await api.post(`/projects/${encodeURIComponent(projectId)}/files`, formData, {
    timeout: 60000,
    onUploadProgress: (progressEvent) => {
      if (typeof onUploadProgress === 'function' && progressEvent.total) {
        const percent = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
        onUploadProgress(percent);
      }
    },
  });
  return data;
}

export async function fetchProjectFilePreviewBlob(projectId, fileId) {
  return readOnce(['fetchProjectFilePreviewBlob', projectId, fileId], async () => {
    const response = await api.get(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/preview`,
      { responseType: 'blob', timeout: 30000 }
    );
    return response.data;
  });
}

export async function downloadProjectFile(projectId, fileId, fallbackName = 'download') {
  const response = await api.get(
    `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/download`,
    { responseType: 'blob', timeout: 60000 }
  );
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export async function deleteProjectFile(projectId, fileId) {
  const { data } = await api.delete(
    `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`
  );
  return data;
}

export async function getProjectFileStatus(projectId, fileId) {
  const { data } = await api.get(
    `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/status`
  );
  return data;
}

export async function getProjectFileExtraction(projectId, fileId) {
  return readOnce(['getProjectFileExtraction', projectId, fileId], async () => {
    const { data } = await api.get(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/extraction`
    );
    return data;
  });
}

export async function retryProjectFileProcessing(projectId, fileId) {
  const { data } = await api.post(
    `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/retry`
  );
  return data;
}
