import { readOnce } from '../api/workspaceCache';
import api from '../api/client';

export async function getNlpHealth() {
  const { data } = await api.get('/nlp/health');
  return data;
}

export async function analyzeProjectDocuments(projectId) {
  const { data } = await api.post(`/nlp/projects/${encodeURIComponent(projectId)}/analyze`);
  return data;
}

export async function analyzeSingleDocument(projectId, fileId) {
  const { data } = await api.post(
    `/nlp/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(fileId)}/analyze`
  );
  return data;
}

export function readProjectReview(projectId) {
  return readOnce(['review', projectId], () => Promise.all([
    listProjectRequirements(projectId),
    getProjectNlpStatus(projectId).catch(() => null),
  ]), 12000, ([, status]) => status?.activeJobsCount === 0);
}

export async function getProjectNlpStatus(projectId) {
  const { data } = await api.get(`/nlp/projects/${encodeURIComponent(projectId)}/status`);
  return data;
}

export async function listProjectRequirements(projectId, params = {}) {
  const { data } = await api.get(`/nlp/projects/${encodeURIComponent(projectId)}/requirements`, {
    params,
  });
  return data;
}

export async function getRequirementDetails(projectId, reqId) {
  const { data } = await api.get(
    `/nlp/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}`
  );
  return data;
}

export async function acceptRequirement(projectId, reqId, payload = {}) {
  const { data } = await api.patch(
    `/nlp/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}/accept`,
    payload
  );
  return data;
}

export async function editRequirement(projectId, reqId, payload) {
  const { data } = await api.patch(
    `/nlp/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}/edit`,
    payload
  );
  return data;
}

export async function rejectRequirement(projectId, reqId, payload = {}) {
  const { data } = await api.patch(
    `/nlp/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}/reject`,
    payload
  );
  return data;
}

export async function toggleShareRequirement(projectId, reqId, shared) {
  const { data } = await api.patch(
    `/nlp/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}/share`,
    { shared }
  );
  return data;
}

export async function recomputeProjectDuplicates(projectId, threshold) {
  const { data } = await api.post(
    `/nlp/projects/${encodeURIComponent(projectId)}/duplicates/recompute`,
    { threshold }
  );
  return data;
}
