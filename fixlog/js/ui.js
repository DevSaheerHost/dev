/**
 * Tiny DOM toolkit. All text goes in through textContent / text nodes, never
 * innerHTML, so user input can't inject markup or scripts.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

/* Static, trusted path data (24×24, stroked). */
const ICONS = {
  plus: ['M12 5v14', 'M5 12h14'],
  back: ['M15 18l-6-6 6-6'],
  next: ['M9 6l6 6-6 6'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  search: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14', 'M20 20l-4-4'],
  camera: ['M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7'],
  image: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M4 16l5-5 4 4 2.5-2.5L20 17', 'M15 8.5h.01'],
  meter: ['M3 12h4l3 7 4-14 3 7h4'],
  wrench: ['M14.7 6.3a4 4 0 0 0-5.4 5.4L3.6 17.4a1.4 1.4 0 0 0 0 2l1 1a1.4 1.4 0 0 0 2 0l5.7-5.7a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z'],
  alert: ['M12 3.5l9 15.5H3z', 'M12 10v4', 'M12 16.8h.01'],
  note: ['M6 3h9l4 4v14H6z', 'M14 3v5h5', 'M9 13h7', 'M9 17h5'],
  edit: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  share: ['M12 3v12', 'M7.5 7.5L12 3l4.5 4.5', 'M5 13v7h14v-7'],
  database: ['M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z', 'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'],
  phone: ['M5 4h3.5l2 5-2.3 1.4a11 11 0 0 0 5.4 5.4L15 13.5l5 2V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'],
  device: ['M7.5 2.5h9a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z', 'M10.5 18.5h3'],
  chip: ['M7 7h10v10H7z', 'M10 10h4v4h-4z', 'M9.5 3v4', 'M14.5 3v4', 'M9.5 17v4', 'M14.5 17v4', 'M3 9.5h4', 'M3 14.5h4', 'M17 9.5h4', 'M17 14.5h4'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
  history: ['M3.5 12a8.5 8.5 0 1 0 2.6-6.1', 'M3.5 4v4h4', 'M12 8v4.5l3 2'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19h14'],
  upload: ['M12 15V4', 'M7.5 8.5L12 4l4.5 4.5', 'M5 19h14'],
  shield: ['M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z', 'M9 12l2 2 4-4'],
  ban: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', 'M5.7 5.7l12.6 12.6'],
  google: ['M20.5 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.8a4.2 4.2 0 0 1-1.8 2.7', 'M15 16.5A6 6 0 1 1 16.1 7.8'],
  logout: ['M15 4h4v16h-4', 'M10 8l-4 4 4 4', 'M6 12h10'],
  cloud: ['M7 18h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.3 11 3.5 3.5 0 0 0 7 18z'],
  table: ['M4 4h16v16H4z', 'M4 9.5h16', 'M4 15h16', 'M9.5 4v16'],
  cards: ['M4 4.5h16v6.5H4z', 'M4 14h16v5.5H4z'],
  open: ['M14 4h6v6', 'M20 4l-8.5 8.5', 'M18 14v6H4V6h6'],
  spark: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M6 6l2.5 2.5', 'M15.5 15.5L18 18', 'M18 6l-2.5 2.5', 'M8.5 15.5L6 18'],
};

export function icon(name, cls = 'icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function setProp(el, key, val) {
  if (val == null || val === false) return;
  if (key === 'class') el.className = val;
  else if (key === 'text') el.textContent = val;
  else if (key === 'value') el.value = val;
  else if (key === 'dataset') Object.assign(el.dataset, val);
  else if (key.startsWith('on')) {
    if (typeof val === 'function') el.addEventListener(key.slice(2).toLowerCase(), val);
  } else el.setAttribute(key, val === true ? '' : String(val));
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === '') continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) for (const [key, val] of Object.entries(props)) setProp(el, key, val);
  appendChildren(el, children);
  return el;
}

export function btn(label, { icon: iconName, variant = 'secondary', onClick, type = 'button' } = {}) {
  return h('button', { type, class: `btn ${variant}`, onclick: onClick },
    iconName ? icon(iconName) : null,
    h('span', { text: label }));
}

export function iconBtn(name, label, onClick, extraClass = '') {
  return h('button', {
    type: 'button',
    class: `icon-btn ${extraClass}`.trim(),
    'aria-label': label,
    title: label,
    onclick: onClick,
  }, icon(name));
}

export function linkIconBtn(name, label, href) {
  return h('a', { class: 'icon-btn', href, 'aria-label': label, title: label }, icon(name));
}

/** A form control with a visible label (for inputs, selects, textareas). */
export function field(label, control, hint) {
  return h('label', { class: 'field' },
    h('span', { class: 'field-label', text: label }),
    control,
    hint ? h('span', { class: 'field-hint', text: hint }) : null);
}

/** A labelled group for button-based controls (no <label> activation quirks). */
export function group(label, content, hint) {
  return h('div', { class: 'field', role: 'group', 'aria-label': label },
    h('span', { class: 'field-label', text: label }),
    content,
    hint ? h('span', { class: 'field-hint', text: hint }) : null);
}

export function segmented({ options, value, onChange, label }) {
  const wrap = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  const select = (v) => {
    for (const b of wrap.children) b.setAttribute('aria-pressed', String(b.dataset.value === v));
  };
  for (const [val, text] of options) {
    wrap.append(h('button', {
      type: 'button',
      dataset: { value: val },
      onclick: () => { select(val); onChange(val); },
    }, text));
  }
  select(value);
  return wrap;
}

export function chipRow(items, onPick) {
  return h('div', { class: 'chips' }, items.map((item) => h('button', {
    type: 'button',
    class: 'chip',
    onclick: () => onPick(item),
  }, item.title ?? item)));
}

let toastTimer = 0;
export function toast(message, kind = 'info') {
  let el = document.getElementById('toast');
  if (!el) el = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
  // Modal dialogs sit in the top layer; mount inside the topmost one so the toast stays visible.
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (el.parentNode !== host) host.append(el);
  el.textContent = message;
  el.dataset.kind = kind;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

/** Bottom sheet built on <dialog>: focus trap, Esc to close, backdrop tap. */
export function sheet({ title, body, footer, onClose, className = '' }) {
  const dlg = h('dialog', { class: `sheet ${className}`.trim(), 'aria-label': title },
    h('div', { class: 'sheet-inner' },
      h('header', { class: 'sheet-head' },
        h('h2', { text: title }),
        iconBtn('x', 'Close', () => dlg.close())),
      h('div', { class: 'sheet-body' }, body),
      footer ? h('footer', { class: 'sheet-foot' }, footer) : null));

  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { onClose?.(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function confirmDialog({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const dlg = sheet({
      title,
      className: 'sheet-compact',
      body: h('p', { class: 'sheet-text', text: message }),
      footer: [
        btn('Cancel', { variant: 'ghost', onClick: () => dlg.close() }),
        btn(confirmText, {
          variant: danger ? 'danger' : 'primary',
          onClick: () => { confirmed = true; dlg.close(); },
        }),
      ],
      onClose: () => resolve(confirmed),
    });
  });
}

/** Disables a button while an async action runs; prevents double submits. */
export async function withBusy(button, task) {
  if (button.disabled) return undefined;
  button.disabled = true;
  try {
    return await task();
  } finally {
    button.disabled = false;
  }
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export const formatDate = (t) => dateFmt.format(t);

export function formatStamp(t) {
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? timeFmt.format(d) : `${shortFmt.format(d)}, ${timeFmt.format(d)}`;
}

export function timeAgo(t) {
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 60) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  return shortFmt.format(t);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}
