/**
 * Photo display + capture components. Photos are served from Cloud Storage;
 * URLs are cached per photo id. A photo just taken on this device is shown
 * from its local blob straight away instead of waiting for a download.
 */
import * as db from './db.js';
import { processImage } from './images.js';
import { h, icon, iconBtn, toast } from './ui.js';

const MAX_PHOTOS = 12;
const urlCache = new Map(); // id -> Promise<string | null>

export function photoUrl(id) {
  if (!urlCache.has(id)) urlCache.set(id, db.photoSrc(id).catch(() => null));
  return urlCache.get(id);
}

export function forgetPhotos(ids) {
  for (const id of ids) {
    const pending = urlCache.get(id);
    urlCache.delete(id);
    pending?.then((url) => url?.startsWith('blob:') && URL.revokeObjectURL(url));
  }
}

export async function removePhotos(ids) {
  if (!ids.length) return;
  forgetPhotos(ids);
  await db.deletePhotos(ids);
}

/** Plain image (for use inside links/cards). */
export function photoImg(id, cls) {
  const img = h('img', { class: cls, alt: '', loading: 'lazy', decoding: 'async' });
  photoUrl(id).then((url) => { if (url) img.src = url; else img.classList.add('missing'); });
  return img;
}

/** Tappable thumbnail that opens the viewer on the whole gallery. */
export function photoThumb(id, gallery, index) {
  return h('button', {
    type: 'button',
    class: 'thumb',
    'aria-label': `Open photo ${index + 1} of ${gallery.length}`,
    onclick: (e) => { e.stopPropagation(); openLightbox(gallery, index); },
  }, photoImg(id, 'thumb-img'));
}

export function photoStrip(ids) {
  return h('div', { class: 'photo-strip' }, ids.map((id, i) => photoThumb(id, ids, i)));
}

export function openLightbox(ids, start = 0) {
  let index = start;
  const img = h('img', { class: 'lightbox-img', alt: '' });
  const counter = h('span', { class: 'lightbox-count' });

  const show = async () => {
    counter.textContent = `${index + 1} / ${ids.length}`;
    img.alt = `Photo ${index + 1}`;
    img.src = (await photoUrl(ids[index])) || '';
  };
  const move = (delta) => { index = (index + delta + ids.length) % ids.length; show(); };
  const many = ids.length > 1;

  const dlg = h('dialog', { class: 'lightbox', 'aria-label': 'Photo viewer' },
    h('div', { class: 'lightbox-stage' }, img),
    h('div', { class: 'lightbox-bar' },
      many ? iconBtn('back', 'Previous photo', () => move(-1)) : null,
      counter,
      many ? iconBtn('next', 'Next photo', () => move(1)) : null,
      iconBtn('x', 'Close viewer', () => dlg.close())));

  let touchX = null;
  dlg.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', (e) => {
    if (touchX === null || !many) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1);
    touchX = null;
  });
  dlg.addEventListener('keydown', (e) => {
    if (!many) return;
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.classList.contains('lightbox-stage')) dlg.close();
  });
  dlg.addEventListener('close', () => dlg.remove());

  document.body.append(dlg);
  dlg.showModal();
  show();
}

/**
 * Editable photo set. New photos are stored immediately; call commit() when
 * the parent form saves (deletes removed photos) or rollback() when it is
 * abandoned (deletes photos added during this edit).
 */
export function photoPicker(initial = []) {
  const ids = [...initial];
  const added = new Set();
  const removed = new Set();

  const grid = h('div', { class: 'photo-grid' });
  const status = h('span', { class: 'field-hint', 'aria-live': 'polite' });

  const onFiles = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    await addFiles(files);
  };
  const cameraInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: onFiles });
  const galleryInput = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: onFiles });

  async function addFiles(files) {
    const room = MAX_PHOTOS - ids.length;
    if (room <= 0) {
      toast(`Up to ${MAX_PHOTOS} photos per item`, 'error');
      return;
    }
    grid.classList.add('busy');
    let failed = 0;
    for (const [i, file] of files.slice(0, room).entries()) {
      status.textContent = `Uploading photo ${i + 1} of ${Math.min(files.length, room)}…`;
      try {
        const { blob, width, height } = await processImage(file);
        const id = crypto.randomUUID();
        await db.putPhoto({ id, blob, width, height });
        urlCache.set(id, Promise.resolve(URL.createObjectURL(blob)));
        ids.push(id);
        added.add(id);
        render();
      } catch {
        failed += 1;
      }
    }
    status.textContent = '';
    grid.classList.remove('busy');
    if (files.length > room) toast(`Only ${room} more photo${room === 1 ? '' : 's'} fit here`, 'error');
    if (failed) {
      const what = navigator.onLine ? 'could not be added' : 'need a connection to upload';
      toast(`${failed} photo${failed === 1 ? '' : 's'} ${what}`, 'error');
    }
  }

  function remove(id) {
    ids.splice(ids.indexOf(id), 1);
    if (added.delete(id)) removePhotos([id]);
    else removed.add(id);
    render();
  }

  function render() {
    const snapshot = [...ids];
    grid.replaceChildren(
      ...snapshot.map((id, i) => h('div', { class: 'photo-cell' },
        photoThumb(id, snapshot, i),
        iconBtn('x', 'Remove photo', () => remove(id), 'photo-remove'))),
      h('button', { type: 'button', class: 'photo-add', onclick: () => cameraInput.click() },
        icon('camera'), h('span', { text: 'Camera' })),
      h('button', { type: 'button', class: 'photo-add', onclick: () => galleryInput.click() },
        icon('image'), h('span', { text: 'Gallery' })),
    );
  }
  render();

  return {
    el: h('div', { class: 'photo-picker' }, grid, status, cameraInput, galleryInput),
    get ids() { return [...ids]; },
    commit: () => removePhotos([...removed]),
    rollback: () => removePhotos([...added]),
  };
}
