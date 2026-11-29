"""Loopback-only experimental read-only SQLite host. No arbitrary path/SQL endpoint."""
import argparse, json, mimetypes, os, secrets, sqlite3, threading, webbrowser
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote

ROOT = Path(__file__).resolve().parents[2]
MAX_ROWS = 20000
MAX_BYTES = 32 * 1024 * 1024
SCRIPTS = {'wwwroot/js/responsibilities/smart_search_engine.js', 'wwwroot/js/ui/studio_smart_search_editor.js'}
CAPTIONS = {'path':'ファイルパス','name':'ファイル名','name_fold':'ファイル名（検索用）','directory':'フォルダー','extension':'拡張子','root_key':'ルートキー'}

def quote_identifier(name):
    return '"' + name.replace('"', '""') + '"'

def read_table(db_path, table):
    # Restrict this experiment to the explicitly approved Launch index table.
    if table != 'files':
        raise ValueError('この実験で許可されているテーブルは files のみです。')
    if not db_path.is_file():
        raise FileNotFoundError('登録された file_index.db が見つかりません。')
    with closing(sqlite3.connect(db_path.resolve().as_uri()+'?mode=ro', uri=True, timeout=3)) as db:
        db.execute('PRAGMA query_only=ON')
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone():
            raise ValueError('files テーブルが見つかりません。')
        schema = db.execute('PRAGMA table_info('+quote_identifier(table)+')').fetchall()
        fields = [{'field': r[1], 'caption': CAPTIONS.get(r[1],r[1]), 'type': 'number' if any(k in r[2].upper() for k in ('INT','REAL','FLOAT','DOUBLE','NUMERIC','DECIMAL')) else 'text'} for r in schema]
        if not fields or len(fields)>64:
            raise ValueError('列数が実験範囲外です。')
        cur = db.execute('SELECT * FROM '+quote_identifier(table)+' LIMIT ?', (MAX_ROWS+1,))
        rows = []
        size = 0
        for values in cur:
            if len(rows) == MAX_ROWS:
                raise ValueError(f'{MAX_ROWS:,}件を超えています。この実験では部分検索をせず停止します。')
            row = {f['field']: v for f,v in zip(fields,values)}
            if any(isinstance(v,bytes) for v in values):
                raise ValueError('BLOB列は今回の実験対象外です。')
            size += len(json.dumps(row,ensure_ascii=False).encode('utf-8'))
            if size > MAX_BYTES:
                raise ValueError('読み取りデータが32MBを超えています。')
            rows.append(row)
        return {'fields':fields,'rows':rows}

class Host(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, db_path, port=0):
        super().__init__(('127.0.0.1',port), Handler)
        self.db_path = Path(db_path).resolve()
        self.token = secrets.token_urlsafe(32)
    @property
    def url(self):
        return f'http://127.0.0.1:{self.server_port}/components/markdown_editor/experiment.html?session={self.token}'

class Handler(BaseHTTPRequestHandler):
    def reply(self, code, content, mime):
        self.send_response(code); self.send_header('Content-Type',mime); self.send_header('Content-Length',str(len(content)))
        self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Referrer-Policy','no-referrer'); self.end_headers(); self.wfile.write(content)
    def json(self, code, value):
        self.reply(code,json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8'),'application/json; charset=utf-8')
    def do_GET(self):
        if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
            self.json(403,{'error':'invalid host'}); return
        if self.headers.get('Sec-Fetch-Site') not in (None,'none','same-origin'):
            self.json(403,{'error':'cross-origin denied'}); return
        u=urlsplit(self.path); path=unquote(u.path).lstrip('/')
        if path.startswith('api/'):
            if not secrets.compare_digest(self.headers.get('X-FRB-Session',''),self.server.token):
                self.json(403,{'error':'session required'}); return
            try:
                if path=='api/sources':
                    self.json(200,[{'id':'launch_index','name':'Launch Index','type':'sqlite','path':str(self.server.db_path)}]); return
                q=parse_qs(u.query)
                if q.get('source') != ['launch_index']:
                    raise ValueError('未登録のデータソースです。')
                if path=='api/tables':
                    if not self.server.db_path.is_file(): raise FileNotFoundError('file_index.db が見つかりません。')
                    self.json(200,[{'id':'files','label':'files'}]); return
                if path=='api/rows':
                    self.json(200,read_table(self.server.db_path,q.get('table',[''])[0])); return
                self.json(404,{'error':'unknown endpoint'})
            except (ValueError,OSError,sqlite3.Error) as e:
                self.json(400,{'error':str(e)})
            return
        # Only executable component assets and existing search/Mermaid assets.
        allowed=(path.startswith('components/') and Path(path).suffix in {'.html','.css','.js','.mjs','.svg','.woff','.woff2'}) or path in SCRIPTS or (path.startswith('wwwroot/js/lib/mermaid/') and Path(path).suffix in {'.js','.mjs','.css','.woff','.woff2','.svg'})
        dest=(ROOT/path).resolve()
        if not allowed or '..' in Path(path).parts or not dest.is_relative_to(ROOT) or not dest.is_file():
            self.json(404,{'error':'not found'}); return
        self.reply(200,dest.read_bytes(),mimetypes.guess_type(dest)[0] or 'application/octet-stream')
    def log_message(self, fmt, *args):
        # Never log the session URL or file contents.
        pass

def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--db',default=str(Path(os.environ.get('LOCALAPPDATA',str(Path.home()/'AppData/Local')))/'FRBLaunch/file_index.db')); ap.add_argument('--no-browser',action='store_true'); a=ap.parse_args()
    with Host(a.db) as host:
        print('FRB Data Explorer — read-only / localhost',flush=True)
        print('DB: '+str(host.db_path),flush=True); print(host.url,flush=True); print('Stop: Ctrl+C',flush=True)
        if not a.no_browser: threading.Timer(.2,lambda:webbrowser.open(host.url)).start()
        try: host.serve_forever()
        except KeyboardInterrupt: pass
if __name__=='__main__': main()
