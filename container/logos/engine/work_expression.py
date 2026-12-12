"""Small composable expression interpreter; writes are represented as intents."""
import json
import os
from pathlib import Path
import re
from ..executors.work_operations import EXECUTORS

ROOT = Path(__file__).resolve().parents[1]


def split(text, separator):
    parts, depth, start = [], 0, 0
    for i, char in enumerate(text):
        if char == '(':
            depth += 1
        elif char == ')':
            depth -= 1
            if depth < 0:
                raise ValueError('括弧が不正です')
        elif char == separator and depth == 0:
            parts.append(text[start:i].strip()); start = i + 1
    if depth:
        raise ValueError('括弧が不正です')
    parts.append(text[start:].strip())
    if any(not p for p in parts):
        raise ValueError('空の命令・引数は指定できません')
    return parts



class Expressions:
    def __init__(self, downloads=None):
        self.catalog = json.loads((ROOT/'definitions/work.json').read_text(encoding='utf8'))
        self.context = json.loads((ROOT/'context/work.json').read_text(encoding='utf8'))
        self.downloads = Path(downloads) if downloads is not None else None

    def accepts(self, text):
        root=text.strip().replace('．','.').split('.',1)[0].strip()
        return root in self.catalog['roots'] or root in self.context['folders']

    def root(self, name):
        kind = self.catalog['roots'].get(name)
        if name in self.context['folders']:
            folder=self.context['folders'][name]
            if folder['base']!='user_home': raise ValueError('未対応のフォルダー基点')
            return 'folder', self.downloads if self.downloads is not None else Path(os.environ.get('USERPROFILE') or Path.home())/folder['relative']
        if kind == 'git': return kind, None
        if name in self.context['repositories']: return 'repository', self.context['repositories'][name]
        if name in self.context['groups']: return 'repositories', [self.context['repositories'][n] for n in self.context['groups'][name]]
        raise ValueError('未定義の対象: '+name)

    def evaluate(self, text, depth=0):
        if depth > 8 or len(text) > 2000:
            raise ValueError('命令が長すぎるか入れ子が深すぎます')
        parts = split(text.strip().translate(str.maketrans('（）．，、：','().,,:')), '.')
        kind, value = self.root(parts[0])
        for part in parts[1:]:
            match = re.fullmatch(r'([^()]+?)(?:\((.*)\))?', part)
            if not match: raise ValueError('不正な命令: '+part)
            name, raw = match[1].strip(), match[2]
            member = self.catalog['members'].get(kind, {}).get(name)
            if member is None: raise ValueError('接続できない命令: '+name)
            mode = member['args']
            if mode == 'none':
                if raw is not None: raise ValueError(name+' は引数不要です')
                args = None
            else:
                if raw is None: raise ValueError(name+' には括弧が必要です')
                if mode == 'repositories':
                    args=[]
                    for item in split(raw, ','):
                        k,v=self.root(item)
                        if k not in ('repository','repositories'): raise ValueError('リポジトリを指定してください')
                        args.extend(v if k=='repositories' else [v])
                    if len(set(args))!=len(args): raise ValueError('リポジトリが重複しています')
                elif mode == 'filters':
                    args={}
                    for item in split(raw, ',') if raw.strip() else []:
                        kv=split(item, ':')
                        if len(kv)!=2 or kv[0] not in member['parameters'] or kv[0] in args or not re.fullmatch(member['parameters'][kv[0]]['pattern'],kv[1]):
                            raise ValueError('検索条件は 拡張子:Zip の形式です')
                        args[kv[0]]=kv[1].casefold()
                elif mode == 'expression':
                    k,args=self.evaluate(raw, depth+1)
                    if k!='string': raise ValueError('コメントには文字列を指定してください')
                else: raise ValueError('未対応の引数定義')
            op=member['executor']
            if op not in EXECUTORS: raise ValueError('未対応の能力')
            value=EXECUTORS[op](value,args)
            kind=member['result']
        return kind,value

    def run(self, command, git):
        kind, value=self.evaluate(command)
        if kind in ('ready_commit','ready_push','status'):
            return git(kind,value)
        if kind=='string':
            return {'columns':['名前'],'rows':[[value]],'trace':[],'view':command}
        raise ValueError('実行できる命令まで指定してください')
