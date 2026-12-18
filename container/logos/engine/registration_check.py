"""Draft registration trial: named Condition + Value via the shared CVRuntime.
No data persistence, no independent field comparison, no production approval.
"""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

from .cv import CVRuntime, ref
from .work_expression import normalize, split

ROOT = Path(__file__).resolve().parents[3]
DEFINITIONS = ROOT / 'container/logos/definitions'
MAX_INPUT = 16 * 1024 * 1024


def read_asset(folder, relative):
    if not isinstance(relative, str) or not relative.endswith('.json') or '\\' in relative:
        raise ValueError('JSON資産参照不正')
    parts = relative.split('/')
    if any(not part or part in ('.', '..') or ':' in part for part in parts):
        raise ValueError('JSON資産参照不正: '+relative)
    base = (ROOT / folder).resolve()
    candidate = (base / relative).resolve()
    try:
        candidate.relative_to(base)
    except ValueError:
        raise ValueError('JSON資産の範囲外: '+relative)
    return json.loads(candidate.read_text(encoding='utf-8'))


def compile_condition(row, catalog, fielddefs):
    """Resolve the authored relation against named catalog members and field definitions."""
    identity = row.get('id')
    if not isinstance(identity, str) or not identity.strip():
        raise ValueError('関連項目チェックID未設定')
    text = row.get('logos')
    if not isinstance(text, str) or len(text) > 2000:
        raise ValueError('Logos記述不正: '+identity)
    parts = split(normalize(text.strip()), '.')
    if len(parts) != 3 or parts[0] != '全画面項目':
        raise ValueError('登録Context構文不正: '+identity)
    work = catalog['work']
    kind = work['roots'].get(parts[0])
    namespace = work['members'].get(kind, {}).get(parts[1])
    if not namespace or namespace.get('args') != 'none':
        raise ValueError('登録チェック語彙未登録: '+identity)
    command = re.fullmatch(r'([^()]+)\((.*)\)', parts[2])
    if not command:
        raise ValueError('比較記述不正: '+identity)
    member = work['members'].get(namespace['result'], {}).get(command[1].strip())
    if not member or member.get('args') != 'positional_choices' or member.get('constraint_type') != 'studio.cross_field.compare':
        raise ValueError('未登録の比較語彙: '+identity)
    names = split(command[2], ',')
    if len(names) != 2 or len(member.get('parameters', [])) != 2:
        raise ValueError('比較項目数不正: '+identity)
    field_paths = {}
    for definition in fielddefs['field_definitions']:
        field_path = definition.get('field_path')
        if not isinstance(field_path, str) or not field_path.startswith('$.'):
            raise ValueError('項目定義パス不正')
        name = field_path[2:]
        if name in field_paths:
            raise ValueError('項目定義名重複: '+name)
        field_paths[name] = field_path
    for name in names:
        if name not in field_paths:
            raise ValueError('登録チェック項目未定義: '+name)
        if '[]' in name:
            raise ValueError('配列の比較スコープは未定義です: '+name)
    policy = row.get('unset_policy')
    if policy not in ('ACCEPT_IF_EITHER_UNSET', 'REJECT_IF_EITHER_UNSET'):
        raise ValueError('未設定時評価契約不正: '+identity)
    return {
        'id': identity, 'def_type': 'WhereDef', 'executor': 'registered_compare',
        'result': 'registration_violations',
        'logos': text, 'constraint': {
            'id': identity, 'constraint_type': member['constraint_type'],
            'operator': member['operator'], 'left_field_path': field_paths[names[0]],
            'right_field_path': field_paths[names[1]], 'unset_policy': policy,
        }
    }


def compare_service(document, constraint, fielddefs):
    node = shutil.which('node') or shutil.which('node.exe')
    if not node:
        raise RuntimeError('Studio共通検証用のNode.jsがありません')
    request = {'operation': 'resolve_compare_registration', 'document': document,
               'constraint': constraint, 'field_definition_document': fielddefs}
    result = subprocess.run([node, str(ROOT/'container/logos/engine/studio_services.mjs')],
                            input=json.dumps(request, ensure_ascii=False).encode('utf-8'),
                            capture_output=True, timeout=15,
                            **({'creationflags': subprocess.CREATE_NO_WINDOW} if sys.platform == 'win32' else {}))
    if result.returncode:
        raise RuntimeError('共通Constraint Resolution/評価に失敗しました: '+result.stderr.decode('utf-8',errors='replace')[-700:])
    return json.loads(result.stdout)


def run_registration(request, service=compare_service):
    if not isinstance(request, dict) or set(request) != {'target_view_def', 'document'}:
        raise ValueError('登録チェックInput契約不正')
    target_ref = request['target_view_def']
    target = read_asset('defs', target_ref)
    document = request['document']
    if not isinstance(document, dict) or document.get('view_def') != target_ref:
        raise ValueError('登録対象のViewDef不一致')
    application = target.get('cross_field_registration')
    # This is deliberately an explicit, unapproved sample trial, never a production path.
    if not application or application.get('mode') != 'draft_test':
        raise ValueError('登録チェック試験設定がありません')
    checks_document = read_asset('fielddefs', application['definition_ref'])
    if checks_document.get('status') != 'draft' or checks_document.get('document_type') != 'cross_field_logos_definition':
        raise ValueError('Draft関連項目定義が必要です')
    if (checks_document.get('target_view_def') != target_ref or
        checks_document.get('target_document_type') != document.get('document_type') or
        checks_document.get('target_schema_version') != document.get('schema_version') or
        checks_document.get('field_definition_ref') != target.get('item_definition_ref')):
        raise ValueError('関連項目定義の登録対象が不一致')
    fielddefs = read_asset('fielddefs', checks_document['field_definition_ref'])
    if (fielddefs.get('document_type') != 'field_definition' or
        fielddefs.get('target_document_type') != document.get('document_type') or
        fielddefs.get('target_schema_version') != document.get('schema_version')):
        raise ValueError('単項目定義の登録対象が不一致')
    catalog = read_asset('fielddefs', checks_document['logos_catalog_ref'])
    if catalog.get('status') != 'draft':
        raise ValueError('Draft語彙が必要です')
    rows = checks_document.get('cross_field_constraints')
    if not isinstance(rows, list) or not rows:
        raise ValueError('関連項目定義が空です')
    conditions = [compile_condition(row, catalog, fielddefs) for row in rows]
    # Reuse the registered default identity and the separately named Value asset.
    work = json.loads((DEFINITIONS/'work.json').read_text(encoding='utf-8'))
    default = work['cv_default_condition']
    default_definition = next(x for x in work['defs'] if ref(x) == default)
    values = json.loads((DEFINITIONS/'registration.json').read_text(encoding='utf-8'))
    if values.get('status') != 'draft':
        raise ValueError('Draft Value資産が必要です')
    value = ref(next(x for x in values['defs'] if x['id'] == 'エラー情報生成'))
    trace = []
    def registered_compare(input_document, definition):
        result = service(input_document, definition['constraint'], fielddefs)
        # Preserve evidence but keep the selected output strictly as violations.
        trace.append({'cv': {'input': '全画面項目', 'condition': ref(definition), 'value': value},
                      'logos': definition['logos'], **result})
        if result['resolution']['status'] not in ('READY','PARTIAL') or result['actual']['outcome'] not in ('ACCEPT','REJECT'):
            raise ValueError('関連項目チェック解決不能: '+definition['id'])
        if result['actual']['outcome'] == 'ACCEPT':
            return []
        return [{'condition_id':definition['id'], 'logos':definition['logos'],
                 'reason_code':result['actual']['reason_code'], 'operands':result['operands']}]

    def error_information(selected, definition):
        return [{**item, 'message': '登録チェック条件を満たしていません'} for item in selected]

    cv = CVRuntime({'cv_default_condition':default,
                    'defs':[default_definition, *conditions, *values['defs']]},
                   {'identity':lambda data, definition:data, 'registered_compare':registered_compare, 'error_information':error_information})
    errors = []
    for condition in conditions:
        reference = ref(condition)
        cv.check_condition(reference, value)
        errors.extend(cv.CV(document, reference, value))
    return {'status':'READY', 'accepted':not errors, 'mode':'draft_test', 'checks':trace, 'errors':errors}


def main():
    try:
        payload = sys.stdin.buffer.read(MAX_INPUT+1)
        if len(payload)>MAX_INPUT:
            raise ValueError('登録チェックInputが大きすぎます')
        result = run_registration(json.loads(payload.decode('utf-8')))
    except Exception as exc:
        # Distinguish a failed evaluation from the business check rejecting a value.
        result = {'status':'UNRESOLVED','accepted':False,'message':str(exc)}
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False, allow_nan=False).encode('utf-8'))


if __name__ == '__main__':
    main()
