"""Loopback transport for the Logos container; UI host is independent of Launch."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
from threading import Thread
from .run_console import EXAMPLE, run_command, definitions, SAFE_EXECUTORS, parse
from .operations import get_articles
from .engine.work_expression import Expressions
from .engine.command_history import CommandHistory
from .engine.work_document import load_document
from components.data_explorer.output_cv import resolve_outputs

ROOT = Path(__file__).resolve().parent
ASSETS = ('components/logos_editor/logos_editor.css', 'components/logos_editor/completion.js', 'components/logos_editor/command_tools.js', 'components/logos_editor/logos_editor.js', 'components/context_menu/context_menu.css', 'components/context_menu/context_menu.js', 'components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css', 'components/data_explorer/data_explorer.css', 'components/wagamama_graph/wagamama_graph.css', 'components/wagamama_graph/wagamama_graph.js', 'components/wagamama_graph/list_set_graph.js',  'components/keyboarder_ex_web/keyboarder_ex_web.css', 'components/data_aggregation/aggregation_explorer.css', 'components/keyboarder_ex_web/keyboarder_ex_web.js', 'wwwroot/js/responsibilities/smart_search_engine.js', 'wwwroot/js/components/choice_combo/choice_combo.js', 'wwwroot/js/ui/studio_smart_search_editor.js', 'wwwroot/js/ui/studio_smart_search_help.js', 'wwwroot/js/responsibilities/grid_aggregator.js', 'wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js', 'components/value_formatter/value_formatter.js', 'components/explorer_viewdef/explorer_viewdef.js', 'components/markdown_core/markdown_core.js', 'components/data_aggregation/aggregation_core.js', 'components/data_aggregation/aggregation_view.js', 'components/data_aggregation/aggregation_explorer.js', 'components/grid/grid.js','components/data_explorer/data_explorer.js')

class ConsoleHost:
    def __init__(self, config_root, source=get_articles, mode='サンプルデータ', *, git_runner=None, history_path=None, document_path=None, node=None, sql_confirm=None):
        document = load_document(document_path) if document_path is not None else None
        command_history = CommandHistory(history_path)
        studio = ROOT.parents[1]
        files = {a: studio / a for a in ASSETS}
        files.update({'': ROOT/'console_ui/index.html', 'console.js': ROOT/'console_ui/console.js', 'console.css': ROOT/'console_ui/console.css'})
        for path in files.values():
            if not path.is_file(): raise FileNotFoundError(str(path))
        config_root = Path(config_root)
        config = {'mode': mode, 'example': EXAMPLE if git_runner is None and document is None else '', 'document': document, 'work': git_runner is not None,
                  'row_actions': json.loads((ROOT/'definitions/console.json').read_text(encoding='utf-8-sig')).get('row_actions', []),
                  'defaults': json.loads((config_root/'view_def_defaults.json').read_text(encoding='utf-8-sig')),
                  'formats': json.loads((config_root/'format_def.json').read_text(encoding='utf-8-sig'))}
        catalog = Expressions(node=node, sql_confirm=sql_confirm) if git_runner is not None else None
        qiita = definitions()
        # Advertise only executable read-only Qiita operations, not update capabilities.
        qiita['definitions'] = [d for d in qiita['definitions'] if d['kind'] != 'operation' or d['executor'] in SAFE_EXECUTORS]
        config['completion'] = {'qiita': qiita, 'work': catalog.completion_catalog() if catalog else None,
            'context': {key: list(catalog.context[key]) for key in ('folders','repositories','groups')} if catalog else {}}
        prefix = '/' + secrets.token_urlsafe(24) + '/'
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_): pass  # no commands, credentials or private URLs in logs
            def setup(self):
                super().setup(); self.connection.settimeout(10)
            def reply(self, status, data, kind='application/json'):
                if not isinstance(data, bytes): data=json.dumps(data, ensure_ascii=False).encode('utf-8')
                self.send_response(status)
                self.send_header('Content-Type', kind+'; charset=utf-8')
                self.send_header('Content-Length', str(len(data)))
                self.send_header('Cache-Control','no-store')
                self.send_header('Referrer-Policy','no-referrer')
                self.send_header('X-Content-Type-Options','nosniff')
                self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
                self.end_headers()
                try: self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError): pass
            def route(self):
                host = f'127.0.0.1:{self.server.server_port}'
                if self.headers.get('Host') != host or self.headers.get('Origin','http://'+host) != 'http://'+host or not self.path.startswith(prefix):
                    return None
                return self.path[len(prefix):]
            def do_GET(self):
                route=self.route()
                if route == 'api/config': return self.reply(200,config)
                if route == 'api/history':
                    try: return self.reply(200,command_history.read())
                    except (ValueError,OSError) as exc: return self.reply(400,{'error':str(exc)})
                if route not in files: return self.reply(404,{'error':'not found'})
                path=files[route]
                return self.reply(200,path.read_bytes(),{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.suffix])
            def do_POST(self):
                route = self.route()
                if route not in ('api/run','api/history','api/outputs','api/compile') or self.headers.get('Content-Type','').split(';')[0]!='application/json':
                    return self.reply(403,{'error':'local JSON only'})
                try:
                    size=int(self.headers.get('Content-Length','0'))
                    if not 0<size<=16000: raise ValueError('入力サイズが不正')
                    payload=json.loads(self.rfile.read(size))
                    if route=='api/outputs': return self.reply(200,resolve_outputs(payload))
                    command=payload['command']
                    if route=='api/history':
                        action=payload.get('action','add')
                        if action=='delete': return self.reply(200,command_history.delete(command))
                        if action!='add': raise ValueError('履歴の操作が不正です')
                        return self.reply(200,command_history.add(payload['kind'],command))
                    if not isinstance(command,str): raise ValueError('コマンドは文字列で指定してください')
                    expressions=Expressions(node=node, sql_confirm=sql_confirm) if git_runner is not None else None
                    if route=='api/compile':
                        if len(command)>2000: raise ValueError('コマンドが長すぎます')
                        if expressions is not None and expressions.accepts(command):
                            if not expressions.uses_cv(command):
                                raise ValueError('旧Logos文法は実行JSON表示の対象外です。CV対応文法を指定してください。')
                            return self.reply(200,{'format':'LogosData','data':expressions.compile(command)})
                        return self.reply(200,{'format':'LegacyFlow','data':parse(command,definitions())})
                    command_history.add('history',command)
                    if expressions is not None and expressions.accepts(command):
                        response=expressions.run(command,git_runner)
                    else:
                        response=run_command(command,source)
                    self.reply(200,response)
                except (ValueError,KeyError,TypeError) as exc: self.reply(400,{'error':str(exc)})
                except (RuntimeError,OSError) as exc: self.reply(502,{'error':str(exc)})
                except Exception: self.reply(500,{'error':'実行エラー'})
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.url=f'http://127.0.0.1:{self.server.server_port}'+prefix
        self.thread=Thread(target=self.server.serve_forever, kwargs={'poll_interval':0.05}, daemon=True)
        self.thread.start()
    def close(self):
        if self.server is not None:
            self.server.shutdown(); self.server.server_close(); self.server=None
