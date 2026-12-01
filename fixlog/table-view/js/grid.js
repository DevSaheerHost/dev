/**
 * Spreadsheet-style grid: column letters, row numbers, frozen headers,
 * a selected cell you move with the keyboard, and inline editing
 * (type to replace, Enter/F2/double-tap to edit, Esc to cancel).
 *
 * Column definition:
 *   { key, label, width, get(row), align?, cls?(row), render?(row), action?(row),
 *     sortValue?(row), merge?(row) → group key (consecutive equal keys merge into one cell),
 *     edit?: { type: 'text'|'select', value?(row), options?, max?, required?,
 *              enabled?(row), lockedHint? } }
 */
import { h, toast } from '../../js/ui.js';

export function colName(index) {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const text = (row, col) => {
  const v = col.get(row);
  return v == null ? '' : String(v);
};
const isEditable = (row, col) => Boolean(col.edit) && (col.edit.enabled ? col.edit.enabled(row) : true);
const optionsFor = (row, col) => (typeof col.edit.options === 'function' ? col.edit.options(row) : col.edit.options);
const editValue = (row, col) => String((col.edit.value ? col.edit.value(row) : col.get(row)) ?? '');

export function createGrid({ columns, getKey, onCommit, onSelect, emptyText = 'No rows', label }) {
  let rows = [];
  let view = [];
  let sort = { key: null, dir: 1 };
  let sel = { r: 0, c: 0 };
  let editing = null;
  let painted = [];
  let cells = []; // cells[r][c] → <td>; merged rows point at the group's first <td>
  let spans = []; // spans[r][c] → { start, len } for merge columns

  /* ---------- structure ---------- */

  const colgroup = h('colgroup', {}, h('col', { class: 'col-rownum' }));
  let totalWidth = 46;
  for (const col of columns) {
    const el = h('col');
    el.style.width = `${col.width}px`; // CSSOM, allowed under the strict CSP
    totalWidth += col.width;
    colgroup.append(el);
  }

  const letterRow = h('tr', { class: 'letters', 'aria-hidden': 'true' },
    h('th', { class: 'corner' }),
    columns.map((_, i) => h('th', { text: colName(i) })));

  const labelRow = h('tr', { class: 'labels' },
    h('th', { class: 'corner', scope: 'col' }, h('span', { class: 'sr-only', text: 'Row' })),
    columns.map((col) => h('th', { scope: 'col', 'aria-sort': 'none', dataset: { key: col.key } },
      h('button', { type: 'button', class: 'sort-btn', onclick: () => toggleSort(col.key) },
        h('span', { text: col.label }),
        h('span', { class: 'sort-ind', 'aria-hidden': 'true' })))));

  const tbody = h('tbody');
  const table = h('table', { class: 'grid', role: 'grid', 'aria-label': label },
    colgroup, h('thead', {}, letterRow, labelRow), tbody);
  table.style.width = `${totalWidth}px`;

  const wrap = h('div', { class: 'grid-wrap', tabindex: '0' }, table);

  /* ---------- rendering ---------- */

  const cellAt = (r, c) => cells[r]?.[c];
  const spanOf = (r, c) => spans[r]?.[c] || { start: r, len: 1 };

  function fillCell(td, row, col) {
    const value = text(row, col);
    if (col.render) td.replaceChildren(col.render(row) ?? '');
    else td.textContent = value;
    td.title = value;
  }

  function makeCell(row, col, r, c) {
    const classes = ['cell'];
    if (col.align === 'right') classes.push('num');
    if (!isEditable(row, col)) classes.push('ro');
    const extra = col.cls?.(row);
    if (extra) classes.push(extra);
    const td = h('td', { class: classes.join(' '), dataset: { r, c } });
    fillCell(td, row, col);
    return td;
  }

  function sorted(list) {
    if (!sort.key) return [...list];
    const col = columns.find((c) => c.key === sort.key);
    const value = col.sortValue || ((row) => text(row, col).toLowerCase());
    return [...list].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x === y) return 0;
      return (x > y ? 1 : -1) * sort.dir;
    });
  }

  /** Builds one <tr>; cells of a merge column that continue the group above are skipped. */
  function buildRow(row, r) {
    const tr = h('tr', {}, h('th', { class: 'rownum', scope: 'row', text: String(r + 1) }));
    columns.forEach((col, c) => {
      if (col.merge) {
        const above = spans[r - 1]?.[c];
        if (above && col.merge(view[r - 1]) === col.merge(row)) {
          above.len += 1;
          spans[r][c] = above;
          cells[r][c] = cells[above.start][c];
          return;
        }
        spans[r][c] = { start: r, len: 1 };
      }
      cells[r][c] = makeCell(row, col, r, c);
      tr.append(cells[r][c]);
    });
    return tr;
  }

  function render() {
    view = sorted(rows);
    painted = [];
    cells = view.map(() => []);
    spans = view.map(() => []);
    if (!view.length) {
      tbody.replaceChildren(h('tr', {}, h('td', {
        class: 'empty-row', colspan: String(columns.length + 1), text: emptyText,
      })));
    } else {
      const trs = view.map(buildRow);
      const groupCol = columns.findIndex((col) => col.merge);
      if (groupCol >= 0) {
        view.forEach((_, r) => {
          const span = spans[r][groupCol];
          if (span.start === r && span.len > 1) {
            cells[r][groupCol].rowSpan = span.len;
            cells[r][groupCol].classList.add('merged');
          }
          if (span.start + span.len - 1 === r) trs[r].classList.add('group-end');
        });
      }
      tbody.replaceChildren(...trs);
    }
    for (const th of labelRow.cells) {
      if (!th.dataset.key) continue;
      const active = th.dataset.key === sort.key;
      th.setAttribute('aria-sort', active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none');
    }
  }

  function toggleSort(key) {
    const keep = view[sel.r] ? getKey(view[sel.r]) : null;
    sort = sort.key === key
      ? (sort.dir === 1 ? { key, dir: -1 } : { key: null, dir: 1 })
      : { key, dir: 1 };
    render();
    const r = keep ? view.findIndex((x) => getKey(x) === keep) : 0;
    select(Math.max(r, 0), sel.c);
  }

  /* ---------- selection ---------- */

  function paint() {
    painted.forEach((el) => el.classList.remove('sel', 'hl'));
    painted = [];
    const td = cellAt(sel.r, sel.c);
    if (!td) return;
    td.classList.add('sel');
    td.setAttribute('aria-selected', 'true');
    const span = spanOf(sel.r, sel.c);
    const rowHeads = Array.from({ length: span.len }, (_, i) => tbody.rows[span.start + i].cells[0]);
    const marks = [letterRow.cells[sel.c + 1], labelRow.cells[sel.c + 1], ...rowHeads];
    marks.forEach((el) => el.classList.add('hl'));
    painted = [td, ...marks];
  }

  function emit() {
    const row = view[sel.r];
    const col = columns[sel.c];
    if (!row) {
      onSelect?.(null);
      return;
    }
    onSelect?.({
      address: `${colName(sel.c)}${sel.r + 1}`,
      row,
      col,
      text: text(row, col),
      value: col.edit ? editValue(row, col) : text(row, col),
      editable: isEditable(row, col),
    });
  }

  function select(r, c, scroll = true) {
    if (!view.length) { emit(); return; }
    const prev = cellAt(sel.r, sel.c);
    prev?.removeAttribute('aria-selected');
    const col = clamp(c, 0, columns.length - 1);
    sel = { r: spanOf(clamp(r, 0, view.length - 1), col).start, c: col }; // merged cell = its first row
    paint();
    if (scroll) cellAt(sel.r, sel.c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    emit();
  }

  /** Relative move; going down from a merged cell continues below the whole group. */
  function moveBy(dr, dc) {
    const span = spanOf(sel.r, sel.c);
    const from = dr > 0 ? span.start + span.len - 1 : sel.r;
    select(from + dr, sel.c + dc);
  }

  /* ---------- editing ---------- */

  async function commit(row, col, value) {
    if (col.edit.required && !value.trim()) {
      toast(`${col.label} can't be empty`, 'error');
      render();
      paint();
      return false;
    }
    try {
      await onCommit(row, col, value);
      return true;
    } catch (err) {
      toast(err?.message || 'Could not save', 'error');
      render();
      paint();
      return false;
    }
  }

  function startEdit(initial) {
    const row = view[sel.r];
    const col = columns[sel.c];
    if (!row || !col || editing) return;
    if (!isEditable(row, col)) {
      if (col.edit?.lockedHint) toast(col.edit.lockedHint);
      return;
    }
    const td = cellAt(sel.r, sel.c);
    const original = editValue(row, col);
    let input;
    if (col.edit.type === 'select') {
      input = h('select', { class: 'cell-editor', 'aria-label': col.label },
        optionsFor(row, col).map(([v, l]) => h('option', { value: v, text: l })));
      input.value = original;
    } else {
      input = h('input', {
        class: 'cell-editor', type: 'text', 'aria-label': col.label, autocomplete: 'off',
        maxlength: col.edit.max || 200, value: initial ?? original,
      });
    }
    td.classList.add('editing');
    td.replaceChildren(input);
    editing = { td, input, row, col, original };
    input.focus();
    if (input.setSelectionRange) input.setSelectionRange(input.value.length, input.value.length);

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
      else if (e.key === 'Enter') { e.preventDefault(); finishEdit([1, 0]); }
      else if (e.key === 'Tab') { e.preventDefault(); finishEdit([0, e.shiftKey ? -1 : 1]); }
    });
    if (col.edit.type === 'select') input.addEventListener('change', () => finishEdit(null));
    input.addEventListener('blur', () => { if (editing?.input === input) finishEdit(null, false); });
  }

  function cancelEdit() {
    const { td, row, col } = editing;
    editing = null;
    td.classList.remove('editing');
    fillCell(td, row, col);
    wrap.focus({ preventScroll: true });
  }

  async function finishEdit(step, refocus = true) {
    const { td, input, row, col, original } = editing;
    editing = null;
    const value = input.value;
    td.classList.remove('editing');
    if (value.trim() === original.trim()) fillCell(td, row, col);
    else {
      td.textContent = value;
      await commit(row, col, value);
    }
    if (step) moveBy(step[0], step[1]);
    if (refocus) wrap.focus({ preventScroll: true });
  }

  /* ---------- input ---------- */

  tbody.addEventListener('click', (e) => {
    const td = e.target.closest('td[data-c]');
    if (!td || td.classList.contains('editing')) return;
    const r = Number(td.dataset.r);
    const c = Number(td.dataset.c);
    const again = sel.r === r && sel.c === c;
    select(r, c, false);
    if (e.target.closest('[data-action]')) {
      columns[c].action?.(view[r]);
      return;
    }
    wrap.focus({ preventScroll: true });
    if (again) startEdit();
  });

  tbody.addEventListener('dblclick', (e) => {
    if (e.target.closest('td[data-c]') && !editing) startEdit();
  });

  wrap.addEventListener('keydown', (e) => {
    if (editing || !view.length || e.target !== wrap) return;
    const { key } = e;
    const mod = e.ctrlKey || e.metaKey;
    const row = view[sel.r];
    const col = columns[sel.c];
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

    if (moves[key]) {
      e.preventDefault();
      const [dr, dc] = moves[key];
      if (mod) {
        select(dr ? (dr < 0 ? 0 : view.length - 1) : sel.r, dc ? (dc < 0 ? 0 : columns.length - 1) : sel.c);
      } else moveBy(dr, dc);
    } else if (key === 'Tab') {
      const next = sel.c + (e.shiftKey ? -1 : 1);
      if (next >= 0 && next < columns.length) { e.preventDefault(); select(sel.r, next); }
    } else if (key === 'Home') {
      e.preventDefault(); select(mod ? 0 : sel.r, 0);
    } else if (key === 'End') {
      e.preventDefault(); select(mod ? view.length - 1 : sel.r, columns.length - 1);
    } else if (key === 'PageDown' || key === 'PageUp') {
      e.preventDefault(); moveBy(key === 'PageDown' ? 15 : -15, 0);
    } else if (key === 'Enter' || key === 'F2') {
      e.preventDefault();
      if (isEditable(row, col)) startEdit();
      else col.action?.(row);
    } else if ((key === 'Delete' || key === 'Backspace') && isEditable(row, col) && col.edit.type === 'text') {
      e.preventDefault();
      commit(row, col, '');
    } else if (mod && key.toLowerCase() === 'c') {
      e.preventDefault();
      navigator.clipboard?.writeText(text(row, col))
        .then(() => toast('Copied cell'), () => toast('Copy blocked by the browser', 'error'));
    } else if (key.length === 1 && !mod && !e.altKey && isEditable(row, col) && col.edit.type === 'text') {
      e.preventDefault();
      startEdit(key);
    }
  });

  /* ---------- public API ---------- */

  return {
    el: wrap,
    /** Replace rows; keeps the selected row (by key) unless told to select another. */
    setRows(next, { selectKey, selectCol } = {}) {
      const keep = selectKey ?? (view[sel.r] ? getKey(view[sel.r]) : null);
      rows = next;
      render();
      let r = keep ? view.findIndex((x) => getKey(x) === keep) : -1;
      if (r < 0) r = Math.min(sel.r, view.length - 1);
      const c = selectCol ? columns.findIndex((x) => x.key === selectCol) : sel.c;
      select(Math.max(r, 0), c, Boolean(selectKey));
    },
    focus: () => wrap.focus({ preventScroll: true }),
    isEditing: () => Boolean(editing),
    edit: () => startEdit(),
    selected: () => view[sel.r] || null,
    visibleRows: () => [...view],
    async commitSelected(value) {
      const row = view[sel.r];
      const col = columns[sel.c];
      if (!row || !isEditable(row, col)) return false;
      if (value.trim() === editValue(row, col).trim()) return true;
      return commit(row, col, value);
    },
  };
}
