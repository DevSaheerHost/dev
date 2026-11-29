import * as db from '../db.js';
import { h, btn, field, group, chipRow, toast, withBusy } from '../ui.js';
import { BRANDS, COMPLAINTS, LIMITS, createJob, saveJob } from '../store.js';
import { photoPicker } from '../photos.js';
import { appBar } from './common.js';
import { goBack, replaceRoute } from '../nav.js';

export async function renderJobForm(root, app, id) {
  const existing = id ? await db.getJob(id) : null;
  if (id && !existing) return app.notFound();

  const job = existing || {};
  const picker = photoPicker(job.photos || []);
  let saved = false;
  app.onLeave(() => (saved ? undefined : picker.rollback()));

  const input = (name, props = {}) => h('input', {
    name, value: job[name] || '', maxlength: LIMITS[name], autocomplete: 'off', ...props,
  });

  const brand = input('brand', { list: 'brand-list', placeholder: 'Samsung', autocapitalize: 'words' });
  const model = input('model', { placeholder: 'Galaxy M32', required: true, autocapitalize: 'words' });
  const serial = input('serial', { placeholder: 'Optional', spellcheck: 'false' });
  const customer = input('customer', { placeholder: 'Optional', autocapitalize: 'words' });
  const phone = input('phone', { type: 'tel', inputmode: 'tel', placeholder: 'Optional' });
  const complaint = h('textarea', {
    name: 'complaint', rows: 3, maxlength: LIMITS.complaint, required: true,
    placeholder: 'Dead, no power. Customer says it died while charging.',
    value: job.complaint || '',
  });

  const addComplaint = ({ title }) => {
    const current = complaint.value.trim();
    if (current.toLowerCase().includes(title.toLowerCase())) return;
    complaint.value = current ? `${current}, ${title}` : title;
    complaint.focus();
  };

  const saveBtn = btn(existing ? 'Save changes' : 'Create job', { icon: 'check', variant: 'primary grow', type: 'submit' });

  const invalid = (el, message) => {
    el.setAttribute('aria-invalid', 'true');
    el.addEventListener('input', () => el.removeAttribute('aria-invalid'), { once: true });
    el.focus();
    toast(message, 'error');
  };

  async function submit(e) {
    e.preventDefault();
    if (!model.value.trim()) return invalid(model, 'Enter the device model');
    if (!complaint.value.trim()) return invalid(complaint, 'Describe the problem');

    await withBusy(saveBtn, async () => {
      const fields = {
        brand: brand.value,
        model: model.value,
        serial: serial.value,
        customer: customer.value,
        phone: phone.value,
        complaint: complaint.value,
        photos: picker.ids,
      };
      try {
        const result = existing
          ? await saveJob({ ...(await db.getJob(existing.id)), ...fields })
          : await saveJob(createJob(fields));
        await picker.commit();
        saved = true;
        if (!existing) navigator.storage?.persist?.().catch(() => {});
        toast(existing ? 'Job updated' : 'Job created', 'success');
        replaceRoute(`#/job/${result.id}`);
      } catch {
        toast('Could not save. Is storage full or blocked?', 'error');
      }
    });
  }

  root.replaceChildren(
    appBar({
      title: existing ? 'Edit job' : 'New repair job',
      subtitle: existing ? job.model : 'Step 1 · device & problem',
      back: () => goBack(existing ? `#/job/${existing.id}` : '#/'),
    }),
    h('form', { class: 'page form', novalidate: true, onsubmit: submit },
      h('section', { class: 'card panel' },
        h('h2', { class: 'panel-title', text: 'Device' }),
        h('div', { class: 'row-2' },
          field('Brand', brand),
          field('Model *', model)),
        field('IMEI / serial', serial),
        h('datalist', { id: 'brand-list' }, BRANDS.map((b) => h('option', { value: b })))),

      h('section', { class: 'card panel' },
        h('h2', { class: 'panel-title', text: 'Problem' }),
        field('Customer complaint *', complaint),
        group('Quick add', chipRow(COMPLAINTS.map((title) => ({ title })), addComplaint))),

      h('section', { class: 'card panel' },
        h('h2', { class: 'panel-title', text: 'Customer' }),
        h('div', { class: 'row-2' },
          field('Name', customer),
          field('Phone', phone))),

      h('section', { class: 'card panel' },
        h('h2', { class: 'panel-title', text: 'Device photos' }),
        h('p', { class: 'panel-hint', text: 'Condition on arrival: screen, back, board. Location data is removed automatically.' }),
        picker.el),

      h('div', { class: 'bottom-bar' },
        btn('Cancel', { variant: 'ghost', onClick: () => goBack(existing ? `#/job/${existing.id}` : '#/') }),
        saveBtn)),
  );
  if (!existing) model.focus({ preventScroll: true });
  return undefined;
}
