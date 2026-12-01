/**
 * FixLog: repair workflow notebook for phone technicians.
 * Sign-in gate, hash router, live refresh and boot. Routes:
 *   #/               job list
 *   #/new            new job
 *   #/job/:id        job workflow
 *   #/job/:id/edit   edit job details
 */
import { h, icon, btn, sheet, toast, withBusy } from './ui.js';
import { ID_RE } from './store.js';
import * as db from './db.js';
import { syncHistory } from './nav.js';
import { localJobCount, postponeMigration, uploadLocalJobs } from './migrate.js';
import { renderList } from './views/list.js';
import { renderJob } from './views/job.js';
import { renderJobForm } from './views/jobForm.js';
import { renderSignIn } from './views/signIn.js';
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
  if (!db.currentUser()) {
    renderSignIn(root);
    return;
  }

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
      messageView('Job not found', 'It may have been deleted, or it belongs to another account.'))),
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
      'Could not load your jobs',
      'Check your connection and reload. If it keeps happening, sign out and in again.',
    )));
  }

  if (token !== renderToken) return; // a newer navigation won
  root.replaceChildren(container);
  if (routeChanged) window.scrollTo(0, 0);
}

/* ---------- live updates from other devices ---------- */

let liveTimer = 0;
function refreshIfIdle() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    const route = parseRoute(location.hash || '#/');
    const busy = document.querySelector('dialog[open]')
      || document.activeElement?.matches('input, textarea, select');
    // Never re-render under the user's hands: forms and open sheets keep their state.
    if (!busy && (route.name === 'list' || route.name === 'job')) render();
  }, 300);
}

/* ---------- offline banner + sync errors ---------- */

const offlineBar = h('div', { class: 'offline-bar', role: 'status', hidden: true },
  icon('cloud'), 'Offline · your changes will sync when you reconnect');
document.body.append(offlineBar);

let wasOnline = null;
db.onConnectionChange((online) => {
  // Wait for the first successful connection before calling the app "offline".
  if (wasOnline === null && !online) return;
  offlineBar.hidden = online;
  if (wasOnline === false && online) toast('Back online · synced', 'success');
  wasOnline = online;
});

db.onSyncError((err) => {
  console.error(err);
  toast(err?.code === 'PERMISSION_DENIED' || /permission/i.test(err?.message || '')
    ? 'The server refused a change. Reload and try again.'
    : 'A change could not be synced', 'error');
});

/* ---------- one-time upload of jobs saved on this device ---------- */

async function offerMigration() {
  const count = await localJobCount();
  if (!count) return;
  const progress = h('p', { class: 'field-hint', 'aria-live': 'polite' });
  const uploadBtn = btn(`Upload ${count} job${count === 1 ? '' : 's'}`, { icon: 'upload', variant: 'primary grow' });
  let done = false;
  const dlg = sheet({
    title: 'Jobs found on this device',
    className: 'sheet-compact',
    body: h('div', { class: 'settings' },
      h('p', { class: 'sheet-text', text: `This phone has ${count} job${count === 1 ? '' : 's'} saved from before you signed in. Upload them to your account so they sync to all your devices?` }),
      progress),
    footer: [btn('Later', { variant: 'ghost', onClick: () => dlg.close() }), uploadBtn],
    onClose: () => { if (!done) postponeMigration(); },
  });
  uploadBtn.addEventListener('click', () => withBusy(uploadBtn, async () => {
    try {
      const result = await uploadLocalJobs((msg) => { progress.textContent = msg; });
      done = true;
      dlg.close();
      toast(`Uploaded ${result.jobs} job${result.jobs === 1 ? '' : 's'} and ${result.photos} photo${result.photos === 1 ? '' : 's'}`, 'success');
      render();
    } catch (err) {
      progress.textContent = err.message || 'Upload failed. Nothing was removed from this device.';
    }
  }));
}

/* ---------- boot ---------- */

window.addEventListener('hashchange', () => { syncHistory(); render(); });
syncHistory();

let unsubscribeJobs = null;
db.onAuthChange((user) => {
  unsubscribeJobs?.();
  unsubscribeJobs = user ? db.onJobsChange(refreshIfIdle) : null;
  lastHash = null;
  render();
  if (user) offerMigration();
});

root.replaceChildren(h('div', { class: 'boot' }, h('span', { class: 'logo' }, icon('chip')), h('p', { text: 'Loading…' })));

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
