"""SQL Context Type: derive LogosData and completion from the same registered purpose."""
from copy import deepcopy
import re
import sqlite3
from ..executors.sql_operations import schema, column_choices


def string_pair(raw):
    match=re.fullmatch(r"\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*",raw)
    if not match: raise ValueError("変換('変更前','変更後') を指定してください")
    return [v.replace("''", "'") for v in match.groups()]


def choices(step, tables, selected, context):
    source=step['source']
    if source=='tables': return {name:name for name in tables if '.' not in name and '(' not in name and ')' not in name and "'" not in name}
    if source=='columns': return {name:col for name,col in column_choices(tables,selected['table'],context.get('column_aliases',{})).items() if not any(c in name for c in ".()'")}
    if source=='operation': return {step['name']:step['name']}
    raise ValueError('未対応のSQL文法契約')


def compile_sql(context, spec, path, parts, cv):
    if not parts or parts[0] not in spec['purposes'] or parts[0] not in context.get('allowed_purposes',spec['purposes']): raise ValueError('SQLの目的を指定してください')
    purpose=spec['purposes'][parts[0]]
    tables=schema(path)
    selected={}; condition=None; remaining=iter(parts[1:])
    for step in purpose['steps']:
        token=next(remaining,None)
        if token is None: raise ValueError('SQLの記述が途中です')
        allowed=choices(step,tables,selected,context)
        if step['source']=='operation':
            match=re.fullmatch(r'([^()]+)\((.*)\)',token,re.S)
            if not match or match[1] not in allowed: raise ValueError('SQL変換操作が不正です')
            if step['args']!='string_pair': raise ValueError('未対応のSQL引数契約')
            selected.update(zip(step['slots'],string_pair(match[2])))
            condition=step['condition']
        else:
            if token not in allowed: raise ValueError('未登録のテーブル・項目: '+token)
            selected[step['slot']]=allowed[token]
    if next(remaining,None) is not None: raise ValueError('SQLの記述に余分な語彙があります')
    action=cv.resolve(purpose['input_action']); selected_def=cv.resolve(condition)
    if action['result']!=selected_def['input_kind']: raise ValueError('SQL Input接続契約違反')
    cv.check_condition(condition,purpose['value'])
    return {'input':{'context':{'id':context['id']},'action':deepcopy(purpose['input_action']),'parameters':selected},'cv':[{'condition':deepcopy(condition),'value':deepcopy(purpose['value'])}]}


def completion_sql(context,spec,path,catalog):
    root='SQL:'+context['id']; catalog['roots'][context['id']]=root
    try: tables=schema(path)
    except (ValueError,OSError, sqlite3.Error): tables={}
    def walk(steps, kind, selected):
        if not steps: return
        step=steps[0]
        for name,value in choices(step,tables,selected,context).items():
            next_kind=kind+'.'+name
            catalog['members'].setdefault(kind,{})[name]={'args':step.get('args','none'),'result':next_kind}
            if 'slot' in step: walk(steps[1:],next_kind,{**selected,step['slot']:value})
    for name,purpose in spec['purposes'].items():
        if name not in context.get('allowed_purposes',spec['purposes']): continue
        kind=root+'.'+name
        catalog['members'].setdefault(root,{})[name]={'args':'none','result':kind}
        walk(purpose['steps'],kind,{})


def compile_graph(context,spec,path,parts,cv):
    from ..executors.sql_operations import graph_columns
    from .work_expression import split
    source=context.get('graph_sources',{}).get(parts[0])
    if source is None or len(parts)<5 or parts[1]!=spec['name'] or parts[2] not in spec['types']:
        raise ValueError('グラフのデータ元・種類を指定してください')
    columns=graph_columns(path,source)
    graph={'type':spec['types'][parts[2]],'title':''}; seen=set()
    for token in parts[3:]:
        match=re.fullmatch(r'([^()]+)\((.*)\)',token,re.S)
        if not match or match[1] not in spec['slots']: raise ValueError('未登録のグラフ語彙: '+token)
        slot=spec['slots'][match[1]]; raw=match[2]
        if slot in seen: raise ValueError('グラフ指定が重複しています')
        seen.add(slot)
        if slot=='title':
            if not re.fullmatch(r"'((?:[^']|'')*)'",raw): raise ValueError('グラフタイトルは引用符で囲んでください')
            graph[slot]=raw[1:-1].replace("''", "'")
        else:
            names=split(raw,',')
            if any(n not in columns for n in names) or len(set(names))!=len(names) or (slot=='x' and len(names)!=1): raise ValueError('グラフ軸の項目指定が不正です')
            graph[slot]=names[0] if slot=='x' else names
    if not {'x','y'}<=seen or graph['x'] in graph['y'] or not set(graph['y'])<=set(source.get('numeric_fields',columns)): raise ValueError('X軸とY軸を指定してください')
    action=cv.resolve(spec['input_action']); condition=cv.resolve(spec['condition'])
    if action['result']!=condition['input_kind']: raise ValueError('グラフ Input接続契約違反')
    cv.check_condition(spec['condition'],spec['value'])
    return {'input':{'context':{'id':context['id']},'action':deepcopy(spec['input_action']),'parameters':{'source':parts[0],'graph':graph}},'cv':[{'condition':deepcopy(spec['condition']),'value':deepcopy(spec['value'])}]}


def completion_graph(context,spec,path,catalog):
    from ..executors.sql_operations import graph_columns
    root='SQL:'+context['id']; m=catalog['members']
    for name,source in context.get('graph_sources',{}).items():
        try: columns=graph_columns(path,source)
        except (ValueError,OSError,sqlite3.Error): columns={}
        a=root+'.'+name; b=a+'.'+spec['name']
        m.setdefault(root,{})[name]={'args':'none','result':a}
        m[a]={spec['name']:{'args':'none','result':b}}
        m[b]={}
        for label,typ in spec['types'].items():
            k=b+'.'+label;m[b][label]={'args':'none','result':k}
            # finite states: required X then Y, optional title. Compiler also accepts other orders.
            x=k+'.X'; y=k+'.Y'; end=k+'.end'
            m[k]={'X軸':{'args':'graph_fields','fields':list(columns),'result':x}}
            m[x]={'Y軸':{'args':'graph_fields','fields':[f for f in columns if f in source.get('numeric_fields',columns)],'result':y}}
            m[y]={'グラフタイトル':{'args':'graph_title','result':end}}
