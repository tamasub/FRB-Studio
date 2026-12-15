"""Small composable expression interpreter; writes are represented as intents."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from .cv import CVRuntime, ref
from ..executors.work_operations import EXECUTORS
from ..executors import sql_operations
from .sql_context import compile_sql, completion_sql, compile_graph, completion_graph
from components.wagamama_graph import graph_model
import sqlite3

ROOT = Path(__file__).resolve().parents[1]


def normalize(text):
    # Normalize syntax only, never quoted SQL values.
    quoted=False; out=[]
    for c in text:
        if c=="'": quoted=not quoted
        out.append(c if quoted else c.translate(str.maketrans('（）．，、：','().,,:')))
    return ''.join(out)


def split(text, separator):
    parts, depth, start, quoted = [], 0, 0, False
    for i, char in enumerate(text):
        if char=="'": quoted=not quoted
        if quoted or char=="'": continue
        if char == '(':
            depth += 1
        elif char == ')':
            depth -= 1
            if depth < 0: raise ValueError('括弧が不正です')
        elif char == separator and depth == 0:
            parts.append(text[start:i].strip()); start = i + 1
    if depth or quoted: raise ValueError('括弧または引用符が不正です')
    parts.append(text[start:].strip())
    if any(not p for p in parts): raise ValueError('空の命令・引数は指定できません')
    return parts



class Expressions:
    def __init__(self, downloads=None, studio_service=None, node=None, sql_confirm=None):
        self.catalog = json.loads((ROOT/'definitions/work.json').read_text(encoding='utf8'))
        self.context = json.loads((ROOT/'context/work.json').read_text(encoding='utf8'))
        self.downloads = Path(downloads) if downloads is not None else None
        self.node = node
        self.context_defs={d['id']:d for d in self.context['context_defs']}
        self.sql_confirm=sql_confirm
        self.studio_service = studio_service or self._studio_service
        self.cv = CVRuntime(self.catalog, {
            'identity': lambda value, definition: value,
            'files': self._files,
            'search_latest_name': self._search_latest_name,
            'git_intent': self._git_intent,
            'sql_update': sql_operations.build_update,
            'sql_read_view': sql_operations.read_graph,
            'graph_configure': graph_model.configure,
            'graph_display': graph_model.display,
            'sql_transform': sql_operations.transform,
            'sql_execute': lambda value, definition: sql_operations.execute(value,definition,self.sql_confirm),
        })

    def _studio_service(self, request):
        node = self.node if self.node is not None else (shutil.which('node') or shutil.which('node.exe'))
        if not node:
            raise RuntimeError('Studio検証・検索用のNode.jsがありません')
        options = {'creationflags': subprocess.CREATE_NO_WINDOW} if os.name == 'nt' else {}
        result = subprocess.run([node, str(ROOT/'engine/studio_services.mjs')],
            input=json.dumps(request, ensure_ascii=False).encode('utf8'), capture_output=True, timeout=20, **options)
        if result.returncode:
            raise ValueError('Studio共通サービスの実行失敗: '+result.stderr.decode('utf8',errors='replace')[-1000:])
        return json.loads(result.stdout)

    def _search_latest_name(self, files, definition):
        where = self.cv.resolve(definition['where'])
        if definition['order_by'] != [{'field':'modified_at','direction':'desc'}] or definition['limit'] != 1 or definition['select'] != ['name']:
            raise ValueError('未対応のSearchDef契約')
        rows = [{'extension': p.suffix.lstrip('.')} for p in files]
        indices = self.studio_service({'operation':'filter','where':where,'rows':rows})
        return EXECUTORS['name'](EXECUTORS['latest']([files[i] for i in indices],None),None)

    def _validate_fields(self, input, definition):
        checks=[]
        for field in definition['validation']:
            name=field['field_path']
            if name.endswith('[]'):
                values=input.get(name[:-2])
                if not isinstance(values,list) or not values:
                    raise ValueError('入力集合契約違反: '+name)
                checks.extend({'definition':field,'state':'VALUE','value':v} for v in values)
            else:
                checks.append({'definition':field,'state':'VALUE' if name in input else 'MISSING','value':input.get(name)})
        results=self.studio_service({'operation':'validate','checks':checks})
        if len(results)!=len(checks) or any(r.get('outcome')!='ACCEPT' for r in results):
            raise ValueError('Validation Type Catalog: '+str(results))

    def _files(self, folder, definition):
        self._validate_fields({'folder':str(folder)},definition)
        return EXECUTORS['files'](folder,None)

    def _git_intent(self, input, definition):
        repositories = input.get('repositories')
        # Collection and cross-field contracts are not yet in the scalar Catalog.
        if not isinstance(repositories,list) or not repositories or any(not isinstance(r,str) for r in repositories) or len(set(repositories))!=len(repositories):
            raise ValueError('リポジトリ入力契約違反')
        self._validate_fields(input,definition)
        intent=EXECUTORS['commit_intent'](None,repositories)
        return EXECUTORS['comment'](intent,input['comment']) if 'comment' in input else intent

    def compile(self, text, depth=0):
        """Build LogosData, using initial Condition and overwriting only authored slots."""
        if depth>8 or len(text)>2000:
            raise ValueError('命令が長すぎるか入れ子が深すぎます')
        parts=split(normalize(text.strip()),'.')
        context=parts.pop(0)
        kind,root_value=self.root(context)
        if kind=='database':
            try:
                spec=self.catalog['context_types']['SQL']; ctx=self.context_defs[context]
                if parts and parts[0] in ctx.get('graph_sources',{}): return compile_graph(ctx,spec['graph'],root_value,parts,self.cv)
                return compile_sql(ctx,spec,root_value,parts,self.cv)
            except sqlite3.Error as exc: raise ValueError('SQLiteスキーマ取得失敗: '+str(exc)) from exc
        if kind=='repository': kind='repositories'
        data={'input':{'context':{'id':context}},'cv':[]}
        pending=self.cv.initial()
        while parts:
            token=parts.pop(0)
            # Registered IDs can contain dots; longest registered prefix wins.
            while parts and any(d.startswith(token+'.') for d in self.cv.defs):
                candidate=token+'.'+parts[0]
                if not any(d==candidate.split('(',1)[0] or d.startswith(candidate+'.') for d in self.cv.defs): break
                token+='.'+parts.pop(0)
            match=re.fullmatch(r'([^()]+?)(?:\((.*)\))?',token)
            if not match: raise ValueError('不正な命令: '+token)
            name,raw=match[1].strip(),match[2]
            definition=self.cv.defs.get(name)
            if definition is None or definition.get('input_kind')!=kind:
                raise ValueError('接続できない命令: '+name)
            mode=definition['args']
            if mode=='expression':
                if raw is None: raise ValueError('引数が必要です: '+name)
                data['input']['comment']=self.compile(raw,depth+1)
            elif raw is not None: raise ValueError('引数不要です: '+name)
            reference=ref(definition)
            if definition['def_type']=='SearchDef':
                if pending['condition']!=self.catalog['cv_default_condition']: raise ValueError('Conditionが重複しています')
                pending['condition']=reference
            elif definition['def_type']=='ActionDef' and kind=='folder' and not data['cv'] and 'action' not in data['input']:
                data['input']['action']=reference
            else:
                pending['value']=reference
                self.cv.check_condition(pending['condition'],reference)
                data['cv'].append(pending)
                pending=self.cv.initial()
            kind=definition['result']
        if pending['condition']!=self.catalog['cv_default_condition'] or not data['cv']:
            raise ValueError('Valueまで指定してください')
        return data

    def execute_data(self, data):
        kind,value=self.root(data['input']['context']['id'])
        if kind=='repository': kind,value='repositories',[value]
        if kind=='database':
            action=data['input']['action']
            definition=self.cv.resolve(action)
            params=data['input']['parameters']
            if definition['input_kind']=='database_graph':
                ctx=self.context_defs[data['input']['context']['id']]
                if set(params)!={'source','graph'} or params['source'] not in ctx.get('graph_sources',{}): raise ValueError('グラフデータ元契約違反')
                value=self.cv.executeDef({'source':ctx['graph_sources'][params['source']],'graph':params['graph'],'path':str(value)},action)
            elif definition['input_kind']=='database_table_change':
                if set(params)!={'table','column','before','after'}: raise ValueError('SQLパラメーター契約違反')
                value=self.cv.executeDef({**params,'path':str(value)},action)
            else: raise ValueError('SQL Input契約違反')
            kind=definition['result']
        elif 'action' in data['input']:
            action=data['input']['action']
            self.cv.check_condition(self.catalog['cv_default_condition'],action)
            value=self.cv.executeDef(value,action)
        if kind=='repositories':
            value={'repositories':value}
            if 'comment' in data['input']:
                result_kind,comment=self.execute_data(data['input']['comment'])
                if result_kind!='string': raise ValueError('コメントには文字列を指定してください')
                value['comment']=comment
        for pair in data['cv']:
            self.cv.check_condition(pair['condition'],pair['value'])
            value=self.cv.CV(value,pair['condition'],pair['value'])
            kind=self.cv.resolve(pair['value'])['result']
        return kind,value


    def completion_catalog(self):
        # A derived view; the registered ID, args and result stay the authority.
        from copy import deepcopy
        catalog={'roots':{},'members':{}}
        for name in (*self.context['groups'], *self.context['repositories']):
            catalog['roots'][name]='repositories'
        for definition in self.catalog['defs']:
            if 'input_kind' in definition and not definition['id'].startswith(('SQL.','Graph.')):
                catalog['members'].setdefault(definition['input_kind'],{})[definition['id']]=deepcopy(definition)
        for name,context in self.context_defs.items():
            if context['type']=='SQL':
                spec=self.catalog['context_types']['SQL']; path=self.root(name)[1]
                completion_sql(context,spec,path,catalog)
                completion_graph(context,spec['graph'],path,catalog)
        catalog['context_types']={name:d['type'] for name,d in self.context_defs.items()}
        return catalog

    def accepts(self, text):
        root=text.strip().replace('．','.').split('.',1)[0].strip()
        return root in self.catalog['roots'] or root in self.context_defs

    def root(self, name):
        kind = self.catalog['roots'].get(name)
        context=self.context_defs.get(name,{})
        if context.get('type')=='SQL':
            db=context['database']
            if db.get('base')=='absolute': return 'database',Path(db['path'])
            if db.get('base')!='user_home': raise ValueError('未対応のDB基点')
            relative=Path(db['relative'])
            if self.downloads is not None and relative.parts[0]=='Downloads': return 'database',self.downloads.joinpath(*relative.parts[1:])
            return 'database',Path(os.environ.get('USERPROFILE') or Path.home())/relative
        if name in self.context['folders']:
            folder=self.context['folders'][name]
            if folder['base']!='user_home': raise ValueError('未対応のフォルダー基点')
            return 'folder', self.downloads if self.downloads is not None else Path(os.environ.get('USERPROFILE') or Path.home())/folder['relative']
        if kind == 'git': return kind, None
        if name in self.context['repositories']: return 'repository', self.context['repositories'][name]
        if name in self.context['groups']: return 'repositories', [self.context['repositories'][n] for n in self.context['groups'][name]]
        raise ValueError('未定義の対象: '+name)

    def uses_cv(self, text):
        parts = split(normalize(text.strip()), '.')
        return (self.context_defs.get(parts[0],{}).get('type')=='SQL' or parts[0] in self.context['groups'] or parts[0] in self.context['repositories']
                or (len(parts)>1 and parts[0] in self.context['folders'] and parts[1]=='files'))

    def evaluate(self, text, depth=0):
        if depth > 8 or len(text) > 2000:
            raise ValueError('命令が長すぎるか入れ子が深すぎます')
        parts = split(normalize(text.strip()), '.')
        # Existing saved commands remain readable. New grammar compiles into CV data.
        if self.uses_cv(text):
            return self.execute_data(self.compile(text,depth))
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
            # History compatibility: legacy syntax still passes the same Action input gate.
            if command.strip().translate(str.maketrans('．','.' )).split('.',1)[0].strip() in self.catalog['roots']:
                definition=next(d for d in self.catalog['defs'] if d.get('result')==kind)
                payload={'repositories':value['repositories']}
                if 'message' in value: payload['comment']=value['message']
                value=self._git_intent(payload,definition)
            return git(kind,value)
        if kind=='graph_result':
            return {'columns':value['columns'],'rows':[[r[k] for k in value['columns']] for r in value['rows']],'graph':value['graph'],'trace':[],'view':command}
        if kind=='sql_result':
            return {'columns':['更新件数'],'rows':[[value['count']]],'trace':[],'outcome':value['outcome'],'completion':'更新をキャンセルしました' if value['outcome']=='cancelled' else '✓ SQL更新完了','view':command}
        if kind=='string':
            return {'columns':['名前'],'rows':[[value]],'trace':[],'view':command}
        raise ValueError('実行できる命令まで指定してください')
