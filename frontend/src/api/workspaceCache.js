// Session-local only. Never put project data or credentials in browser storage.
const reads = new Map();
let identity = '';

export function clearWorkspaceCache() {
  reads.clear();
}

export function setWorkspaceIdentity(user) {
  const next = user ? JSON.stringify([user.role, user.id || user._id || user.email]) : '';
  if (identity !== next) clearWorkspaceCache();
  identity = next;
}

function cacheKey(key) {
  const portal = globalThis.location?.pathname.startsWith('/client') ? 'client' : 'manager';
  return JSON.stringify([portal, identity, key]);
}

export function peekRead(key) {
  const entry = reads.get(cacheKey(key));
  return entry?.expires > Date.now() ? entry.value : undefined;
}

// A zero lifetime shares only simultaneous requests (session checks, polls, blobs).
export function readOnce(key, load, ttl = 0, canReuse = () => true) {
  const id = cacheKey(key);
  const previous = reads.get(id);
  if (previous?.pending) return previous.pending;
  if (previous?.expires > Date.now()) return Promise.resolve(previous.value);

  for (const [k, entry] of reads) {
    if (!entry.pending && (entry.expires <= Date.now() || reads.size >= 40)) reads.delete(k);
  }
  const entry = {};
  reads.set(id, entry);
  entry.pending = Promise.resolve().then(load).then(value => {
    // A mutation, sign-out or refresh may have invalidated this read in flight.
    if (reads.get(id) === entry && ttl && identity && canReuse(value)) {
      entry.value = value;
      entry.expires = Date.now() + ttl;
    }
    return value;
  }).finally(() => {
    delete entry.pending;
    if (!entry.expires && reads.get(id) === entry) reads.delete(id);
  });
  return entry.pending;
}
