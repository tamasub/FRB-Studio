"""Output availability adapter: invoke the existing CV for every registered pair.
Only structural metadata crosses the local transport; never selected article bodies.
"""
import json
import sys
from pathlib import Path
from components.cv_runtime.runtime import CVRuntime

CATALOG = Path(__file__).with_name('output_catalog.json')

def available(items, definition):
    return [item for item in items
            if all(item.get(flag) is True for flag in definition.get('flags', []))
            and all(field in item['textFields'] for field in definition.get('text_fields', []))]

def offer(items, definition):
    return [definition['output'] for _ in items]

def resolve_outputs(context, catalog=None):
    if not isinstance(context, dict) or not isinstance(context.get('textFields'), list):
        raise ValueError('Output context が不正です')
    if len(context['textFields']) > 4096 or any(not isinstance(f, str) for f in context['textFields']):
        raise ValueError('Output 項目が不正です')
    catalog = catalog if catalog is not None else json.loads(CATALOG.read_text(encoding='utf-8'))
    runtime = CVRuntime(catalog, {'output.available': available, 'output.offer': offer})
    outputs = []
    for pair in catalog['pairs']:
        runtime.check_condition(pair['condition'], pair['value'])
        outputs.extend(runtime.CV([context], pair['condition'], pair['value']))
    if len({v['id'] for v in outputs}) != len(outputs):
        raise ValueError('Output ID が重複しています')
    return outputs

if __name__ == '__main__':
    print(json.dumps(resolve_outputs(json.load(sys.stdin)), ensure_ascii=False))
