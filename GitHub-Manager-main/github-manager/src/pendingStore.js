// Persistent store for the staged Upload Centre queue.
//
// The queue must SURVIVE navigation and reloads: the user stages files,
// leaves Upload, comes back, and the same staged files must still be
// there. The queue holds full file contents (base64), so it can be big
// (a whole folder / a 236-file ZIP extract) — localStorage's ~5MB quota
// is too small, so this uses IndexedDB, with a localStorage fallback
// when IndexedDB is unavailable. In-memory state is untouched by this
// module; it only saves and restores.
const DB_NAME = 'ghm';
const STORE = 'pending';
const LS_KEY = 'gm_pending_v1';

function openDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) { reject(e); }
  });
}

function idbGet(key) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  }));
}

function idbPut(key, value) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  }));
}

function idbDelete(key) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  }));
}

// Stored shape: { dest: { repo, branch, basePath } | null, files: [...] }
export async function loadPending() {
  try {
    const saved = await idbGet('queue');
    if (saved && Array.isArray(saved.files)) return saved;
  } catch { /* fall through to localStorage */ }
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    return saved && Array.isArray(saved.files) ? saved : null;
  } catch { return null; }
}

export async function savePending(value) {
  if (!value || !value.files || !value.files.length) {
    try { await idbDelete('queue'); } catch { /* ignore */ }
    try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
    return;
  }
  try {
    await idbPut('queue', value);
    try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
  } catch {
    // IndexedDB unavailable: best-effort localStorage (may fail on quota
    // for very large queues — the in-memory queue still works this session).
    try { localStorage.setItem(LS_KEY, JSON.stringify(value)); } catch { /* ignore */ }
  }
}
