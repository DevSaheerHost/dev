/**
 * Column definitions for the two sheets. Each editable column has an
 * apply(record, value) that returns the patched record; storage-level
 * validation still happens in saveJob() / normalizeStep().
 */
import { h, icon, formatDate, formatStamp } from '../../js/ui.js';
import { LIMITS, STATUS, STEP_TYPES, UNITS, deviceName } from '../../js/store.js';

const statusOptions = Object.entries(STATUS);
const typeOptions = Object.entries(STEP_TYPES).map(([k, t]) => [k, t.label]);
const unitOptions = [['', '—'], ...UNITS.map((u) => [u, u])];

const closed = (job) => job.status !== 'open';

function linkCell(iconName, count, label) {
  if (!count) return '';
  return h('button', { type: 'button', class: 'cell-link', dataset: { action: '1' }, 'aria-label': label },
    icon(iconName), String(count));
}

const textCol = (key, label, width, max, { required = false, ...extra } = {}) => ({
  key,
  label,
  width,
  get: (row) => row[key],
  edit: { type: 'text', max, required, apply: (row, value) => ({ ...row, [key]: value }) },
  ...extra,
});

export function jobColumns({ onShowSteps, onShowPhotos }) {
  const resolutionCol = (key, label) => ({
    key,
    label,
    width: 210,
    get: (j) => j.resolution?.[key] || '',
    edit: {
      type: 'text',
      max: LIMITS.resolution,
      enabled: closed,
      lockedHint: 'Set Status to Fixed or Not fixed first',
      apply: (j, value) => ({
        ...j,
        resolution: { cause: '', solution: '', ...(j.resolution || {}), [key]: value, at: j.resolution?.at || Date.now() },
      }),
    },
  });

  return [
    {
      key: 'status',
      label: 'Status',
      width: 116,
      get: (j) => STATUS[j.status],
      cls: (j) => `st st-${j.status}`,
      sortValue: (j) => Object.keys(STATUS).indexOf(j.status),
      edit: { type: 'select', options: statusOptions, value: (j) => j.status, apply: (j, status) => ({ ...j, status }) },
    },
    textCol('brand', 'Brand', 110, LIMITS.brand),
    textCol('model', 'Model', 150, LIMITS.model, { required: true, cls: () => 'strong' }),
    textCol('complaint', 'Complaint', 230, LIMITS.complaint, { required: true }),
    {
      key: 'steps',
      label: 'Steps',
      width: 74,
      align: 'right',
      get: (j) => j.steps.length,
      sortValue: (j) => j.steps.length,
      render: (j) => linkCell('list', j.steps.length, `Show ${j.steps.length} steps`),
      action: (j) => onShowSteps(j.id),
    },
    resolutionCol('cause', 'Root cause'),
    resolutionCol('solution', 'Solution / reason'),
    textCol('customer', 'Customer', 140, LIMITS.customer),
    textCol('phone', 'Phone', 140, LIMITS.phone, { cls: () => 'mono' }),
    textCol('serial', 'IMEI / serial', 150, LIMITS.serial, { cls: () => 'mono' }),
    {
      key: 'photos',
      label: 'Photos',
      width: 78,
      align: 'right',
      get: (j) => j.photos.length || '',
      sortValue: (j) => j.photos.length,
      render: (j) => linkCell('image', j.photos.length, 'View device photos'),
      action: (j) => j.photos.length && onShowPhotos(j.photos),
    },
    { key: 'createdAt', label: 'Opened', width: 118, get: (j) => formatDate(j.createdAt), sortValue: (j) => j.createdAt, cls: () => 'dim' },
    { key: 'updatedAt', label: 'Updated', width: 140, get: (j) => formatStamp(j.updatedAt), sortValue: (j) => j.updatedAt, cls: () => 'dim' },
  ];
}

/* Step rows are { job, step, index }. */
export function stepColumns({ onShowPhotos }) {
  const isCheck = ({ step }) => step.type === 'check';
  const stepText = (key, label, width, max, extra = {}) => ({
    key,
    label,
    width,
    get: ({ step }) => step[key],
    edit: { type: 'text', max, apply: (step, value) => ({ ...step, [key]: value }), ...extra.edit },
    ...extra.col,
  });

  return [
    {
      key: 'job',
      label: 'Device',
      width: 160,
      get: ({ job }) => deviceName(job),
      merge: ({ job }) => job.id, // one cell per job, spanning all its steps
      cls: () => 'strong',
      sortValue: ({ job, index }) => `${deviceName(job).toLowerCase()}\u0000${String(index).padStart(4, '0')}`,
    },
    { key: 'index', label: 'Step', width: 58, align: 'right', get: ({ index }) => index + 1, sortValue: ({ index }) => index },
    {
      key: 'type',
      label: 'Type',
      width: 100,
      get: ({ step }) => STEP_TYPES[step.type].label,
      cls: ({ step }) => `ty ty-${step.type}`,
      edit: { type: 'select', options: typeOptions, value: ({ step }) => step.type, apply: (step, type) => ({ ...step, type }) },
    },
    stepText('title', 'Title', 220, LIMITS.title, { edit: { required: true } }),
    stepText('value', 'Reading', 96, LIMITS.value, {
      edit: { enabled: isCheck, lockedHint: 'Only Check steps have a reading' },
      col: { align: 'right', cls: () => 'mono' },
    }),
    {
      key: 'unit',
      label: 'Unit',
      width: 64,
      get: ({ step }) => step.unit,
      edit: {
        type: 'select',
        options: unitOptions,
        enabled: (row) => isCheck(row) && Boolean(row.step.value),
        lockedHint: 'Enter a reading first',
        value: ({ step }) => step.unit,
        apply: (step, unit) => ({ ...step, unit }),
      },
    },
    {
      key: 'outcome',
      label: 'Result',
      width: 110,
      get: ({ step }) => (step.outcome ? STEP_TYPES[step.type].outcomes[step.outcome] : ''),
      cls: ({ step }) => (step.outcome ? `oc oc-${step.outcome}` : ''),
      edit: {
        type: 'select',
        options: ({ step }) => [['', '—'], ...Object.entries(STEP_TYPES[step.type].outcomes)],
        enabled: ({ step }) => Object.keys(STEP_TYPES[step.type].outcomes).length > 0,
        lockedHint: 'Findings and notes have no result',
        value: ({ step }) => step.outcome,
        apply: (step, outcome) => ({ ...step, outcome }),
      },
    },
    stepText('note', 'Notes', 260, LIMITS.note),
    {
      key: 'photos',
      label: 'Photos',
      width: 78,
      align: 'right',
      get: ({ step }) => step.photos.length || '',
      sortValue: ({ step }) => step.photos.length,
      render: ({ step }) => linkCell('image', step.photos.length, 'View step photos'),
      action: ({ step }) => step.photos.length && onShowPhotos(step.photos),
    },
    { key: 'at', label: 'Time', width: 140, get: ({ step }) => formatStamp(step.at), sortValue: ({ step }) => step.at, cls: () => 'dim' },
  ];
}
