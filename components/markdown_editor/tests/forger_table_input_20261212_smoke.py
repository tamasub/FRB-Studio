"""Chromium CDP IME simulation; fixture from the original report. Windows IME is a separate acceptance check."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import re,json,os
base=Path(__file__).resolve().parents[1]/'experiment.html'
body=json.loads((Path(__file__).resolve().parent/'fixtures'/'forger_table_ime.json').read_text(encoding='utf-8'))['body']
html=base.read_text();html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base.parent/m[1]).read_text()+'</style>',html);html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base.parent/m[1]).exists() else '<script>'+ (base.parent/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':950});page.set_default_timeout(3000);errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.set_content(html); cdp=page.context.new_cdp_session(page)
 def cell(r=3,c=0):return page.locator(f'#editor .frb-grid-table [data-row="{r}"][data-col="{c}"]')
 def reset():page.evaluate('(v)=>{editor.setValue(v);editor.blur()}',body)
 def key(k):page.keyboard.press(k)
 def val(r=3,c=0):return json.loads(page.evaluate('editor.getValue()').split('```frb-table\n')[1].split('\n```')[0])['rows'][r][c]
 def draft():return page.evaluate('editor._grids[0].editing?.component?.getValue() ?? null')
 def edit(r=3,c=0):cell(r,c).dblclick();key('Control+a')
 def ime(text,commit):
  cdp.send('Input.imeSetComposition',{'text':text,'selectionStart':len(text),'selectionEnd':len(text)})
  cdp.send('Input.insertText',{'text':commit})
 failures=[]
 def run(name,fn):
  try:reset();fn();print('PASS',name,flush=True)
  except Exception as e:failures.append(name);print('FAIL',name,repr(e),flush=True)
 def basic(s,finish):
  edit();page.keyboard.insert_text(s);assert draft()==s,(draft(),s);finish();assert val()==s,(val(),s);assert cell().get_attribute('title')==s
 def direct_ascii():
  cell().click();page.keyboard.type('aaa');key('Enter');assert val()=='aaa',val()
 def replace_previous():
  edit();page.keyboard.insert_text('aaa');key('Enter');edit();page.keyboard.insert_text('購入金額');key('Enter');assert val()=='購入金額',val()
 def ime_open():
  edit();ime('こうにゅうきんがく','購入金額');print('  IME draft:',repr(draft()),flush=True);key('Enter');assert val()=='購入金額',val()
 def ime_selected():
  cell().click();ime('こうにゅうきんがく','購入金額');key('Enter');assert val()=='購入金額',val()
 def ime_overwrite():
  edit();page.keyboard.insert_text('aaa');key('Enter');edit();ime('こうにゅうきんがく','購入金額');key('Enter');assert val()=='購入金額',val()
 def save_reload():
  edit();page.keyboard.insert_text('税込金額');page.evaluate('editor.commitPendingEdits()');assert val()=='税込金額';v=page.evaluate('editor.getValue()');obj=json.loads(json.dumps({'body':v},ensure_ascii=False));page.evaluate('(v)=>editor.setValue(v)',obj['body']);assert val()=='税込金額';assert cell().get_attribute('title')=='税込金額'
 def undo():
  edit();page.keyboard.insert_text('日本語');key('Enter');key('Control+z');assert val()=='';key('Control+y');assert val()=='日本語'
 def direct_fullwidth():
  cell().click();page.keyboard.insert_text('全角文字');key('Enter');assert val()=='全角文字',val()
 for name,fn in [('ASCII direct typing',direct_ascii),('Japanese direct insert while selected',direct_fullwidth),('Japanese Enter',lambda:basic('購入金額',lambda:key('Enter'))),('Japanese Tab',lambda:basic('値引後金額',lambda:key('Tab'))),('fullwidth alphanumeric & spaces',lambda:basic('ＡＢＣ１２３　税込',lambda:key('Enter'))),('formula',lambda:basic('= 購入金額.値引後',lambda:key('Enter'))),('click different cell',lambda:basic('税込金額',lambda:cell(4,1).click())),('outside click',lambda:basic('端数処理',lambda:page.locator('#raw').click())),('overwrite previous ASCII',replace_previous),('IME open editor',ime_open),('IME selected grid',ime_selected),('IME overwrite ASCII',ime_overwrite),('pending commit and JSON roundtrip',save_reload),('undo redo',undo)]:run(name,fn)
 print('PAGE ERRORS',errs,flush=True);b.close();assert not failures and not errs,(failures,errs)
