"""Forger click gestures: blank space, rapid clicks, jitter, actual selections, scrollbars."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script>')+'</script>',html)
sample=base.parents[2]/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json'
raw=json.loads(sample.read_text(encoding='utf8'))['body']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1300,'height':850});page.set_default_timeout(4000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 page.evaluate('v=>{editor.setValue(v);editor.blur();editor.cm.scrollTo(0,1e6)}',raw);page.wait_for_timeout(250)
 def line(label):return page.locator('.CodeMirror pre.CodeMirror-line').filter(has_text=label).first
 def point(label,offset=330):
  r=line(label).bounding_box();assert r;return r['x']+offset,r['y']+r['height']/2
 def index(label):return next(i for i,s in enumerate(raw.splitlines()) if label in s)
 def state():return page.evaluate('()=>({cursor:editor.cm.getCursor(),selected:editor.cm.getSelection(),top:editor.cm.getScrollInfo().top,gesture:!!editor._textGesture})')
 for label in ['H2 — 章','H3 — 節','H4 — 項目','H5 — 詳細']*3:
  x,y=point(label);before=line(label).bounding_box()['y']
  # Two quick clicks at different horizontal coordinates but same end-of-line.
  for dx in [0,35,70]:
   page.mouse.move(x+dx,y);page.mouse.down();page.mouse.move(x+dx+1,y+1);page.mouse.up();page.wait_for_timeout(35)
   st=state();assert not st['selected'] and st['cursor']['line']==index(label), (label,st)
  page.wait_for_timeout(60);assert abs(line(label).bounding_box()['y']-before)<=3,(label,before,line(label).bounding_box())
  assert not state()['gesture']
 assert page.evaluate('editor.getValue()')==raw
 print('PASS: 36 rapid blank-space clicks with mouse jitter; no range, no vertical jump, original unchanged',flush=True)
 # Deliberate drag across multiple lines still selects text.
 x,y=point('H2 — 章',8);x2,y2=point('H4 — 項目',100)
 page.mouse.move(x,y);page.mouse.down();page.mouse.move(x2,y2,steps=12);page.mouse.up();page.wait_for_timeout(80)
 assert 'H3' in state()['selected'],state()
 # Subsequent plain click must collapse an existing selection.
 x,y=point('H5 — 詳細');page.mouse.click(x,y);page.wait_for_timeout(100);assert not state()['selected'] and state()['cursor']['line']==index('H5 — 詳細'),state()
 print('PASS: deliberate drag preserved; ordinary click collapses prior range',flush=True)
 # A deliberate double click on real text must still select a word.
 page.evaluate("()=>{editor.setValue('alpha beta gamma\\nsecond line\\nthird line');editor.blur();editor.cm.scrollTo(0,0)}");page.wait_for_timeout(100)
 r=page.locator('.CodeMirror pre.CodeMirror-line').filter(has_text='alpha beta gamma').first.bounding_box();page.mouse.dblclick(r['x']+20,r['y']+r['height']/2);page.wait_for_timeout(70);assert state()['selected']=='alpha',state()
 page.keyboard.press('ArrowRight');assert not state()['selected'];page.keyboard.press('Shift+ArrowRight');assert state()['selected']
 print('PASS: word double-click and keyboard selection preserved',flush=True)
 # Footer/layout regression now uses the actual Generic Editor host in
 # generic_editor/tests/forger_fixed_footer_20261204_smoke.py (R6 supersedes R5).
 assert not errors,errors;b.close()
