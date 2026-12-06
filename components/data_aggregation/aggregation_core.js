(function (g) {
  'use strict';
  // 超わがまま集計 Core v0.1 — Data only; no DOM, ViewDef, adapter or storage.
  // Input rows are a read-only snapshot. Output rows and membership are separate.
  const own = (row, field) => Object.hasOwn(row, field) ? row[field] : undefined;
  const id = value => typeof value === 'string' && value.trim().length > 0;
  const fail = message => { throw new Error(message); };

  function aggregate({rows, fields, dimensions, metrics} = {}) {
    if (!Array.isArray(rows) || !Array.isArray(fields) || !Array.isArray(dimensions) ||
        !Array.isArray(metrics) || !metrics.length) fail('集計入力または集計条件が不正です');
    const schema = new Map();
    for (const f of fields) {
      if (!f || !id(f.field) || schema.has(f.field)) fail('項目定義が不正または重複しています');
      schema.set(f.field, f);
    }
    const outputIds = new Set();
    for (const field of dimensions) {
      if (!schema.has(field) || outputIds.has(field)) fail('集計軸が未定義または重複しています: ' + field);
      outputIds.add(field);
    }
    const definitions = metrics.map(m => {
      if (!m || !id(m.as) || outputIds.has(m.as)) fail('集計結果の項目IDが不正または重複しています');
      outputIds.add(m.as);
      if (m.operator === 'count') {
        if (m.field !== undefined) fail('count はレコード件数です。field は指定できません');
        return {operator: 'count', as: m.as};
      }
      if (m.operator !== 'sum') fail('未対応の集計方法: ' + m.operator);
      if (!schema.has(m.field) || schema.get(m.field).type !== 'number') fail('SUM には数値型の項目を指定してください: ' + m.field);
      return {operator: 'sum', field: m.field, as: m.as};
    });
    const sums = definitions.filter(m => m.operator === 'sum');
    const aggregator = g.GridAggregator;
    if (sums.length && typeof aggregator?.build !== 'function') fail('GridAggregator が未接続です');
    // Use the existing SUM responsibility via its public contract, not a second SUM loop.
    const sumFields = sums.map(m => ({field: m.field, type: 'number', grid: {aggregate: {operator: 'sum', scope: 'all'}}}));
    const axes = dimensions.slice();
    const snapshot = rows.slice();
    const buckets = new Map();
    // Zero dimensions = grand total, even for an empty snapshot.
    if (!axes.length) buckets.set('[]', {keys: [], indexes: []});
    for (let i = 0; i < snapshot.length; i++) {
      const row = snapshot[i];
      if (!row || typeof row !== 'object' || Array.isArray(row)) fail(`${i + 1}行目: レコードが不正です`);
      const keys = axes.map(field => {
        const v = own(row, field);
        if (v == null) return null; // missing and null share one bucket; empty string is distinct.
        if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v)) return v;
        fail(`${i + 1}行目: 集計軸 ${field} はスカラー値にしてください`);
      });
      for (const m of sums) {
        const v = own(row, m.field);
        // Missing/null are not zero. Reject invalid values rather than silently dropping them.
        if (v != null && (typeof v !== 'number' || !Number.isFinite(v))) fail(`${i + 1}行目: ${m.field} は有限の数値ではありません`);
      }
      const key = JSON.stringify(keys); // typed tuple, not a delimiter-joined string.
      if (!buckets.has(key)) buckets.set(key, {keys, indexes: []});
      buckets.get(key).indexes.push(i);
    }
    const sourceIndexes = [];
    const resultRows = [];
    for (const {keys, indexes} of buckets.values()) {
      const entries = axes.map((field, i) => [field, keys[i]]);
      // Wrap explicitly: GridAggregator also supports Studio's {row: ...} envelopes.
      const wrapped = sums.length ? indexes.map(i => ({row: snapshot[i]})) : [];
      const computed = sums.length ? aggregator.build({fields: sumFields, currentRows: wrapped, getValue: own}).items : [];
      let sumIndex = 0;
      for (const m of definitions) {
        if (m.operator === 'count') entries.push([m.as, indexes.length]);
        else {
          const item = computed[sumIndex++];
          if (!item || !Number.isFinite(item.value)) fail('SUM の結果が有限の数値ではありません: ' + m.field);
          entries.push([m.as, item.valid_count ? item.value : null]);
        }
      }
      resultRows.push(Object.freeze(Object.fromEntries(entries)));
      sourceIndexes.push(Object.freeze(indexes));
    }
    Object.freeze(sourceIndexes);
    // Indexes refer to the original result order, not the rendered/sorted page.
    // Multiple selections form a union, with no double counting, in input order.
    function drill(resultIndexes) {
      if (!Array.isArray(resultIndexes)) fail('集計行の選択が不正です');
      const chosen = new Set();
      for (const index of resultIndexes) {
        if (!Number.isInteger(index) || index < 0 || index >= sourceIndexes.length) fail('集計行の選択が範囲外です');
        for (const i of sourceIndexes[index]) chosen.add(i);
      }
      return [...chosen].sort((a, b) => a - b).map(i => snapshot[i]);
    }
    return Object.freeze({rows: Object.freeze(resultRows), sourceIndexes, drill});
  }
  g.FRBDataAggregation = Object.freeze({aggregate});
})(globalThis);
