/**
 * Job operations, search helpers and backup import/export on top of db.js.
 * Every record written to storage passes through normalizeJob() (model.js),
 * so data from forms and from imported files gets the same strict whitelist.
 */
import * as db from './db.js';
import {
  LIMITS, STATUS, STEP_TYPES, newId, normalizeJob,
} from './model.js';
import { blobToDataURL, dataURLToBlob } from './images.js';
import { forgetPhotos } from './photos.js';

export * from './model.js';

/* ---------- job operations ---------- */

export function createJob(fields) {
  const now = Date.now();
  return normalizeJob({ ...fields, id: newId(), status: 'open', steps: [], createdAt: now, updatedAt: now });
}

export async function saveJob(job) {
  const clean = normalizeJob({ ...job, updatedAt: Date.now() });
  if (!clean) throw new Error('Invalid job');
  await db.putJob(clean);
  return clean;
}

export const jobPhotoIds = (job) => [...job.photos, ...job.steps.flatMap((s) => s.photos)];

export async function removeJob(job) {
  const ids = jobPhotoIds(job);
  await db.deleteJob(job.id, ids);
  forgetPhotos(ids);
}

export function deviceName(job) {
  return [job.brand, job.model].filter(Boolean).join(' ');
}

export function matchesQuery(job, query) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const haystack = [
    job.brand, job.model, job.serial, job.customer, job.phone, job.complaint,
    job.resolution?.cause, job.resolution?.solution,
    ...job.steps.map((s) => `${s.title} ${s.note}`),
  ].join(' ').toLowerCase();
  return tokens.every((t) => haystack.includes(t));
}

/** "Galaxy M32", "M32" and "SM M32" all count as the same model. */
export function sameModel(a, b) {
  const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const x = key(a.model);
  const y = key(b.model);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 3 && /\d/.test(short) && long.endsWith(short);
}

export function formatReading(step) {
  return step.value ? `${step.value}${step.unit ? ` ${step.unit}` : ''}` : '';
}

export function summaryText(job) {
  const lines = [
    `${deviceName(job)} · ${STATUS[job.status]}`,
    `Problem: ${job.complaint || '-'}`,
    '',
    'Workflow:',
  ];
  job.steps.forEach((s, i) => {
    const type = STEP_TYPES[s.type];
    let line = `${i + 1}. [${type.label}] ${s.title}`;
    if (s.value) line += ` = ${formatReading(s)}`;
    if (s.outcome) line += ` (${type.outcomes[s.outcome]})`;
    lines.push(line);
    if (s.note) lines.push(`   ${s.note.replace(/\n/g, ' ')}`);
  });
  if (!job.steps.length) lines.push('-');
  if (job.resolution) {
    lines.push('', `Root cause: ${job.resolution.cause || '-'}`);
    lines.push(`${job.status === 'fixed' ? 'Solution' : 'Reason'}: ${job.resolution.solution || '-'}`);
  }
  return lines.join('\n');
}

/* ---------- backup ---------- */

const BACKUP_APP = 'fixlog';
const BACKUP_VERSION = 1;

/** Returns { blob, missing }: missing counts photos that could not be downloaded. */
export async function buildBackup() {
  const jobs = await db.getAllJobs();
  const photoData = {};
  let missing = 0;
  for (const id of new Set(jobs.flatMap(jobPhotoIds))) {
    try {
      photoData[id] = await blobToDataURL(await db.getPhotoBlob(id));
    } catch {
      missing += 1;
    }
  }
  const payload = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    jobs,
    photos: photoData,
  };
  return { blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }), missing };
}

export async function importBackup(file) {
  if (file.size > LIMITS.importBytes) throw new Error('Backup file is too large.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a valid backup.');
  }
  if (!data || data.app !== BACKUP_APP || data.version !== BACKUP_VERSION || !Array.isArray(data.jobs)) {
    throw new Error('This file is not a FixLog backup.');
  }

  const source = data.photos && typeof data.photos === 'object' ? data.photos : {};
  const photos = [];
  const available = new Set();
  const jobs = data.jobs.slice(0, LIMITS.jobs).map(normalizeJob).filter(Boolean);

  for (const id of new Set(jobs.flatMap(jobPhotoIds))) {
    const blob = Object.hasOwn(source, id) ? dataURLToBlob(source[id]) : null;
    if (blob) {
      photos.push({ id, blob, createdAt: Date.now() });
      available.add(id);
    }
  }

  // Drop references to photos that were missing or rejected.
  const keep = (ids) => ids.filter((id) => available.has(id));
  for (const job of jobs) {
    job.photos = keep(job.photos);
    job.steps.forEach((s) => { s.photos = keep(s.photos); });
  }

  forgetPhotos([...available]);
  await db.bulkPut(jobs, photos);
  return { jobs: jobs.length, photos: photos.length };
}

export async function wipeAll() {
  const ids = (await db.getAllJobs()).flatMap(jobPhotoIds);
  await db.clearAll(ids);
  forgetPhotos(ids);
}
