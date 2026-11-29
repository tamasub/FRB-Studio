"""Run the real Generic Editor and its existing JSON save API against isolated demo files."""
import json, os, pathlib, subprocess, sys, webbrowser
ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = pathlib.Path(os.environ.get('LOCALAPPDATA', str(pathlib.Path.home() / '.local/share'))) / 'FRBStudio' / 'GenericEditorExperiment'
DB = pathlib.Path(os.environ.get('LOCALAPPDATA', str(pathlib.Path.home() / 'AppData/Local'))) / 'FRBLaunch' / 'file_index.db'
SYSTEM = BASE / 'demo' / 'config'
DEFS = BASE / 'demo' / 'defs' / 'launch' / 'options'
USER = BASE / 'user'
def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
def main():
    fields = [{'field':'title','caption':'タイトル','type':'text'}, {'field':'body','caption':'本文（Markdown）','type':'textarea'}, {'field':'note','caption':'備考（Markdown）','type':'markdown-editor'}]
    dump(DEFS/'options_registry.json', {'version':1,'options':[{'id':'markdown_demo','caption':'Markdown保存実験','dataFile':'markdown_demo.json','viewDef':'defs/launch/options/markdown_view_def.json'}]})
    dump(DEFS/'markdown_view_def.json', {'views':[{'id':'demo','sections':[{'type':'form','dataPath':'$','fields':fields}]}]})
    body = '---\ntitle: FRB維新\ndatasource: '+json.dumps(str(DB),ensure_ascii=False)+'\n---\n\n# FRB維新 — JSON保存実験\n\n<box>\n## 承認工学\n**同じ承認を二度させるな。**\n</box>\n\n| 項目 | 状態 |\n| --- | --- |\n| Markdown | 実験中 |\n\n空行で / → data → Launch Index → files\n\n'
    dump(SYSTEM/'markdown_demo.json', {'title':'FRB維新','body':body,'note':'**備考**\n- [ ] 保存して再読込する。'})
    env=dict(os.environ,FRB_DATA_PYTHON=sys.executable)
    cmd=['node',str(ROOT/'tools/option_settings/server.mjs'),'--studio-root',str(ROOT),'--system-root',str(SYSTEM),'--user-root',str(USER),'--data-source-db',str(DB)]
    print('保存先: '+str(USER/'markdown_demo.json'),flush=True)
    with subprocess.Popen(cmd,stdout=subprocess.PIPE,env=env,text=True,encoding='utf-8') as proc:
        try:
            info=json.loads(proc.stdout.readline());url=f"http://127.0.0.1:{info['port']}/?token={info['token']}"
            webbrowser.open(url);print('終了: Ctrl+C',flush=True);proc.wait()
        except KeyboardInterrupt: pass
        finally:
            if proc.poll() is None: proc.terminate();proc.wait()
if __name__=='__main__':main()
