// Mock data layer backed by localStorage.
// Every function here mirrors a future REST endpoint, so swapping to the real
// backend later means replacing the body with an api/client.js call.

const KEY = 'specpilot.db';
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`;

function load() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY));
    if (db) return db;
  } catch {
    /* ignore */
  }
  return seed();
}
function save(db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

function seed() {
  const db = {
    users: [
      { id: 'u_demo', name: 'Demo Engineer', email: 'engineer@specpilot.dev', password: 'password', role: 'Engineer' },
    ],
    projects: [
      {
        id: 'SP-2026-0001',
        name: 'Campus Library System',
        description: 'Online catalogue, borrowing and fines for the university library.',
        ownerId: 'u_demo',
        clients: ['client@library.edu'],
        createdAt: new Date().toISOString(),
      },
    ],
    sources: [
      {
        id: 'src_seed',
        projectId: 'SP-2026-0001',
        name: 'library_brief.txt',
        kind: 'TXT',
        size: 812,
        createdAt: new Date().toISOString(),
        text:
          'The system should allow students to search books by title, author and ISBN. ' +
          'Students must be able to reserve a book that is currently issued. ' +
          'The system should be fast and user friendly. ' +
          'Librarians can issue and return books using a barcode scanner. ' +
          'The system shall calculate fines for late returns automatically. ' +
          'The system should let students search books by title, author or ISBN. ' +
          'The application must be secure and available most of the time. ' +
          'Students will receive an email reminder two days before the due date.',
      },
    ],
    requirements: [],
    chats: [],
    audit: [],
  };
  save(db);
  return db;
}

function audit(db, userId, action) {
  db.audit.unshift({ id: uid('log'), userId, action, at: new Date().toISOString() });
}

/* ---------- Auth (7.1) ---------- */
export async function login(email, password) {
  await wait();
  const db = load();
  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user || user.password !== password) throw new Error('Invalid email or password');
  audit(db, user.id, 'login');
  save(db);
  const { password: _, ...safe } = user;
  return { user: safe, token: `mock.${user.id}` };
}

export async function register({ name, email, password, role }) {
  await wait();
  const db = load();
  if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    throw new Error('An account with this email already exists');
  }
  const user = { id: uid('u'), name, email, password, role };
  db.users.push(user);
  audit(db, user.id, 'register');
  save(db);
  const { password: _, ...safe } = user;
  return { user: safe, token: `mock.${user.id}` };
}

/* ---------- Projects (7.1) ---------- */
export async function listProjects(user) {
  await wait(150);
  const db = load();
  return db.projects.filter((p) => p.ownerId === user.id || p.clients.includes(user.email));
}

export async function getProject(id) {
  return load().projects.find((p) => p.id === id) || null;
}

export async function createProject(user, { name, description }) {
  await wait();
  const db = load();
  const n = db.projects.length + 1;
  const project = {
    id: `SP-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`,
    name,
    description,
    ownerId: user.id,
    clients: [],
    createdAt: new Date().toISOString(),
  };
  db.projects.unshift(project);
  audit(db, user.id, `create project ${project.id}`);
  save(db);
  return project;
}

export async function inviteClient(projectId, email) {
  await wait();
  const db = load();
  const p = db.projects.find((x) => x.id === projectId);
  if (!p) throw new Error('Project not found');
  if (!p.clients.includes(email)) p.clients.push(email);
  save(db);
  return p;
}

/* ---------- Sources: uploads + transcripts (7.2, 7.3) ---------- */
export async function listSources(projectId) {
  await wait(100);
  return load()
    .sources.filter((s) => s.projectId === projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addSource(projectId, { name, kind, size, text }) {
  await wait(600);
  const db = load();
  const src = { id: uid('src'), projectId, name, kind, size, text, createdAt: new Date().toISOString() };
  db.sources.push(src);
  save(db);
  return src;
}

export async function deleteSource(id) {
  const db = load();
  db.sources = db.sources.filter((s) => s.id !== id);
  save(db);
}

/* ---------- Consultation (7.2) ---------- */
export function getChat(projectId) {
  return load().chats.find((c) => c.projectId === projectId)?.messages || [];
}
export function saveChat(projectId, messages) {
  const db = load();
  const chat = db.chats.find((c) => c.projectId === projectId);
  if (chat) chat.messages = messages;
  else db.chats.push({ projectId, messages });
  save(db);
}

/* ---------- Requirements (7.4, 7.6) ---------- */
export function listRequirements(projectId) {
  return load().requirements.filter((r) => r.projectId === projectId);
}
export function replaceRequirements(projectId, reqs) {
  const db = load();
  db.requirements = db.requirements.filter((r) => r.projectId !== projectId).concat(reqs);
  save(db);
}
export function updateRequirement(id, patch) {
  const db = load();
  const r = db.requirements.find((x) => x.id === id);
  if (r) Object.assign(r, patch);
  save(db);
  return r;
}
