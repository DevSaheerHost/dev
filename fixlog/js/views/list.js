import * as db from '../db.js';
import { h, icon, iconBtn, linkIconBtn, segmented, timeAgo } from '../ui.js';
import { matchesQuery } from '../store.js';
import { photoImg } from '../photos.js';
import { statusBadge, emptyState } from './common.js';
import { openSettings } from './settings.js';

// Kept across navigations so returning to the list restores the view.
const view = { query: '', filter: 'all' };

const FILTERS = [['all', 'All'], ['open', 'In progress'], ['fixed', 'Fixed'], ['unfixable', 'Not fixed']];

export async function renderList(root, app) {
  const jobs = (await db.getAllJobs()).sort((a, b) => b.updatedAt - a.updatedAt);
  const count = (status) => jobs.filter((j) => j.status === status).length;
  const listEl = h('div', { class: 'job-list', 'aria-live': 'polite' });

  const update = () => {
    const visible = jobs.filter((j) => (view.filter === 'all' || j.status === view.filter)
      && matchesQuery(j, view.query));
    if (visible.length) listEl.replaceChildren(...visible.map(jobCard));
    else listEl.replaceChildren(jobs.length ? noMatches() : firstRun());
  };

  root.replaceChildren(
    h('header', { class: 'appbar home' },
      h('div', { class: 'brand' },
        h('span', { class: 'logo' }, icon('chip')),
        h('div', {},
          h('h1', { text: 'FixLog' }),
          h('p', { text: 'Repair workflow notebook' }))),
      h('div', { class: 'appbar-actions' },
        linkIconBtn('table', 'Table view', './table-view/'),
        iconBtn('database', 'Backup and data', () => openSettings(app.render)))),

    h('main', { class: 'page' },
      h('section', { class: 'stats', 'aria-label': 'Summary' },
        stat('In progress', count('open'), 'open'),
        stat('Fixed', count('fixed'), 'fixed'),
        stat('All jobs', jobs.length, 'all')),

      jobs.length ? h('div', { class: 'toolbar' },
        h('label', { class: 'search' },
          icon('search'),
          h('input', {
            type: 'search',
            placeholder: 'Search model, fault, part, customer…',
            'aria-label': 'Search jobs',
            maxlength: 80,
            autocomplete: 'off',
            value: view.query,
            oninput: (e) => { view.query = e.target.value; update(); },
          })),
        segmented({
          options: FILTERS,
          value: view.filter,
          label: 'Filter by status',
          onChange: (v) => { view.filter = v; update(); },
        })) : null,

      listEl),

    h('a', { class: 'fab', href: '#/new' }, icon('plus'), h('span', { text: 'New job' })),
  );
  update();
}

function stat(label, value, tone) {
  return h('div', { class: `stat tone-${tone}` },
    h('strong', { text: String(value) }),
    h('span', { text: label }));
}

function jobCard(job) {
  const media = job.photos[0]
    ? photoImg(job.photos[0], 'card-img')
    : h('div', { class: 'card-img placeholder' }, icon('device'));
  const steps = job.steps.length;

  return h('a', { class: 'card job-card', href: `#/job/${job.id}` },
    media,
    h('div', { class: 'card-main' },
      h('div', { class: 'card-top' },
        h('span', { class: 'eyebrow', text: job.brand || 'Device' }),
        statusBadge(job.status)),
      h('h3', { text: job.model }),
      job.complaint ? h('p', { class: 'clamp', text: job.complaint }) : null,
      job.resolution?.cause && job.status === 'fixed'
        ? h('p', { class: 'card-fix' }, icon('check'), job.resolution.cause) : null,
      h('div', { class: 'meta' },
        h('span', {}, icon('list'), `${steps} step${steps === 1 ? '' : 's'}`),
        h('span', { text: timeAgo(job.updatedAt) }),
        job.customer ? h('span', { class: 'ellipsis', text: job.customer }) : null)));
}

function firstRun() {
  return emptyState({
    iconName: 'chip',
    title: 'No repair jobs yet',
    text: 'Log every check, reading and fix while you work. When the same model comes back, your notes show you what worked.',
    action: h('a', { class: 'btn primary', href: '#/new' }, icon('plus'), h('span', { text: 'Start first job' })),
  });
}

function noMatches() {
  return emptyState({
    iconName: 'search',
    title: 'Nothing matches',
    text: 'Try another model name, part or fault, or switch the status filter.',
  });
}
