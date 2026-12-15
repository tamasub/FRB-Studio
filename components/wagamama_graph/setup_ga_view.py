"""Explicit setup: add a read-only SQL View to an existing GA database."""
import argparse
from contextlib import closing
from pathlib import Path
import sqlite3
import re

def install(path):
    path=Path(path).resolve()
    if not path.is_file(): raise ValueError('DBファイルがありません: '+str(path))
    with closing(sqlite3.connect(path.as_uri()+'?mode=rw',uri=True)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        sql=Path(__file__).with_name('ga_access_history.sql').read_text(encoding='utf-8')
        existing=db.execute("SELECT sql FROM sqlite_master WHERE name='ga_access_history' AND type='view'").fetchone()
        canonical=lambda s: re.sub(r'\s+',' ',s.replace('IF NOT EXISTS ','').strip().rstrip(';')).strip()
        if existing and canonical(existing[0])!=canonical(sql): raise ValueError('既存Viewの定義が異なります（上書きしません）')
        db.execute(sql)
        cols=[r[1] for r in db.execute('PRAGMA table_info(ga_access_history)')]
        if cols!=['snapshot_id','snapshot_date','record_count','views','eng_hours']: raise ValueError('既存Viewの契約が異なります（上書きしません）')
        return db.execute('SELECT count(*) FROM ga_access_history').fetchone()[0]

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('db'); args=parser.parse_args()
    print('ga_access_history:',install(args.db),'件')
