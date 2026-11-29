/**
 * Domain model: job + step shapes, validation and backup import/export.
 * Every record written to storage passes through normalizeJob(), so data
 * from forms and from imported files gets the same strict whitelist.
 */
import * as db from './db.js';
import { blobToDataURL, dataURLToBlob } from './images.js';
import { forgetPhotos } from './photos.js';

export const STATUS = {
  open: 'In progress',
  fixed: 'Fixed',
  unfixable: 'Not fixed',
};

export const STEP_TYPES = {
  check: { label: 'Check', icon: 'meter', outcomes: { ok: 'Normal', fault: 'Abnormal' } },
  action: { label: 'Action', icon: 'wrench', outcomes: { ok: 'Worked', nochange: 'No change' } },
  finding: { label: 'Finding', icon: 'alert', outcomes: {} },
  note: { label: 'Note', icon: 'note', outcomes: {} },
};

export const UNITS = ['V', 'mV', 'A', 'mA', 'Ω', 'kΩ', '°C', '%'];

export const PRESETS = {
  check: [
    { title: 'DC power supply current', unit: 'A' },
    { title: 'Battery voltage', unit: 'V' },
    { title: 'VBAT / VPH_PWR line', unit: 'V' },
    { title: 'Charging current', unit: 'A' },
    { title: 'Short to ground', unit: 'Ω' },
    { title: 'Diode mode reading', unit: 'mV' },
    { title: 'Thermal hot spot', unit: '°C' },
    { title: 'PC / USB detection', unit: '' },
  ],
  action: [
    'Reball CPU', 'Reball PMIC', 'Reflow board', 'Replace component', 'Remove shorted capacitor',
    'Jumper wire', 'Ultrasonic cleaning', 'Flash firmware', 'Replace battery', 'Replace charging port',
  ].map((title) => ({ title })),
  finding: [
    'Short on power line', 'Damaged resistor', 'Damaged capacitor', 'Faulty IC', 'Corrosion / water damage',
    'Broken track', 'Faulty connector',
  ].map((title) => ({ title })),
  note: [],
};

export const BRANDS = [
  'Samsung', 'Apple', 'Xiaomi', 'Redmi', 'Poco', 'Realme', 'Oppo', 'Vivo', 'iQOO', 'OnePlus',
  'Motorola', 'Nokia', 'Google', 'Infinix', 'Tecno', 'Itel', 'Honor', 'Huawei', 'Lava', 'Nothing',
];

export const COMPLAINTS = [
  'Dead', 'Not charging', 'Boot loop', 'No display', 'No touch', 'No network', 'No sound',
  'Mic not working', 'Water damage', 'Heating', 'Auto restart', 'Camera not working',
];

export const LIMITS = {
  brand: 40, model: 60, serial: 40, customer: 80, phone: 20, complaint: 600,
  title: 120, value: 24, note: 2000, resolution: 600,
  photos: 12, steps: 300, jobs: 5000,
  importBytes: 250 * 1024 * 1024,
};

export const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const newId = () => crypto.randomUUID();

/* ---------- validation primitives ---------- */

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const text = (v, max) => (typeof v === 'string' ? v.replace(CONTROL_CHARS, '').trim().slice(0, max) : '');
const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const stamp = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : Date.now());
const photoIds = (v) => (Array.isArray(v)
  ? [...new Set(v.filter((id) => typeof id === 'string' && ID_RE.test(id)))].slice(0, LIMITS.photos)
  : []);

export function normalizeStep(raw) {
  if (!raw || typeof raw !== 'object' || !ID_RE.test(raw.id)) return null;
  const type = oneOf(raw.type, Object.keys(STEP_TYPES), 'note');
  const title = text(raw.title, LIMITS.title);
  if (!title) return null;
  const value = type === 'check' ? text(raw.value, LIMITS.value) : '';
  return {
    id: raw.id,
    type,
    title,
    value,
    unit: value ? oneOf(raw.unit, UNITS, '') : '',
    outcome: oneOf(raw.outcome, Object.keys(STEP_TYPES[type].outcomes), ''),
    note: text(raw.note, LIMITS.note),
    photos: photoIds(raw.photos),
    at: stamp(raw.at),
  };
}

export function normalizeJob(raw) {
  if (!raw || typeof raw !== 'object' || !ID_RE.test(raw.id)) return null;
  const model = text(raw.model, LIMITS.model);
  if (!model) return null;
  const status = oneOf(raw.status, Object.keys(STATUS), 'open');
  const res = raw.resolution && typeof raw.resolution === 'object' ? raw.resolution : null;
  return {
    id: raw.id,
    brand: text(raw.brand, LIMITS.brand),
    model,
    serial: text(raw.serial, LIMITS.serial),
    customer: text(raw.customer, LIMITS.customer),
    phone: text(raw.phone, LIMITS.phone).replace(/[^\d+\-\s()]/g, ''),
    complaint: text(raw.complaint, LIMITS.complaint),
    status,
    resolution: status !== 'open' && res ? {
      cause: text(res.cause, LIMITS.resolution),
      solution: text(res.solution, LIMITS.resolution),
      at: stamp(res.at),
    } : null,
    photos: photoIds(raw.photos),
    steps: Array.isArray(raw.steps)
      ? raw.steps.slice(0, LIMITS.steps).map(normalizeStep).filter(Boolean)
      : [],
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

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

export async function buildBackup() {
  const [jobs, photos] = await Promise.all([db.getAllJobs(), db.getAllPhotos()]);
  const used = new Set(jobs.flatMap(jobPhotoIds));
  const photoData = {};
  for (const photo of photos) {
    if (used.has(photo.id)) photoData[photo.id] = await blobToDataURL(photo.blob);
  }
  const payload = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    jobs,
    photos: photoData,
  };
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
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
  const jobs = await db.getAllJobs();
  await db.clearAll();
  forgetPhotos(jobs.flatMap(jobPhotoIds));
}
