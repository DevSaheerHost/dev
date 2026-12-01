import { h, icon, btn, sheet, toast, confirmDialog, formatBytes, withBusy } from '../ui.js';
import { buildBackup, importBackup, wipeAll } from '../store.js';
import { currentUser, onConnectionChange, signOutUser } from '../db.js';

/** Account, sync status and backup sheet. onChange re-renders the current view. */
export function openSettings(onChange) {
  const user = currentUser();
  const status = h('span');
  const stopWatching = onConnectionChange((online) => {
    status.textContent = online ? 'Connected · changes sync live' : 'Offline · changes sync when back online';
    status.className = online ? 'ok-text' : 'warn-text';
  });

  const exportBtn = btn('Export backup', { icon: 'download', variant: 'primary grow' });
  exportBtn.addEventListener('click', () => withBusy(exportBtn, async () => {
    try {
      const { blob, missing } = await buildBackup();
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const a = h('a', { href: url, download: `fixlog-backup-${stamp}.json`, hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast(missing
        ? `Backup saved without ${missing} photo${missing === 1 ? '' : 's'} (download blocked)`
        : `Backup saved (${formatBytes(blob.size)})`, missing ? 'error' : 'success');
    } catch {
      toast('Could not create the backup', 'error');
    }
  }));

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const importBtn = btn('Import backup', { icon: 'upload', variant: 'secondary grow', onClick: () => fileInput.click() });
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    if (!file) return;
    await withBusy(importBtn, async () => {
      try {
        const { jobs, photos } = await importBackup(file);
        toast(`Imported ${jobs} job${jobs === 1 ? '' : 's'} and ${photos} photo${photos === 1 ? '' : 's'}`, 'success');
        onChange();
      } catch (err) {
        toast(err.message || 'Import failed', 'error');
      }
    });
  });

  const signOutBtn = btn('Sign out', { icon: 'logout', variant: 'secondary' });
  signOutBtn.addEventListener('click', () => withBusy(signOutBtn, signOutUser));

  const wipeBtn = btn('Delete all my jobs', { icon: 'trash', variant: 'ghost danger-text' });
  wipeBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete everything?',
      message: 'All jobs, steps and photos in your account will be erased on every device. Export a backup first if you might need them.',
      confirmText: 'Delete all',
      danger: true,
    });
    if (!ok) return;
    await wipeAll();
    toast('All jobs deleted');
    onChange();
  });

  sheet({
    title: 'Account & data',
    onClose: stopWatching,
    body: h('div', { class: 'settings' },
      h('div', { class: 'account-row' },
        h('span', { class: 'avatar', 'aria-hidden': 'true', text: (user?.email || user?.displayName || '?').slice(0, 1).toUpperCase() }),
        h('div', { class: 'account-text' },
          h('strong', { text: user?.displayName || user?.email || 'Signed in' }),
          user?.displayName && user?.email ? h('span', { class: 'muted small', text: user.email }) : null,
          status),
        signOutBtn),
      h('div', { class: 'privacy-note' },
        icon('shield'),
        h('p', { text: 'Your jobs are stored in your private FixLog account. Only you can read or change them. Photos are uploaded without GPS location or camera details.' })),
      h('div', { class: 'button-row' }, exportBtn, importBtn, fileInput),
      h('p', { class: 'field-hint', text: 'A backup is a single file with all jobs and photos. Importing merges it into your account; jobs with the same ID are replaced.' }),
      h('hr'),
      wipeBtn),
  });
}
