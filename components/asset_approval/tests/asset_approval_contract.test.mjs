import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Load value_formatter + a minimal field registry stub + asset_approval.
const sandbox = { console, TextEncoder, crypto: globalThis.crypto };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const load = p => vm.runInContext(readFileSync(new URL(p, import.meta.url), 'utf8'), sandbox);
load('../../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js');
load('../../value_formatter/value_formatter.js');
let registered = null;
sandbox.FRBFieldRegistry = { register: def => { registered = def; return def; } };
load('../asset_approval.js');

const asset = {
  schema_version: '1.1', asset_kind: 'format_definitions', namespace: 'studio.format',
  approval: { status: '未承認', approved_by: '', approved_at: '' },
  type_defaults: { integer: 'studio.format.integer' },
  formats: {
    'studio.format.integer': { id: 'studio.format.integer', legacy_id: 'integer',
      caption: '整数（カンマ）', kind: 'number', digits: 0, grouping: true,
      approval: { status: '未承認', approved_by: '', approved_at: '' } },
    'studio.format.percent': { id: 'studio.format.percent', legacy_id: 'percent',
      caption: '割合（%）', kind: 'number', digits: 2, scale: 100, suffix: '%', grouping: true,
      approval: { status: '未承認', approved_by: '', approved_at: '' } },
  },
};

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('registered as editor_contract strategy', () => {
  assert.equal(registered.type, 'asset-approval');
  assert.equal(registered.fence, 'asset-approval');
  assert.equal(registered.valueKind, 'boolean');
  assert.equal(registered.defaultField, 'approved');
  assert.equal(registered.emptyValue, false);
});

await check('table rows are generated from the asset with real previews', () => {
  const rows = sandbox.FRBAssetApproval.rows(asset);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, 'studio.format.integer');
  assert.equal(rows[0].caption, '整数（カンマ）');
  assert.match(rows[0].params, /grouping=true/);
  assert.equal(rows[0].preview, '130,000,000');
  assert.equal(rows[1].preview, '12.34%');
});

await check('canonical form excludes approval records and normalises key order', () => {
  const a = sandbox.FRBAssetApproval.canonicalJson(asset);
  const changed = structuredClone(asset);
  changed.approval = { status: '承認済み', approved_by: 'tamasub', approved_at: 'x' };
  changed.formats['studio.format.integer'].approval.status = '承認済み';
  assert.equal(sandbox.FRBAssetApproval.canonicalJson(changed), a);
  const edited = structuredClone(asset);
  edited.formats['studio.format.integer'].digits = 2;
  assert.notEqual(sandbox.FRBAssetApproval.canonicalJson(edited), a);
});

await check('approval state: unapproved / approved / changed after approval', async () => {
  const A = sandbox.FRBAssetApproval;
  assert.equal(A.approvalState(asset, null).approved, false);
  const hash = await A.contentHash(asset);
  const approved = structuredClone(asset);
  approved.approval = { status: '承認済み', approved_by: 'tamasub',
    approved_at: '2026-12-20T14:54:00+09:00', content_hash: hash };
  const s = A.approvalState(approved, hash);
  assert.equal(s.approved, true);
  assert.match(s.label, /tamasub/);
  const edited = structuredClone(approved);
  edited.formats['studio.format.integer'].digits = 2;
  const editedHash = await A.contentHash(edited);
  const s2 = A.approvalState(edited, editedHash);
  assert.equal(s2.approved, false);
  assert.equal(s2.changed, true);
});

await check('css font matches string_field', () => {
  const css = readFileSync(new URL('../asset_approval.css', import.meta.url), 'utf8');
  assert.match(css, /font:12px\/1\.35 'Yu Gothic UI'/);
});


// Regression 2026-12-20: the approval document failed to open with
// 「未対応のField Type: approval_status/asset-approval」 because
// options_core only allowed built-in type names. Registered strategy
// types must pass viewDefFields/checkValue; unregistered must still fail.
await check('options_core accepts registered strategy types only', async () => {
  globalThis.FRBFieldRegistry = { get: t => t === 'asset-approval' ? { type: t, valueKind: 'boolean' } : undefined };
  try {
    const core = await import('../../../tools/option_settings/options_core.mjs');
    const viewDef = { editor: 'generic_editor', views: [{ id: 'document', sections: [{ type: 'form', dataPath: '$', fields: [
      { field: 'approved', caption: '表示形式定義資産', type: 'asset-approval' },
      { field: 'body', type: 'markdown-editor' } ] }] }] };
    const fields = core.viewDefFields(viewDef, 0, undefined);
    assert.deepEqual(fields.map(f => f.field), ['approved', 'body']);
    core.checkValue(fields[0], true, false);
    assert.throws(() => core.checkValue(fields[0], '未承認', false), /真偽値|型が一致しません/);
    const bad = structuredClone(viewDef);
    bad.views[0].sections[0].fields[0].type = 'no-such-type';
    assert.throws(() => core.viewDefFields(bad, 0, undefined), /未対応のField Type/);
  } finally { delete globalThis.FRBFieldRegistry; }
});


// Regression 2026-12-20: approval is a Boolean toggle. The document
// records only true/false, the table appears once (no Markdown fence in
// the approval document), and the footer button is gone (button:false).
await check('approval document: boolean toggle, single table, no fence', () => {
  const doc = JSON.parse(readFileSync(new URL('../../../../FRB_Launch/FRB_Assets/format_definitions_approval.json', import.meta.url), 'utf8'));
  const fields = doc.view_def.views[0].sections[0].fields;
  assert.equal(fields.find(f => f.type === 'asset-approval').field, 'approved');
  assert.equal(doc.approved, false);
  assert.ok(!('approval_status' in doc));
  assert.ok(!doc.body.includes('```asset-approval'));
  assert.match(doc.body, /approved: false/);
  const actions = JSON.parse(readFileSync(new URL('../../../../FRB_Launch/defaults/forger_actions.json', import.meta.url), 'utf8'));
  assert.equal(actions.actions['asset.approve'].button, false);
  const src = readFileSync(new URL('../asset_approval.js', import.meta.url), 'utf8');
  assert.match(src, /FRBBooleanBox\.mount/);
  assert.match(src, /control:'toggle'/);
  assert.match(src, /runAction\('asset\.approve',result=>/);
});

console.log(passed + ' tests passed');

// Regression 2026-12-20: approve.py returned property_updates with a
// boolean `approved`, violating the Result JSON contract (string
// properties only, same as qiita.publish). Also the toggle flip must
// update the state label and revert on action failure, and the
// registered action runs without a confirmation dialog.
await check('approve result contract, toggle state sync, no confirmation', () => {
  const py = readFileSync(new URL('../../../../FRB_Launch/src/assets/approve.py', import.meta.url), 'utf8');
  assert.ok(!py.includes("'approved': True") && !py.includes("'approved': False"));
  assert.match(py, /property_updates は文字列プロパティの辞書です/);
  const src = readFileSync(new URL('../asset_approval.js', import.meta.url), 'utf8');
  assert.match(src, /paintState\(approved\)/);
  assert.match(src, /result\?\.success/);
  assert.match(src, /toggle\?\.setValue\?\.\(prev\)/);
  const actions = JSON.parse(readFileSync(new URL('../../../../FRB_Launch/defaults/forger_actions.json', import.meta.url), 'utf8'));
  assert.equal(actions.actions['asset.approve'].confirm, false);
  assert.equal(actions.actions['asset.approve'].show_completion, false);
  const host = readFileSync(new URL('../../../../FRB_Launch/src/forge_action_host.py', import.meta.url), 'utf8');
  assert.match(host, /confirm_required = entry\.get\('confirm'\) is not False/);
  assert.match(host, /host\.confirm\.skipped/);
});
console.log(passed + ' tests passed (with regression)');

// 2026-12-20 Forger憲法: rule assets render an article table, history
// renders Date/User/Field/Before/After/Note, and meta records
// (approval/update_policy/update_history) stay outside the content hash
// so recording history never invalidates an approval.
await check('constitution rows, history rows, meta outside hash', async () => {
  const A = sandbox.FRBAssetApproval;
  const constitution = {
    asset_kind: 'rules', update_policy: ['approval'],
    approval: { status: '未承認', approved_by: '', approved_at: '' },
    update_history: [{ date: '2026-12-20T15:11:40+09:00', user: 'tamasub',
      field: 'approval', before: '未承認', after: '承認済み', note: '承認' }],
    rules: [{ no: 19, title: '名前呼び出しの再現優先原則', category: '判断軸',
      summary: '名前で呼び出された資産は保存された姿で再現される。' }],
  };
  const rows = A.rows(constitution);
  assert.equal(rows[0].id, '第19条');
  assert.equal(rows[0].caption, '名前呼び出しの再現優先原則');
  assert.equal(A.tableHeaders(constitution).join('/'), '条文/名前/カテゴリ/要約');
  assert.equal(A.historyRows(constitution)[0].join('/'),
    '2026-12-20T15:11:40+09:00/tamasub/approval/未承認/承認済み/承認');
  const before = await A.contentHash(constitution);
  const recorded = structuredClone(constitution);
  recorded.update_history.push({ date: 'x', user: 'tamasub', field: 'approval',
    before: '承認済み', after: '未承認', note: '' });
  recorded.update_policy = ['approval', 'title'];
  assert.equal(await A.contentHash(recorded), before);
});
console.log(passed + ' tests passed (with constitution)');

// 2026-12-20 format approval history: the approval document declares
// update_history:true, toggle flips record asset-side history rows
// (json_update.py), and the document shows them immediately.
await check('format approval document declares and shows history', () => {
  const doc = JSON.parse(readFileSync(new URL('../../../../FRB_Launch/FRB_Assets/format_definitions_approval.json', import.meta.url), 'utf8'));
  assert.match(doc.body, /^update_history: true$/m);
  const field = doc.view_def.views[0].sections[0].fields.find(f => f.type === 'asset-approval');
  assert.equal(field.approver, 'tamasub');
  const A = sandbox.FRBAssetApproval;
  const on = A.historyEntryFor(true, false, 'tamasub', '2026-12-20T16:05:40+09:00');
  assert.deepEqual(Object.values(on),
    ['2026-12-20T16:05:40+09:00', 'tamasub', 'approval', '未承認', '承認済み', '承認']);
  const off = A.historyEntryFor(false, true, 'tamasub', '2026-12-20T16:06:40+09:00');
  assert.equal(off.before + '->' + off.after, '承認済み->未承認');
  assert.equal(A.historyRows({ update_history: [] }, [on]).length, 1);
  const src = readFileSync(new URL('../asset_approval.js', import.meta.url), 'utf8');
  assert.match(src, /localHistory\.push\(historyEntryFor/);
  assert.match(src, /更新履歴/);
  const py = readFileSync(new URL('../../../../FRB_Launch/src/assets/json_update.py', import.meta.url), 'utf8');
  assert.match(py, /HISTORY_COLUMNS = \('Date', 'User', 'Field', 'Before', 'After', 'Note'\)/);
});
console.log(passed + ' tests passed (with format approval history)');
