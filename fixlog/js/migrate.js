/**
 * One-time move of jobs saved on this device (pre-cloud IndexedDB) into the
 * signed-in account. Photos upload first; the local copy is only erased
 * after the server has confirmed every job, so nothing is lost on failure.
 */
import * as local from './local-db.js';
import * as db from './db.js';
import { normalizeJob } from './model.js';
import { jobPhotoIds } from './store.js';

const DISMISS_KEY = 'fixlog:migrate-later';

async function hasLocalDatabase() {
  // Avoid creating an empty legacy database just to look inside it.
  if (!indexedDB.databases) return true;
  const list = await indexedDB.databases();
  return list.some((d) => d.name === 'fixlog');
}

export async function localJobCount() {
  try {
    if (sessionStorage.getItem(DISMISS_KEY) || !(await hasLocalDatabase())) return 0;
    return (await local.getAllJobs()).length;
  } catch {
    return 0;
  }
}

export const postponeMigration = () => sessionStorage.setItem(DISMISS_KEY, '1');

export async function uploadLocalJobs(onProgress = () => {}) {
  const jobs = (await local.getAllJobs()).map(normalizeJob).filter(Boolean);
  const ids = [...new Set(jobs.flatMap(jobPhotoIds))];
  let failed = 0;

  for (const [i, id] of ids.entries()) {
    onProgress(`Uploading photo ${i + 1} of ${ids.length}…`);
    try {
      const rec = await local.getPhoto(id);
      if (rec?.blob instanceof Blob) await db.putPhoto({ id, blob: rec.blob });
    } catch {
      failed += 1;
    }
  }
  if (failed) {
    throw new Error(`${failed} photo${failed === 1 ? '' : 's'} failed to upload. Nothing was removed from this device. Try again on a better connection.`);
  }

  onProgress('Saving jobs…');
  await db.bulkPut(jobs);
  await local.clearAll();
  return { jobs: jobs.length, photos: ids.length };
}
