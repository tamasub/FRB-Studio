import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

// Saved aggregate definitions from before the format asset namespacing carry
// legacy format ids (integer, decimal, duration_hours). Applying one must
// resolve them through the shared value formatter, not fail as a mismatch.
globalThis.window = globalThis;
globalThis.document = {createElement: () => ({})};
for (const rel of [
  '../../../wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js',
  '../../value_formatter/value_formatter.js',
  '../aggregation_view.js',
  '../aggregation_explorer.js',
]) {
  eval(await readFile(new URL(rel, import.meta.url), 'utf8'));
}

const formats = {
  namespace: 'studio.format',
  formats: {
    'studio.format.integer': {id: 'studio.format.integer', legacy_id: 'integer', kind: 'number', digits: 0, grouping: true},
    'studio.format.decimal': {id: 'studio.format.decimal', legacy_id: 'decimal', kind: 'number', digits: 2, grouping: true},
    'studio.format.duration_hours': {id: 'studio.format.duration_hours', legacy_id: 'duration_hours', kind: 'number', divisor: 3600, digits: 2, fixed: true, suffix: ' h', grouping: true},
  },
};
const fields = [
  {field: 'snapshot_id', caption: 'snapshot_id', type: 'number'},
  {field: 'screenPageViews', caption: 'screenPageViews', type: 'number'},
  {field: 'userEngagementDuration', caption: 'userEngagementDuration', type: 'number'},
];

function explorer() {
  const instance = Object.create(globalThis.FRBAggregationExplorer.prototype);
  instance.session = {
    fields, candidates: fields, numeric: fields,
    axes: [], metricKeys: [null], presentation: null,
    name: '', showTotal: false, expanded: true,
  };
  instance.grid = {
    profile: {formats},
    input: {value: ''}, lastQuery: '', valid: true,
    search: () => true, graphPanel: null,
  };
  instance.paint = () => {};
  return instance;
}

const definition = {
  name: 'スナップショット別',
  dimensions: ['snapshot_id'],
  metrics: [
    {operator: 'count', as: '__frb_count'},
    {operator: 'sum', field: 'screenPageViews', as: 'screenPageViews'},
    {operator: 'sum', field: 'userEngagementDuration', as: 'userEngagementDuration'},
  ],
  formats: {
    snapshot_id: 'integer',
    __frb_count: 'decimal',
    screenPageViews: 'integer',
    userEngagementDuration: 'duration_hours',
  },
};

test('legacy format ids in a saved aggregate definition resolve to namespaced ids', () => {
  const instance = explorer();
  instance.applyDefinition(definition);
  assert.equal(instance.session.presentation.get('snapshot_id').format_ref, 'studio.format.integer');
  assert.equal(instance.session.presentation.get('__frb_count').format_ref, 'studio.format.decimal');
  assert.equal(instance.session.presentation.get('userEngagementDuration').format_ref, 'studio.format.duration_hours');
});

test('namespaced format ids still apply unchanged', () => {
  const instance = explorer();
  const item = structuredClone(definition);
  item.formats.snapshot_id = 'studio.format.integer';
  instance.applyDefinition(item);
  assert.equal(instance.session.presentation.get('snapshot_id').format_ref, 'studio.format.integer');
});

test('unknown format id is still a mismatch', () => {
  const instance = explorer();
  const item = structuredClone(definition);
  item.formats.snapshot_id = 'no_such_format';
  assert.throws(() => instance.applyDefinition(item), /snapshot_id/);
});
