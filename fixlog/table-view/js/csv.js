/**
 * CSV export that opens cleanly in Excel / Google Sheets.
 * Guards against CSV formula injection: a cell starting with = + - @ tab or
 * CR is prefixed with ' so the spreadsheet shows it as text instead of
 * running it. Plain numbers and phone numbers are left alone.
 */
const FORMULA_START = /^[=+\-@\t\r]/;
const SAFE_NUMBER = /^[+-]?\d[\d\s().,-]*$/;

function escapeCell(value) {
  let s = value == null ? '' : String(value);
  if (FORMULA_START.test(s) && !SAFE_NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(columns, rows) {
  const lines = [
    columns.map((c) => escapeCell(c.label)).join(','),
    ...rows.map((row) => columns.map((c) => escapeCell(c.get(row))).join(',')),
  ];
  return `﻿${lines.join('\r\n')}`; // BOM so Excel reads UTF-8 (Ω, °C)
}

export function downloadFile(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
