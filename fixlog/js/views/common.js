import { h, icon, iconBtn } from '../ui.js';
import { STATUS } from '../store.js';

const STATUS_ICON = { open: 'spark', fixed: 'check', unfixable: 'ban' };

export function statusBadge(status) {
  return h('span', { class: `badge status-${status}` }, icon(STATUS_ICON[status]), STATUS[status]);
}

export function appBar({ title, subtitle, back, actions = [] }) {
  return h('header', { class: 'appbar' },
    back ? iconBtn('back', 'Back', back) : null,
    h('div', { class: 'appbar-title' },
      subtitle ? h('span', { class: 'eyebrow', text: subtitle }) : null,
      h('h1', { text: title })),
    h('div', { class: 'appbar-actions' }, actions));
}

export function emptyState({ iconName, title, text, action }) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-icon' }, icon(iconName)),
    h('h2', { text: title }),
    h('p', { text }),
    action || null);
}
