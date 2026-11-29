import { h, icon, btn, sheet, toast, confirmDialog, formatBytes, withBusy } from '../ui.js';
import { buildBackup, importBackup, wipeAll } from '../store.js';

/** Backup / restore / storage sheet. onChange re-renders the current view. */
export function openSettings(onChange) {
  const usage = h('span', { text: 'Checking…' });
  const persistLine = h('span', { text: 'Checking…' });
  const persistBtn = btn('Protect data', { icon: 'shield', variant: 'secondary small' });
  persistBtn.hidden = true;

  async function refreshStorage() {
    const storage = navigator.storage;
    if (!storage?.estimate) { usage.textContent = 'Unknown'; persistLine.textContent = 'Unknown'; return; }
    const { usage: used = 0 } = await storage.estimate();
    usage.textContent = formatBytes(used);
    const persisted = await storage.persisted?.();
    persistLine.textContent = persisted ? 'Protected from auto-cleanup' : 'Browser may clear it when space is low';
    persistBtn.hidden = Boolean(persisted) || !storage.persist;
  }
  persistBtn.addEventListener('click', () => withBusy(persistBtn, async () => {
    const granted = await navigator.storage.persist();
    toast(granted ? 'Storage protected' : 'Browser declined. Install the app or export backups often', granted ? 'success' : 'error');
    refreshStorage();
  }));

  const exportBtn = btn('Export backup', { icon: 'download', variant: 'primary grow' });
  exportBtn.addEventListener('click', () => withBusy(exportBtn, async () => {
    try {
      const blob = await buildBackup();
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const a = h('a', { href: url, download: `fixlog-backup-${stamp}.json`, hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast(`Backup saved (${formatBytes(blob.size)})`, 'success');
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
        refreshStorage();
        onChange();
      } catch (err) {
        toast(err.message || 'Import failed', 'error');
      }
    });
  });

  const wipeBtn = btn('Delete all data', { icon: 'trash', variant: 'ghost danger-text' });
  wipeBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete everything?',
      message: 'All jobs, steps and photos on this device will be erased. Export a backup first if you might need them.',
      confirmText: 'Delete all',
      danger: true,
    });
    if (!ok) return;
    await wipeAll();
    toast('All data deleted');
    refreshStorage();
    onChange();
  });

  sheet({
    title: 'Backup & data',
    body: h('div', { class: 'settings' },
      h('div', { class: 'privacy-note' },
        icon('shield'),
        h('p', { text: 'Everything stays on this device. No account, no server, no tracking. Photos are re-saved without GPS location or camera details.' })),
      h('dl', { class: 'facts' },
        h('div', {}, h('dt', { text: 'Storage used' }), h('dd', {}, usage)),
        h('div', {}, h('dt', { text: 'Status' }), h('dd', {}, persistLine))),
      persistBtn,
      h('div', { class: 'button-row' }, exportBtn, importBtn, fileInput),
      h('p', { class: 'field-hint', text: 'Importing merges the backup into your jobs. Jobs with the same ID are replaced.' }),
      h('hr'),
      wipeBtn),
  });
  refreshStorage();
}
