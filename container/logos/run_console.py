"""Local, read-only Logos Console prototype (Python standard library)."""
from copy import deepcopy
import json
from pathlib import Path
import re
from .runtime import execute, resolve
from .operations import get_articles
from .console_operations import display_row
from .qiita_operations import QiitaAPI

ROOT = Path(__file__).resolve().parent
EXAMPLE = json.loads((ROOT / 'fixtures/qiita_console.json').read_text(encoding='utf-8'))['draft']
SAFE_EXECUTORS = {'get_articles', 'display_row'}


def definitions():
    base = json.loads((ROOT / 'definitions/qiita.json').read_text(encoding='utf-8'))
    extension = json.loads((ROOT / 'definitions/console.json').read_text(encoding='utf-8'))
    for d in base['definitions']:
        d['next'] += extension['connections'].get(d['id'], [])
    base['definitions'] += extension['definitions']
    return base


def parse(command, defs):
    # Small grammar only: dot-separated names, final column-list arguments.
    command = command.strip().translate(str.maketrans('（）．，、', '().,,'))
    if len(command) > 2000:
        raise ValueError('コマンドが長すぎます')
    match = re.fullmatch(r'([^()]+)\(([^()]*)\)', command)
    if not match:
        raise ValueError('末尾に 一覧表示(タイトル,タグ) のように列を指定してください')
    names = [s.strip() for s in match[1].split('.')]
    by_id = {d['id']: d for d in defs['definitions']}
    allowed = defs['roots']
    steps = []
    for name in names:
        candidates = [by_id[i] for i in allowed if by_id[i]['name'] == name]
        if len(candidates) != 1:
            raise ValueError(f'接続できない命令: {name}')
        d = candidates[0]
        if d['kind'] == 'operation' and d['executor'] not in SAFE_EXECUTORS:
            raise ValueError('Console v0.1 は読み取り専用です')
        steps.append({'ref': d['id']})
        allowed = d['next']
    if d.get('executor') != 'display_row':
        raise ValueError('最後の命令は一覧表示にしてください')
    names = [s.strip() for s in match[2].split(',')]
    if len(names) != len(set(names)):
        raise ValueError('列の重複指定はできません')
    columns = {c['name']: c for c in d['columns']}
    if any(n not in columns for n in names):
        raise ValueError('指定できる列: ' + ', '.join(columns))
    steps[-1]['params'] = {'columns': [deepcopy(columns[n]) for n in names]}
    return {'steps': steps}


def run_command(command, source=get_articles):
    defs = definitions()
    flow = parse(command, defs)
    chain = resolve(defs, flow)
    columns = flow['steps'][-1]['params']['columns']
    result = execute(defs, flow, {'get_articles': source, 'display_row': display_row})
    # Do not send the source, body, or private API fields to the browser.
    return {'columns': [c['name'] for c in columns], 'rows': result['results'],
            'view': '.'.join(d['name'] for d, _ in chain) + '(' + ','.join(c['name'] for c in columns) + ')',
            'trace': [{'step': e['step'], 'executor': e.get('executor'),
                       'calls': sum(c['action'] != 'skip' for c in e.get('calls', [])),
                       'targets': e.get('targets'), 'path': e.get('path')}
                      for e in result['trace']]}


def qiita_source(token):
    api = QiitaAPI(token)
    def source(value, params):
        user, _ = api.request('GET', 'authenticated_user')
        articles = api.articles()
        if any(a['user']['id'] != user['id'] for a in articles):
            raise ValueError('記事所有者が認証ユーザーと一致しません')
        return articles
    return source
