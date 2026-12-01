/**
 * Cloud storage: Firebase Auth + Realtime Database (jobs) + Cloud Storage
 * (photos). Every record lives under the signed-in user's own path:
 *
 *   RTDB     fixlog/users/{uid}/jobs/{jobId}
 *   Storage  fixlog/{uid}/{photoId}.jpg
 *
 * The security rules in fixlog/firebase/ make those paths readable and
 * writable only by that user, and validate every field server-side.
 *
 * Jobs are kept in memory from a live listener, so reads are instant and
 * other devices' changes arrive in real time (onJobsChange).
 */
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  browserPopupRedirectResolver, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
  getDatabase, ref, set, update, remove, onValue, forceWebSockets,
  getStorage, storageRef, uploadBytes, getDownloadURL, getBlob, deleteObject,
  connectAuthEmulator, connectDatabaseEmulator, connectStorageEmulator,
} from '../vendor/firebase.js';
import { firebaseConfig } from './firebase-config.js';
import { normalizeJob } from './model.js';

// WebSockets only: the long-polling fallback injects <script> tags from the
// database host, which the strict CSP blocks and which would leave the app
// stuck "offline" after a network drop. WebSockets reconnect on their own.
forceWebSockets();

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});
const rtdb = getDatabase(app);
const bucket = getStorage(app);

/* Local development only: ?emulator on localhost talks to the Firebase emulators. */
const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
if (isLocalhost && (new URLSearchParams(location.search).has('emulator') || sessionStorage.getItem('fixlog:emulator'))) {
  sessionStorage.setItem('fixlog:emulator', '1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  connectStorageEmulator(bucket, '127.0.0.1', 9199);
}

/* ---------- auth ---------- */

let uid = null;
const authListeners = new Set();
let markAuthReady;
const authReady = new Promise((resolve) => { markAuthReady = resolve; });

onAuthStateChanged(auth, (user) => {
  uid = user?.uid ?? null;
  if (user) startSync(user.uid);
  else stopSync();
  markAuthReady();
  authListeners.forEach((fn) => fn(user));
});

export const whenAuthReady = () => authReady.then(() => auth.currentUser);
export const currentUser = () => auth.currentUser;
export function onAuthChange(fn) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

export const signInWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signInWithEmail = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signUpWithEmail = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);

export async function signOutUser() {
  await signOut(auth);
  location.reload(); // drop every in-memory copy of the previous user's data
}

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/missing-password': 'Enter your password.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters for the password.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-blocked': 'The sign-in window was blocked. Allow pop-ups, or sign in with email.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/unauthorized-domain': 'This website is not allowed to sign in yet (Firebase → Authentication → Settings → Authorized domains).',
  'auth/operation-not-allowed': 'This sign-in method is not turned on in Firebase yet.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
};

/** Friendly message for a Firebase Auth error; '' means "user cancelled, say nothing". */
export function authErrorMessage(err) {
  return AUTH_ERRORS[err?.code] ?? 'Sign-in failed. Please try again.';
}

/* ---------- live sync ---------- */

let jobs = new Map();
let stopJobs = null;
let stopConnected = null;
let firstLoad = null;
let online = false;
const jobListeners = new Set();
const connectionListeners = new Set();
const errorListeners = new Set();

const requireUid = () => {
  if (!uid) throw new Error('Please sign in first.');
  return uid;
};
const userPath = (...parts) => ['fixlog/users', requireUid(), ...parts].join('/');
const jobRef = (id) => ref(rtdb, userPath('jobs', id));

/** RTDB drops empty arrays and may return arrays as objects; normalize restores the shape. */
const toArray = (v) => {
  if (Array.isArray(v)) return v.filter((x) => x != null);
  if (v && typeof v === 'object') return Object.keys(v).sort((a, b) => a - b).map((k) => v[k]);
  return [];
};
function fromDb(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return normalizeJob({
    ...raw,
    photos: toArray(raw.photos),
    steps: toArray(raw.steps).map((s) => (s && typeof s === 'object' ? { ...s, photos: toArray(s.photos) } : s)),
  });
}

function startSync(userId) {
  stopSync();
  let resolveFirst;
  let rejectFirst;
  firstLoad = new Promise((resolve, reject) => { resolveFirst = resolve; rejectFirst = reject; });
  firstLoad.catch(() => {});

  stopJobs = onValue(ref(rtdb, `fixlog/users/${userId}/jobs`), (snap) => {
    const next = new Map();
    snap.forEach((child) => {
      const job = fromDb(child.val());
      if (job) next.set(job.id, job);
    });
    jobs = next;
    resolveFirst();
    jobListeners.forEach((fn) => fn());
  }, (err) => {
    rejectFirst(err);
    errorListeners.forEach((fn) => fn(err));
  });

  stopConnected = onValue(ref(rtdb, '.info/connected'), (snap) => {
    online = snap.val() === true;
    connectionListeners.forEach((fn) => fn(online));
  });
}

function stopSync() {
  stopJobs?.();
  stopConnected?.();
  stopJobs = null;
  stopConnected = null;
  jobs = new Map();
  firstLoad = null;
}

async function ready() {
  requireUid();
  await firstLoad;
}

export function onJobsChange(fn) {
  jobListeners.add(fn);
  return () => jobListeners.delete(fn);
}
export function onConnectionChange(fn) {
  connectionListeners.add(fn);
  fn(online);
  return () => connectionListeners.delete(fn);
}
/** Writes rejected by the server (e.g. by security rules) are reported here. */
export function onSyncError(fn) {
  errorListeners.add(fn);
  return () => errorListeners.delete(fn);
}

/**
 * RTDB applies writes locally at once and syncs in the background. Don't
 * block the UI while offline: wait briefly for the server, then carry on and
 * report a late rejection through onSyncError.
 */
async function settle(write) {
  write.catch((err) => errorListeners.forEach((fn) => fn(err)));
  await Promise.race([write, new Promise((resolve) => { setTimeout(resolve, 2500); })]);
}

/* ---------- jobs ---------- */

export async function getAllJobs() {
  await ready();
  return [...jobs.values()].map((job) => structuredClone(job));
}

export async function getJob(id) {
  await ready();
  const job = jobs.get(id);
  return job ? structuredClone(job) : undefined;
}

export async function putJob(job) {
  await settle(set(jobRef(job.id), job));
}

export async function deleteJob(jobId, photoIds) {
  await settle(remove(jobRef(jobId)));
  deletePhotos(photoIds);
}

/** Bulk write that waits for the server to confirm (used by import and migration). */
export async function bulkPut(jobList, photoList = []) {
  for (const photo of photoList) await putPhoto(photo);
  if (jobList.length) {
    await update(ref(rtdb, userPath('jobs')), Object.fromEntries(jobList.map((job) => [job.id, job])));
  }
}

export async function clearAll(photoIds) {
  await settle(remove(ref(rtdb, userPath('jobs'))));
  deletePhotos(photoIds);
}

/* ---------- photos ---------- */

const photoRef = (id) => storageRef(bucket, `fixlog/${requireUid()}/${id}.jpg`);

export async function putPhoto({ id, blob }) {
  await uploadBytes(photoRef(id), blob, {
    contentType: 'image/jpeg',
    cacheControl: 'private, max-age=31536000, immutable',
  });
}

export const photoSrc = (id) => getDownloadURL(photoRef(id));
export const getPhotoBlob = (id) => getBlob(photoRef(id));

export async function deletePhotos(ids) {
  if (!ids?.length || !uid) return;
  await Promise.allSettled(ids.map((id) => deleteObject(photoRef(id))));
}
