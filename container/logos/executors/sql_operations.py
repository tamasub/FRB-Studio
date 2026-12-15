"""SQLite schema, statement construction and execution. No arbitrary SQL from Logos."""
from pathlib import Path
from contextlib import closing
import sqlite3


def connect(path, mode):
    path = Path(path).resolve()
    if not path.is_file():
        raise ValueError('DBファイルがありません: '+str(path))
    return sqlite3.connect(path.as_uri()+'?mode='+mode, uri=True, timeout=5)


def schema(path):
    with closing(connect(path, 'ro')) as db:
        tables = db.execute("SELECT name FROM pragma_table_list WHERE schema='main' AND type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
        return {t: [r[1] for r in db.execute('SELECT * FROM pragma_table_xinfo(?)', (t,))
                    if r[5] == 0 and r[6] == 0 and r[2].upper() == 'TEXT'] for (t,) in tables}


def column_choices(tables, table, aliases):
    names = tables.get(table, [])
    mapping = {label: column for label, column in aliases.get(table, {}).items() if column in names}
    for column in names:
        if column not in mapping.values():
            if column in mapping: raise ValueError('カラム別名が衝突しています')
            mapping[column] = column
    return mapping


def quote_identifier(value):
    return '"'+value.replace('"','""')+'"'


def build_update(payload, definition):
    path, table, column = payload['path'], payload['table'], payload['column']
    if column not in schema(path).get(table, []):
        raise ValueError('更新可能なテーブル・TEXT項目ではありません')
    if not all(isinstance(payload[key], str) for key in ('before','after')):
        raise ValueError('変換には文字列が2つ必要です')
    return {**payload, 'template': 'UPDATE '+quote_identifier(table)+' SET {set} WHERE {where}'}


def transform(payload, definition):
    column=quote_identifier(payload['column'])
    return {**payload, 'sql':'UPDATE '+quote_identifier(payload['table'])+' SET '+column+' = ? WHERE '+column+' = ? COLLATE BINARY', 'parameters':[payload['after'],payload['before']]}


def execute(statement, definition, confirm):
    if confirm is None:
        raise ValueError('DB更新の確認機能が利用できません')
    try:
        with closing(connect(statement['path'],'rw')) as db, db:
            db.execute('BEGIN IMMEDIATE')
            # Recheck under the write lock. The count cannot change before the UPDATE.
            column, table=map(quote_identifier,(statement['column'],statement['table']))
            count=db.execute('SELECT count(*) FROM '+table+' WHERE '+column+' = ? COLLATE BINARY',(statement['before'],)).fetchone()[0]
            if count and confirm({**statement,'count':count}) is not True:
                return {'count':0,'outcome':'cancelled'}
            if not count: return {'count':0,'outcome':'success'}
            cursor=db.execute(statement['sql'],statement['parameters'])
            if cursor.rowcount != count: raise ValueError('更新件数が確認時と一致しません')
            return {'count':cursor.rowcount,'outcome':'success'}
    except sqlite3.Error as exc:
        raise ValueError('SQLite更新失敗: '+str(exc)) from exc


def graph_columns(path, source):
    with closing(connect(path, 'ro')) as db:
        view=source['view']
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='view' AND name=?",(view,)).fetchone():
            raise ValueError('SQL View がありません: '+view+'（GA Viewのセットアップを実行してください）')
        names={r[1] for r in db.execute('SELECT * FROM pragma_table_xinfo(?)',(view,))}
        columns=source['columns']
        if not set(columns.values()) <= names: raise ValueError('SQL Viewの項目契約違反')
        return columns


def read_graph(payload, definition):
    source=payload['source']; columns=graph_columns(payload['path'],source)
    keys=list(columns)
    sql='SELECT '+', '.join(quote_identifier(columns[k]) for k in keys)+' FROM '+quote_identifier(source['view'])
    with closing(connect(payload['path'],'ro')) as db:
        rows=db.execute(sql).fetchall()
    return {'columns':keys,'rows':[dict(zip(keys,r)) for r in rows],'graph':payload['graph']}
