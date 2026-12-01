import * as db from '../db.js';
import { h, icon, btn, iconBtn, linkIconBtn, toast, confirmDialog, formatDate, formatStamp } from '../ui.js';
import {
  STATUS, STEP_TYPES, deviceName, formatReading, removeJob, sameModel, saveJob, summaryText,
} from '../store.js';
import { photoStrip } from '../photos.js';
import { appBar, statusBadge, emptyState } from './common.js';
import { goBack, replaceRoute } from '../nav.js';
import { openStepSheet } from './stepSheet.js';
import { openResolveSheet } from './resolveSheet.js';

export async function renderJob(root, app, id) {
  const job = await db.getJob(id);
  if (!job) return app.notFound();

  const similar = (await db.getAllJobs())
    .filter((j) => j.id !== job.id && j.status === 'fixed' && sameModel(j, job))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5);

  const rerender = () => app.render();

  const afterStep = async (updated, step) => {
    rerender();
    const worked = step?.type === 'action' && step.outcome === 'ok' && updated.status === 'open';
    if (worked && await confirmDialog({
      title: 'Device fixed?',
      message: `“${step.title}” worked. Close the job as fixed and record the root cause?`,
      confirmText: 'Close as fixed',
    })) {
      openResolveSheet(updated, rerender, { status: 'fixed' });
    }
  };

  const addStep = () => openStepSheet(job, null, afterStep);
  const editStep = (step) => openStepSheet(job, step, afterStep);

  async function reopen() {
    await saveJob({ ...job, status: 'open', resolution: null });
    toast('Job reopened');
    rerender();
  }

  async function remove() {
    const ok = await confirmDialog({
      title: 'Delete this job?',
      message: `${deviceName(job)} and all ${job.steps.length} steps and photos will be removed from your account on every device. This cannot be undone.`,
      confirmText: 'Delete job',
      danger: true,
    });
    if (!ok) return;
    await removeJob(job);
    toast('Job deleted');
    replaceRoute('#/');
  }

  root.replaceChildren(
    appBar({
      title: job.model,
      subtitle: job.brand || 'Device',
      back: () => goBack('#/'),
      actions: [
        iconBtn('share', 'Share summary', () => shareSummary(job)),
        linkIconBtn('edit', 'Edit job details', `#/job/${job.id}/edit`),
        iconBtn('trash', 'Delete job', remove, 'danger'),
      ],
    }),

    h('main', { class: 'page with-bar' },
      heroCard(job),
      job.resolution ? resolutionCard(job) : null,
      similar.length ? similarCard(similar) : null,

      h('section', { class: 'workflow', 'aria-label': 'Repair workflow' },
        h('div', { class: 'section-head' },
          h('h2', { text: 'Workflow' }),
          h('span', { class: 'count', text: `${job.steps.length} step${job.steps.length === 1 ? '' : 's'}` })),
        job.steps.length
          ? h('ol', { class: 'timeline' }, job.steps.map((s, i) => stepItem(s, i, editStep)))
          : emptyState({
            iconName: 'meter',
            title: 'Start with a check',
            text: 'Add your first measurement, e.g. DC power supply current when you press power.',
            action: btn('Add first step', { icon: 'plus', variant: 'primary', onClick: addStep }),
          }))),

    h('div', { class: 'bottom-bar' }, job.status === 'open'
      ? [
        btn('Close job', { icon: 'check', variant: 'success', onClick: () => openResolveSheet(job, rerender) }),
        btn('Add step', { icon: 'plus', variant: 'primary grow', onClick: addStep }),
      ]
      : [
        btn('Reopen', { icon: 'history', variant: 'ghost', onClick: reopen }),
        btn('Share summary', { icon: 'share', variant: 'primary grow', onClick: () => shareSummary(job) }),
      ]),
  );
  return undefined;
}

function heroCard(job) {
  const phoneDigits = job.phone.replace(/[^\d+]/g, '');
  const facts = [
    ['Customer', job.customer],
    ['Phone', job.phone && h('a', { href: `tel:${phoneDigits}`, class: 'link' }, icon('phone'), job.phone)],
    ['IMEI / serial', job.serial && h('span', { class: 'mono', text: job.serial })],
    ['Opened', formatDate(job.createdAt)],
  ].filter(([, v]) => v);

  return h('section', { class: 'card hero' },
    h('div', { class: 'hero-top' },
      statusBadge(job.status),
      h('span', { class: 'muted small', text: `Updated ${formatStamp(job.updatedAt)}` })),
    h('div', { class: 'complaint' },
      h('span', { class: 'eyebrow', text: 'Complaint' }),
      h('p', { text: job.complaint || '—' })),
    h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', {}, v)))),
    job.photos.length ? photoStrip(job.photos) : null);
}

function resolutionCard(job) {
  const fixed = job.status === 'fixed';
  return h('section', { class: `card resolution ${fixed ? 'is-fixed' : 'is-unfixed'}` },
    h('div', { class: 'resolution-head' },
      icon(fixed ? 'check' : 'ban'),
      h('h2', { text: fixed ? 'Fixed' : 'Not fixed' }),
      h('span', { class: 'muted small', text: formatStamp(job.resolution.at) })),
    job.resolution.cause ? h('div', { class: 'res-row' },
      h('span', { class: 'eyebrow', text: 'Root cause' }),
      h('p', { text: job.resolution.cause })) : null,
    job.resolution.solution ? h('div', { class: 'res-row' },
      h('span', { class: 'eyebrow', text: fixed ? 'Solution' : 'Reason' }),
      h('p', { text: job.resolution.solution })) : null);
}

function similarCard(jobs) {
  return h('details', { class: 'card similar', open: true },
    h('summary', {},
      icon('history'),
      h('span', { text: `Past fixes on this model (${jobs.length})` })),
    h('ul', {}, jobs.map((j) => h('li', {},
      h('a', { href: `#/job/${j.id}` },
        h('span', { class: 'similar-problem', text: j.complaint }),
        h('span', { class: 'similar-fix' }, icon('check'),
          j.resolution?.cause || j.resolution?.solution || 'Fixed'),
        h('span', { class: 'muted small', text: formatDate(j.updatedAt) }))))));
}

function stepItem(step, index, onEdit) {
  const type = STEP_TYPES[step.type];
  const outcome = step.outcome ? type.outcomes[step.outcome] : '';
  const reading = formatReading(step);

  return h('li', { class: `step type-${step.type}` },
    h('div', { class: 'step-node', 'aria-hidden': 'true' }, icon(type.icon)),
    h('article', { class: 'step-card' },
      h('div', { class: 'step-head' },
        h('span', { class: 'step-kind', text: `${index + 1} · ${type.label}` }),
        h('time', { datetime: new Date(step.at).toISOString(), text: formatStamp(step.at) }),
        iconBtn('edit', `Edit step ${index + 1}`, () => onEdit(step), 'small')),
      h('h3', { text: step.title }),
      reading || outcome ? h('div', { class: 'step-result' },
        reading ? h('span', { class: 'reading', text: reading }) : null,
        outcome ? h('span', { class: `outcome o-${step.outcome}`, text: outcome }) : null) : null,
      step.note ? h('p', { class: 'step-note', text: step.note }) : null,
      step.photos.length ? photoStrip(step.photos) : null));
}

async function shareSummary(job) {
  const text = summaryText(job);
  try {
    if (navigator.share) {
      await navigator.share({ title: `${deviceName(job)} · ${STATUS[job.status]}`, text });
      return;
    }
    await navigator.clipboard.writeText(text);
    toast('Summary copied to clipboard', 'success');
  } catch (err) {
    if (err?.name !== 'AbortError') toast('Could not share the summary', 'error');
  }
}
