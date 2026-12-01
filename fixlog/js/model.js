/**
 * Data model: the shapes of a repair job and its steps, plus the strict
 * whitelist normalizers every record passes through on its way into or out
 * of storage (forms, imports, and data read back from the cloud).
 * Pure module: no imports, safe to use from any layer.
 */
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
