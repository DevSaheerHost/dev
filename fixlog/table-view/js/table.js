/**
 * FixLog table view: the same jobs and steps as the card view, shown as an
 * Excel-style workbook with two sheets. Reads and writes the same cloud
 * data through the shared store module, and refreshes live when anything
 * changes on another device or in the card view.
 */
import * as db from '../../js/db.js';
import { h, icon, toast, confirmDialog } from '../../js/ui.js';
import {
  ID_RE, STATUS, STEP_TYPES, createJob, deviceName, matchesQuery, newId, normalizeStep, removeJob, saveJob,
} from '../../js/store.js';
import { openLightbox, removePhotos } from '../../js/photos.js';
import { createGrid } from './grid.js';
import { jobColumns, stepColumns } from './sheets.js';
import { toCSV, downloadFile } from './csv.js';

const state = { sheet: 'jobs', query: '', status: 'all', jobId: 'all', jobs: [] };

/* ---------- data shaping ---------- */

const byNewest = (a, b) => b.createdAt - a.createdAt;

function jobRows() {
  return state.jobs
    .filter((j) => (state.status === 'all' || j.status === state.status) && matchesQuery(j, state.query))
    .sort(byNewest);
}

function stepRows() {
  const q = state.query.toLowerCase().trim();
  return state.jobs
    .filter((j) => state.jobId === 'all' || j.id === state.jobId)
    .sort(byNewest)
    .flatMap((job) => job.steps.map((step, index) => ({ job, step, index })))
    .filter(({ job, step }) => !q || [
      deviceName(job), step.title, step.note, step.value, STEP_TYPES[step.type].label,
    ].join(' ').toLowerCase().includes(q));
}

/* ---------- grids ---------- */

const showPhotos = (ids) => openLightbox(ids, 0);

const jobsGrid = createGrid({
  label: 'Jobs sheet',
  columns: jobColumns({ onShowSteps: (id) => switchSheet('steps', id), onShowPhotos: showPhotos }),
  getKey: (job) => job.id,
  emptyText: 'No jobs. Press “Add row” to start one.',
  onSelect: updateFormulaBar,
  async onCommit(job, col, value) {
    const fresh = await db.getJob(job.id);
    if (!fresh) throw new Error('This job was deleted');
    if (col.key === 'status' && value === 'open' && fresh.resolution && !(await confirmDialog({
      title: 'Reopen job?',
      message: 'Setting the status back to In progress clears the root cause and solution.',
      confirmText: 'Reopen',
    }))) {
      refresh();
      return;
    }
    await saveJob(col.edit.apply(fresh, value));
    await reload();
  },
});

const stepsGrid = createGrid({
  label: 'Steps sheet',
  columns: stepColumns({ onShowPhotos: showPhotos }),
  getKey: (row) => row.step.id,
  emptyText: 'No steps here. Select a job and press “Add row”.',
  onSelect: updateFormulaBar,
  async onCommit(row, col, value) {
    const fresh = await db.getJob(row.job.id);
    const index = fresh ? fresh.steps.findIndex((s) => s.id === row.step.id) : -1;
    if (index < 0) throw new Error('This step was deleted');
    const patched = normalizeStep(col.edit.apply(fresh.steps[index], value));
    if (!patched) throw new Error('Step title can’t be empty');
    const steps = [...fresh.steps];
    steps[index] = patched;
    await saveJob({ ...fresh, steps });
    await reload();
  },
});

const grids = { jobs: jobsGrid, steps: stepsGrid };
const activeGrid = () => grids[state.sheet];

/* ---------- chrome ---------- */

function toolButton(label, iconName, onClick, extra = '') {
  return h('button', { type: 'button', class: `tool ${extra}`.trim(), 'aria-label': label, title: label, onclick: onClick },
    icon(iconName), h('span', { class: 'tool-label', text: label }));
}

const nameBox = h('output', { class: 'name-box', 'aria-label': 'Selected cell' });
const fx = h('input', { class: 'fx-input', type: 'text', 'aria-label': 'Cell value', autocomplete: 'off', maxlength: 2000 });

let fxContext = null;
function updateFormulaBar(info) {
  fxContext = info;
  nameBox.textContent = info ? info.address : '';
  fx.value = info ? info.text : '';
  const typed = info?.editable && info.col.edit.type === 'text';
  fx.readOnly = !typed;
  fx.maxLength = typed ? info.col.edit.max || 200 : 2000;
  fx.placeholder = info && !typed ? (info.editable ? 'Double-tap the cell to pick a value' : 'Read-only cell') : '';
}

fx.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') { e.preventDefault(); updateFormulaBar(fxContext); activeGrid().focus(); }
  if (e.key === 'Enter' && !fx.readOnly) {
    e.preventDefault();
    await activeGrid().commitSelected(fx.value);
    activeGrid().focus();
  }
});

const search = h('input', {
  type: 'search', class: 'tool-search', placeholder: 'Filter rows…', 'aria-label': 'Filter rows', maxlength: 80,
  oninput: (e) => { state.query = e.target.value; refresh(); },
});

const statusFilter = h('select', {
  class: 'tool-select', 'aria-label': 'Status filter',
  onchange: (e) => { state.status = e.target.value; refresh(); },
}, h('option', { value: 'all', text: 'All statuses' }), Object.entries(STATUS).map(([v, l]) => h('option', { value: v, text: l })));

const jobFilter = h('select', {
  class: 'tool-select', 'aria-label': 'Job filter',
  onchange: (e) => { state.jobId = e.target.value; syncHash(); refresh(); },
});

function fillJobFilter() {
  const jobs = [...state.jobs].sort(byNewest);
  if (state.jobId !== 'all' && !jobs.some((j) => j.id === state.jobId)) state.jobId = 'all';
  jobFilter.replaceChildren(
    h('option', { value: 'all', text: 'All jobs' }),
    ...jobs.map((j) => h('option', { value: j.id, text: `${deviceName(j)} · ${j.complaint || 'No complaint'}`.slice(0, 70) })),
  );
  jobFilter.value = state.jobId;
}

const tabs = {
  jobs: h('button', { type: 'button', role: 'tab', class: 'sheet-tab', onclick: () => switchSheet('jobs') }, icon('table'), 'Jobs'),
  steps: h('button', { type: 'button', role: 'tab', class: 'sheet-tab', onclick: () => switchSheet('steps') }, icon('list'), 'Steps'),
};
const statusText = h('span', { class: 'status-text', 'aria-live': 'polite' });
const syncText = h('span', { class: 'sync-text' });

/* ---------- actions ---------- */

async function addRow() {
  if (state.sheet === 'jobs') {
    const job = createJob({ model: 'New device', complaint: 'Describe the problem' });
    await saveJob(job);
    state.query = '';
    state.status = 'all';
    search.value = '';
    statusFilter.value = 'all';
    navigator.storage?.persist?.().catch(() => {});
    await reload({ selectKey: job.id, selectCol: 'model' });
    jobsGrid.edit();
    return;
  }
  const targetId = state.jobId !== 'all' ? state.jobId : stepsGrid.selected()?.job.id;
  const fresh = targetId && await db.getJob(targetId);
  if (!fresh) {
    toast('Pick a job in the Job filter first', 'error');
    jobFilter.focus();
    return;
  }
  const step = normalizeStep({ id: newId(), type: 'check', title: 'New step', at: Date.now() });
  await saveJob({ ...fresh, steps: [...fresh.steps, step] });
  state.query = '';
  search.value = '';
  await reload({ selectKey: step.id, selectCol: 'title' });
  stepsGrid.edit();
}

async function deleteRow() {
  const row = activeGrid().selected();
  if (!row) return;
  if (state.sheet === 'jobs') {
    if (!(await confirmDialog({
      title: 'Delete this job?',
      message: `${deviceName(row)} with ${row.steps.length} steps and all its photos will be removed. This cannot be undone.`,
      confirmText: 'Delete job',
      danger: true,
    }))) return;
    await removeJob(row);
  } else {
    if (!(await confirmDialog({
      title: 'Delete step?',
      message: `Step ${row.index + 1} “${row.step.title}” of ${deviceName(row.job)} will be removed.`,
      confirmText: 'Delete step',
      danger: true,
    }))) return;
    const fresh = await db.getJob(row.job.id);
    if (fresh) await saveJob({ ...fresh, steps: fresh.steps.filter((s) => s.id !== row.step.id) });
    await removePhotos(row.step.photos);
  }
  toast('Row deleted');
  await reload();
}

function openCard() {
  const row = activeGrid().selected();
  if (!row) return;
  const id = state.sheet === 'jobs' ? row.id : row.job.id;
  if (ID_RE.test(id)) location.href = `../#/job/${id}`;
}

function exportCSV() {
  const grid = activeGrid();
  const columns = state.sheet === 'jobs'
    ? jobColumns({ onShowSteps() {}, onShowPhotos() {} })
    : stepColumns({ onShowPhotos() {} });
  const rows = grid.visibleRows();
  if (!rows.length) { toast('Nothing to export', 'error'); return; }
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(toCSV(columns, rows), `fixlog-${state.sheet}-${stamp}.csv`, 'text/csv;charset=utf-8');
  toast(`Exported ${rows.length} row${rows.length === 1 ? '' : 's'}`, 'success');
}

/* ---------- sheet switching & refresh ---------- */

function syncHash() {
  const hash = state.sheet === 'steps' && state.jobId !== 'all' ? `#/steps/${state.jobId}` : `#/${state.sheet}`;
  history.replaceState(null, '', hash);
}

function switchSheet(sheet, jobId) {
  state.sheet = sheet;
  if (jobId) state.jobId = jobId;
  jobFilter.value = state.jobId;
  for (const [name, tab] of Object.entries(tabs)) {
    const on = name === sheet;
    tab.setAttribute('aria-selected', String(on));
    grids[name].el.hidden = !on;
  }
  statusFilter.hidden = sheet !== 'jobs';
  jobFilter.hidden = sheet !== 'steps';
  syncHash();
  refresh();
  activeGrid().focus();
}

function refresh(options) {
  const rows = state.sheet === 'jobs' ? jobRows() : stepRows();
  activeGrid().setRows(rows, options);
  if (state.sheet === 'jobs') {
    const count = (s) => rows.filter((j) => j.status === s).length;
    statusText.textContent = `${rows.length} rows · ${count('open')} in progress · ${count('fixed')} fixed · ${count('unfixable')} not fixed`;
  } else {
    statusText.textContent = `${rows.length} steps · ${rows.filter((r) => r.step.type === 'check').length} checks`;
  }
}

async function reload(options) {
  state.jobs = await db.getAllJobs();
  fillJobFilter();
  refresh(options);
}

/* ---------- boot ---------- */

function readHash() {
  const [sheet, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (sheet === 'steps') {
    state.sheet = 'steps';
    if (ID_RE.test(id || '')) state.jobId = id;
  }
}

function layout() {
  document.getElementById('app').replaceChildren(
    h('header', { class: 'xl-title' },
      h('a', { class: 'title-back', href: '../', 'aria-label': 'Back to card view', title: 'Card view' }, icon('cards')),
      h('div', { class: 'title-text' },
        h('h1', { text: 'FixLog' }),
        h('span', { text: 'Repair workbook' })),
      h('button', { type: 'button', class: 'title-export', onclick: exportCSV }, icon('download'), h('span', { text: 'Export CSV' }))),

    h('div', { class: 'xl-toolbar', role: 'toolbar', 'aria-label': 'Sheet tools' },
      toolButton('Add row', 'plus', addRow, 'accent'),
      toolButton('Delete row', 'trash', deleteRow, 'danger'),
      toolButton('Open card', 'open', openCard),
      h('span', { class: 'tool-sep', 'aria-hidden': 'true' }),
      h('label', { class: 'tool-search-wrap' }, icon('search'), search),
      statusFilter,
      jobFilter),

    h('div', { class: 'xl-formula' },
      nameBox,
      h('span', { class: 'fx', 'aria-hidden': 'true', text: 'fx' }),
      fx),

    h('main', { class: 'xl-sheet' }, jobsGrid.el, stepsGrid.el),

    h('footer', { class: 'xl-footer' },
      h('div', { class: 'sheet-tabs', role: 'tablist', 'aria-label': 'Sheets' }, tabs.jobs, tabs.steps),
      statusText,
      syncText),
  );
}

/** Re-read when data changes elsewhere, but never under an open editor or dialog. */
let liveTimer = 0;
function refreshIfIdle() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    const busy = activeGrid().isEditing() || document.querySelector('dialog[open]')
      || document.activeElement === fx;
    if (busy) refreshIfIdle();
    else reload();
  }, 300);
}

async function boot() {
  const user = await db.whenAuthReady();
  if (!user) {
    location.replace('../'); // the card view hosts sign-in
    return;
  }
  readHash();
  layout();
  try {
    state.jobs = await db.getAllJobs();
    fillJobFilter();
    switchSheet(state.sheet);
    db.onJobsChange(refreshIfIdle);
    db.onConnectionChange((online) => {
      syncText.textContent = online ? '● Synced' : '● Offline';
      syncText.className = `sync-text ${online ? 'is-online' : 'is-offline'}`;
    });
    db.onSyncError(() => toast('A change could not be synced. Reload and try again.', 'error'));
  } catch {
    document.getElementById('app').replaceChildren(h('p', {
      class: 'boot-error',
      text: 'Could not load your jobs. Check your connection and reload.',
    }));
  }
}

// Signed out in another tab: hand over to the card view's sign-in screen.
db.onAuthChange((user) => { if (!user) location.replace('../'); });

boot();
