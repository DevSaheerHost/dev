import * as db from '../db.js';
import { h, btn, field, group, segmented, chipRow, sheet, toast, confirmDialog, withBusy } from '../ui.js';
import { LIMITS, PRESETS, STEP_TYPES, UNITS, newId, normalizeStep, saveJob } from '../store.js';
import { photoPicker, removePhotos } from '../photos.js';

const PLACEHOLDERS = {
  check: 'What did you measure?',
  action: 'What did you do?',
  finding: 'What did you find?',
  note: 'Note title',
};

/**
 * Add or edit one workflow step. onSaved(updatedJob, step|null) runs after
 * the job is stored; step is null when the step was deleted.
 */
export function openStepSheet(job, step, onSaved) {
  const editing = Boolean(step);
  const draft = { type: step?.type || 'check', outcome: step?.outcome || '' };
  const picker = photoPicker(step?.photos || []);
  let saved = false;

  const title = h('input', { maxlength: LIMITS.title, value: step?.title || '', autocomplete: 'off' });
  const value = h('input', {
    class: 'mono', inputmode: 'decimal', maxlength: LIMITS.value, autocomplete: 'off',
    placeholder: '0.45', value: step?.value || '',
  });
  const unit = h('select', { 'aria-label': 'Unit' },
    h('option', { value: '', text: '—' }),
    UNITS.map((u) => h('option', { value: u, text: u })));
  unit.value = step?.unit ?? 'V';
  const note = h('textarea', {
    rows: 3, maxlength: LIMITS.note, value: step?.note || '',
    placeholder: 'Details: test point, part number, location on board…',
  });

  const presets = h('div');
  const reading = h('div', { class: 'row-reading' }, field('Reading', value), field('Unit', unit));
  const outcome = h('div');

  function renderType() {
    const list = PRESETS[draft.type];
    presets.replaceChildren(list.length
      ? group('Quick pick', chipRow(list, (p) => {
        title.value = p.title;
        title.removeAttribute('aria-invalid');
        if (p.unit !== undefined) unit.value = p.unit;
        (draft.type === 'check' ? value : note).focus();
      }))
      : '');
    reading.hidden = draft.type !== 'check';
    title.placeholder = PLACEHOLDERS[draft.type];

    const options = Object.entries(STEP_TYPES[draft.type].outcomes);
    if (!options.some(([k]) => k === draft.outcome)) draft.outcome = '';
    outcome.replaceChildren(options.length
      ? group('Result', segmented({
        options: [['', 'Not set'], ...options],
        value: draft.outcome,
        label: 'Result',
        onChange: (v) => { draft.outcome = v; },
      }))
      : '');
  }

  const typePicker = segmented({
    options: Object.entries(STEP_TYPES).map(([k, t]) => [k, t.label]),
    value: draft.type,
    label: 'Step type',
    onChange: (v) => { draft.type = v; renderType(); },
  });
  typePicker.classList.add('type-picker');
  renderType();

  async function latestJob() {
    const fresh = await db.getJob(job.id);
    if (!fresh) throw new Error('Job no longer exists');
    return fresh;
  }

  async function save() {
    const cleanTitle = title.value.trim();
    if (!cleanTitle) {
      title.setAttribute('aria-invalid', 'true');
      title.focus();
      toast('Give this step a short title', 'error');
      return;
    }
    const isCheck = draft.type === 'check';
    const data = normalizeStep({
      id: step?.id || newId(),
      type: draft.type,
      title: cleanTitle,
      value: isCheck ? value.value : '',
      unit: isCheck ? unit.value : '',
      outcome: draft.outcome,
      note: note.value,
      photos: picker.ids,
      at: step?.at || Date.now(),
    });
    try {
      const fresh = await latestJob();
      const steps = editing
        ? fresh.steps.map((s) => (s.id === data.id ? data : s))
        : [...fresh.steps, data];
      const updated = await saveJob({ ...fresh, steps });
      await picker.commit();
      saved = true;
      dlg.close();
      toast(editing ? 'Step updated' : 'Step added', 'success');
      onSaved(updated, data);
    } catch {
      toast('Could not save the step', 'error');
    }
  }

  async function remove() {
    const ok = await confirmDialog({
      title: 'Delete step?',
      message: `“${step.title}” and its photos will be removed.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const fresh = await latestJob();
      const updated = await saveJob({ ...fresh, steps: fresh.steps.filter((s) => s.id !== step.id) });
      await removePhotos([...new Set([...step.photos, ...picker.ids])]);
      saved = true;
      dlg.close();
      toast('Step deleted');
      onSaved(updated, null);
    } catch {
      toast('Could not delete the step', 'error');
    }
  }

  const saveBtn = btn(editing ? 'Save step' : 'Add step', { icon: 'check', variant: 'primary grow' });
  saveBtn.addEventListener('click', () => withBusy(saveBtn, save));

  const form = h('form', {
    class: 'form',
    novalidate: true,
    onsubmit: (e) => { e.preventDefault(); withBusy(saveBtn, save); },
  },
  typePicker,
  presets,
  field('Title', title),
  reading,
  outcome,
  field('Notes', note),
  group('Photos', picker.el));

  const dlg = sheet({
    title: editing ? 'Edit step' : `Step ${job.steps.length + 1}`,
    body: form,
    footer: [
      editing ? btn('Delete', { icon: 'trash', variant: 'ghost danger-text', onClick: remove }) : null,
      saveBtn,
    ],
    onClose: () => { if (!saved) picker.rollback(); },
  });
  if (!editing) title.focus();
}
