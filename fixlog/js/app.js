/**
 * FixLog: repair workflow notebook for phone technicians.
 * Hash router + boot. Routes:
 *   #/               job list
 *   #/new            new job
 *   #/job/:id        job workflow
 *   #/job/:id/edit   edit job details
 */
import { h, icon } from './ui.js';
import { ID_RE } from './store.js';
import { syncHistory } from './nav.js';
import { renderList } from './views/list.js';
import { renderJob } from './views/job.js';
import { renderJobForm } from './views/jobForm.js';
import { emptyState } from './views/common.js';

const root = document.getElementById('app');
let renderToken = 0;
let leaveHandler = null;
let lastHash = null;

function parseRoute(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'list' };
  if (parts.length === 1 && parts[0] === 'new') return { name: 'new' };
  if (parts[0] === 'job' && ID_RE.test(parts[1] || '')) {
    if (parts.length === 2) return { name: 'job', id: parts[1] };
    if (parts.length === 3 && parts[2] === 'edit') return { name: 'edit', id: parts[1] };
  }
  return { name: 'notfound' };
}

function messageView(title, text) {
  return emptyState({
    iconName: 'alert',
    title,
    text,
    action: h('a', { class: 'btn primary', href: '#/' }, icon('back'), h('span', { text: 'All jobs' })),
  });
}

async function render() {
  const token = ++renderToken;
  const hash = location.hash || '#/';
  const routeChanged = hash !== lastHash;
  lastHash = hash;

  if (leaveHandler) {
    const fn = leaveHandler;
    leaveHandler = null;
    try { await fn(); } catch { /* best-effort cleanup */ }
  }

  const container = h('div', { class: 'view' });
  const route = parseRoute(hash);
  // Context handed to views: re-render, leave hook, and a not-found screen.
  const ctx = {
    render,
    onLeave(fn) { leaveHandler = fn; },
    notFound: () => container.replaceChildren(h('main', { class: 'page' },
      messageView('Job not found', 'It may have been deleted, or the link is from another device.'))),
  };

  try {
    if (route.name === 'list') await renderList(container, ctx);
    else if (route.name === 'new') await renderJobForm(container, ctx, null);
    else if (route.name === 'job') await renderJob(container, ctx, route.id);
    else if (route.name === 'edit') await renderJobForm(container, ctx, route.id);
    else container.append(h('main', { class: 'page' }, messageView('Page not found', 'That link does not exist.')));
  } catch (err) {
    console.error(err);
    container.replaceChildren(h('main', { class: 'page' }, messageView(
      'Storage unavailable',
      'FixLog saves data in your browser. Private / incognito mode or blocked site data can prevent that.',
    )));
  }

  if (token !== renderToken) return; // a newer navigation won
  root.replaceChildren(container);
  if (routeChanged) window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => { syncHistory(); render(); });
syncHistory();
render();

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
