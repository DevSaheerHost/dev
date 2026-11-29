/**
 * Local persistence on IndexedDB. There is no server: jobs and photos live
 * only in this browser. Two stores:
 *   jobs   – one record per repair job (steps embedded)
 *   photos – compressed image blobs, referenced from jobs by id
 */
const DB_NAME = 'fixlog';
const DB_VERSION = 1;

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('Storage is not available in this browser.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

const request = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
});

async function read(store, method, arg) {
  const db = await open();
  return request(db.transaction(store).objectStore(store)[method](arg));
}

export const getAllJobs = () => read('jobs', 'getAll');
export const getJob = (id) => read('jobs', 'get', id);
export const getPhoto = (id) => read('photos', 'get', id);
export const getAllPhotos = () => read('photos', 'getAll');

export async function putJob(job) {
  const db = await open();
  const tx = db.transaction('jobs', 'readwrite');
  tx.objectStore('jobs').put(job);
  await done(tx);
}

export async function putPhoto(photo) {
  const db = await open();
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put(photo);
  await done(tx);
}

export async function deletePhotos(ids) {
  if (!ids.length) return;
  const db = await open();
  const tx = db.transaction('photos', 'readwrite');
  const store = tx.objectStore('photos');
  ids.forEach((id) => store.delete(id));
  await done(tx);
}

/** Removes a job and every photo it owns in one atomic transaction. */
export async function deleteJob(jobId, photoIds) {
  const db = await open();
  const tx = db.transaction(['jobs', 'photos'], 'readwrite');
  tx.objectStore('jobs').delete(jobId);
  const photos = tx.objectStore('photos');
  photoIds.forEach((id) => photos.delete(id));
  await done(tx);
}

export async function bulkPut(jobs, photos) {
  const db = await open();
  const tx = db.transaction(['jobs', 'photos'], 'readwrite');
  const jobStore = tx.objectStore('jobs');
  const photoStore = tx.objectStore('photos');
  jobs.forEach((job) => jobStore.put(job));
  photos.forEach((photo) => photoStore.put(photo));
  await done(tx);
}

export async function clearAll() {
  const db = await open();
  const tx = db.transaction(['jobs', 'photos'], 'readwrite');
  tx.objectStore('jobs').clear();
  tx.objectStore('photos').clear();
  await done(tx);
}
