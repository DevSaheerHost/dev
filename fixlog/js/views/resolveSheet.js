import * as db from '../db.js';
import { h, btn, field, group, segmented, sheet, toast, withBusy } from '../ui.js';
import { LIMITS, saveJob } from '../store.js';

const COPY = {
  fixed: { solution: 'Solution: what fixed it', placeholder: 'Replaced R2104 (10Ω) on VBAT line', save: 'Mark as fixed' },
  unfixable: { solution: 'Reason it was not fixed', placeholder: 'CPU dead, board not worth repairing', save: 'Close as not fixed' },
};

/** Close a job as fixed / not fixed, with root cause and solution. */
export function openResolveSheet(job, onSaved, { status } = {}) {
  const draft = { status: status || (job.status === 'unfixable' ? 'unfixable' : 'fixed') };
  const reversed = [...job.steps].reverse();
  const lastFinding = reversed.find((s) => s.type === 'finding');
  const lastFix = reversed.find((s) => s.type === 'action' && s.outcome === 'ok');

  const cause = h('textarea', {
    rows: 2, maxlength: LIMITS.resolution,
    placeholder: 'Shorted capacitor on PMIC input',
    value: job.resolution?.cause || lastFinding?.title || '',
  });
  const solution = h('textarea', {
    rows: 2, maxlength: LIMITS.resolution,
    value: job.resolution?.solution || lastFix?.title || '',
  });
  const solutionField = field('', solution);
  const saveBtn = btn('', { icon: 'check', variant: 'primary grow' });

  const applyCopy = () => {
    const copy = COPY[draft.status];
    solutionField.querySelector('.field-label').textContent = copy.solution;
    solution.placeholder = copy.placeholder;
    saveBtn.querySelector('span').textContent = copy.save;
    saveBtn.className = `btn grow ${draft.status === 'fixed' ? 'success' : 'danger'}`;
  };

  async function save() {
    try {
      const fresh = (await db.getJob(job.id)) || job;
      await saveJob({
        ...fresh,
        status: draft.status,
        resolution: { cause: cause.value, solution: solution.value, at: Date.now() },
      });
      dlg.close();
      toast(draft.status === 'fixed' ? 'Nice work. Job closed as fixed' : 'Job closed', 'success');
      onSaved();
    } catch {
      toast('Could not close the job', 'error');
    }
  }
  saveBtn.addEventListener('click', () => withBusy(saveBtn, save));

  const dlg = sheet({
    title: 'Close job',
    body: h('div', { class: 'form' },
      group('Outcome', segmented({
        options: [['fixed', 'Fixed'], ['unfixable', 'Not fixed']],
        value: draft.status,
        label: 'Outcome',
        onChange: (v) => { draft.status = v; applyCopy(); },
      })),
      field('Root cause', cause, 'Saved for next time this model comes in.'),
      solutionField),
    footer: saveBtn,
  });
  applyCopy();
}
