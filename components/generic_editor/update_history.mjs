// UpdateHistory: the common save-time history for Forger documents.
//
// A document asks for history itself, in its document properties
// (front matter):  update_history: true
// Only then does the save host append history rows, in this one common
// form, to the end of the body as a Markdown table:
//
//   <!-- frb:update-history -->
//   ## 更新履歴
//
//   | Date | User | Field | Before | After | Note |
//   | --- | --- | --- | --- | --- | --- |
//   | ... |
//
// No declaration, no history: the save is exactly as before. Automation
// stops at the record (Date/User/Field/Before/After); Note is an optional
// remark from the update_note property, never a required reason, and
// what the change means is for the human to judge. The entry shape and
// summaries mirror FRB_Launch/src/assets/json_update.py, the Python
// common routine for asset JSON updates, so both sides record the same
// history in the same words.
import { isDeepStrictEqual } from 'node:util';

export const HISTORY_MARKER = '<!-- frb:update-history -->';
export const HISTORY_HEADING = '## 更新履歴';
export const HISTORY_COLUMNS = ['Date', 'User', 'Field', 'Before', 'After', 'Note'];
const TABLE_HEADER = '| ' + HISTORY_COLUMNS.join(' | ') + ' |';
const TABLE_SEPARATOR = '| ' + HISTORY_COLUMNS.map(() => '---').join(' | ') + ' |';
// Presentation/definition channels are not document meaning changes.
const IGNORED_KEYS = new Set(['view_def', 'view_def_id', 'view_defs', 'document_layout']);

// properties: {key: value} from the document properties (front matter).
export function historyDeclared(properties) {
  return properties?.update_history === true;
}

// Short Before/After text, item granularity (json_update.summarize).
export function summarize(value) {
  if (value === null || value === undefined) return '';
  let text;
  if (Array.isArray(value)) text = value.length + '件';
  else if (typeof value === 'object') {
    text = 'status' in value ? String(value.status ?? '') : JSON.stringify(value);
  } else text = String(value);
  return text.length <= 80 ? text : text.slice(0, 77) + '...';
}

// Body summary: line count plus the first changed line, so a long
// Markdown body still records where it moved.
export function summarizeBody(before, after) {
  const side = (text, other) => {
    const lines = String(text ?? '').split('\n');
    const otherLines = String(other ?? '').split('\n');
    let first = '';
    for (let i = 0; i < Math.max(lines.length, otherLines.length); i++) {
      if (lines[i] !== otherLines[i]) { first = (lines[i] ?? '').trim(); break; }
    }
    const head = lines.length + '行';
    const shown = first.length <= 60 ? first : first.slice(0, 57) + '...';
    return shown ? head + ' / ' + shown : head;
  };
  return [side(before, after), side(after, before)];
}

// The marked history section at the end of the body, or null. Only the
// marked section is ours; a hand-written 更新履歴 heading is the
// document owner's and is never hijacked.
function historySection(body) {
  const text = String(body ?? '');
  const at = text.indexOf(HISTORY_MARKER);
  if (at < 0) return null;
  // The section runs from its marker to the end of the body. Anything a
  // person wrote after it is kept: appending inserts before it.
  const rest = text.slice(at);
  const lines = rest.split('\n');
  let end = lines.length;
  // Trailing non-table prose after the table stays outside the section.
  let lastTable = -1;
  lines.forEach((line, i) => { if (/^\s*\|.*\|\s*$/.test(line)) lastTable = i; });
  if (lastTable >= 0) {
    end = lastTable + 1;
    while (end < lines.length && lines[end].trim() === '') end++;
  }
  return { start: at, text: lines.slice(0, end).join('\n'), tail: lines.slice(end).join('\n') };
}

export function stripHistorySection(body) {
  const section = historySection(body);
  if (!section) return String(body ?? '');
  return (String(body).slice(0, section.start) + section.tail).replace(/\n{3,}/g, '\n\n').trimEnd();
}

const escapeCell = value => String(value ?? '')
  .replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function historyRow(entry) {
  return '| ' + [entry.date, entry.user, entry.field, entry.before, entry.after, entry.note]
    .map(escapeCell).join(' | ') + ' |';
}

export function appendHistoryRows(body, entries) {
  if (!entries.length) return String(body ?? '');
  const rows = entries.map(historyRow).join('\n');
  const section = historySection(body);
  if (!section) {
    const base = String(body ?? '').replace(/\s+$/, '');
    return (base ? base + '\n\n' : '')
      + HISTORY_MARKER + '\n' + HISTORY_HEADING + '\n\n'
      + TABLE_HEADER + '\n' + TABLE_SEPARATOR + '\n' + rows + '\n';
  }
  const head = String(body).slice(0, section.start);
  let sectionText = section.text.replace(/\s+$/, '');
  if (!sectionText.includes(TABLE_HEADER)) {
    sectionText += '\n\n' + TABLE_HEADER + '\n' + TABLE_SEPARATOR;
  }
  return head + sectionText + '\n' + rows + '\n'
    + (section.tail.trim() ? '\n' + section.tail.replace(/^\n+/, '') : '');
}

// Local ISO with offset, seconds precision (json_update.py's format).
export function historyDate(now = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  const offset = -now.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
    + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds())
    + sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
}

// One entry per changed top-level field. The history section itself is
// excluded from the body comparison, so recording history never records
// itself, and a no-change save stays a no-op.
export function diffEntries(before, after, { user = '', note = '', date = historyDate() } = {}) {
  const entries = [];
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  for (const field of keys) {
    if (IGNORED_KEYS.has(field)) continue;
    const oldValue = before?.[field];
    const newValue = after?.[field];
    if (field === 'body' && typeof oldValue === 'string' && typeof newValue === 'string') {
      const oldBody = stripHistorySection(oldValue);
      const newBody = stripHistorySection(newValue);
      if (oldBody === newBody) continue;
      const [beforeText, afterText] = summarizeBody(oldBody, newBody);
      entries.push({ date, user, field, before: beforeText, after: afterText, note });
      continue;
    }
    if (isDeepStrictEqual(oldValue, newValue)) continue;
    entries.push({
      date, user, field,
      before: summarize(oldValue), after: summarize(newValue), note,
    });
  }
  return entries;
}

// The save host's one call: given the stored document, the edited
// document and its properties, return the body to save. Without the
// declaration (or without a Markdown body) the body is untouched.
export function applyUpdateHistory({ before, after, properties, user = '', date } = {}) {
  const body = after?.body;
  if (typeof body !== 'string' || !historyDeclared(properties)) {
    return { body, entries: [] };
  }
  const note = typeof properties.update_note === 'string' ? properties.update_note : '';
  // User column: the author property (the name the document itself
  // declares, e.g. tamasub), falling back to the OS user name.
  const who = (typeof properties.author === 'string' && properties.author) || user || '';
  const entries = diffEntries(before, after, { user: who, note, date });
  return { body: appendHistoryRows(body, entries), entries };
}
