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
 # Deliberate range selection must retain the same rendered widgets and viewport.
 # Capture immediately before drag, through mousemove and after mouseup.
 for start,end in [('H2 — 章','H5 — 詳細'),('H5 — 詳細','H2 — 章')]:
  page.evaluate('editor.blur();editor.cm.scrollTo(0,1e6)');page.wait_for_timeout(100)
  x,y=point(start,10);x2,y2=point(end,70)
  before=line(start).bounding_box()['y'];top=state()['top']
  page.evaluate('window.rangeMarks=editor._marks.slice()')
  page.mouse.move(x,y);page.mouse.down();page.mouse.move(x2,y2,steps=10);page.wait_for_timeout(100)
  assert 'H3' in state()['selected'],state()
  assert abs(line(start).bounding_box()['y']-before)<=3,(start,before,line(start).bounding_box(),state())
  page.mouse.up();page.wait_for_timeout(300)
  assert 'H3' in state()['selected'],state()
  assert abs(line(start).bounding_box()['y']-before)<=3,(start,before,line(start).bounding_box(),state())
  assert abs(state()['top']-top)<=3,(top,state())
  assert page.evaluate('rangeMarks.length===editor._marks.length && rangeMarks.every((m,i)=>m===editor._marks[i])'), 'range selection rebuilt widgets'
  assert page.evaluate('editor.getValue()')==raw
 print('PASS: forward/reverse real drag selection, stable widgets and viewport before/after release',flush=True)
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
 # Actual reported document: right-click on/near the final "- aaa" line.
 explorer=json.loads((sample.parent/'FRB_Forger_JSON_Explorer.json').read_text(encoding='utf8'))['body']
 page.evaluate("v=>{editor.setValue(v);editor.cm.setCursor(0,0);editor.focus();editor.cm.scrollTo(0,1e6)}",explorer);page.wait_for_timeout(250)
 last=line('aaa');assert last.count()==1;page.evaluate('editor.cm.setOption("viewportMargin",Infinity)');page.wait_for_timeout(250);page.evaluate('editor.cm.scrollTo(0,1e6)');page.wait_for_timeout(250);last.scroll_into_view_if_needed();page.wait_for_timeout(150)
 for offset in [40,75,160,330]:
  r=last.bounding_box();before=state();assert page.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest(".CodeMirror-code")',[r['x']+offset,r['y']+r['height']/2]),(r,before);page.mouse.click(r['x']+offset,r['y']+r['height']/2,button='right');page.wait_for_timeout(160)
  assert page.locator('.frb-popup-main').is_visible(),(offset,state());after=state();assert abs(after['top']-before['top'])<=2 and after['cursor']==before['cursor'],(before,after)
  assert abs(last.bounding_box()['y']-r['y'])<=2 and page.evaluate('editor.getValue()')==explorer
  page.keyboard.press('Escape');assert not page.locator('.frb-popup-main').count()
 # Insertion is applied to the captured right-click target, not the old caret.
 r=last.bounding_box();page.mouse.click(r['x']+330,r['y']+r['height']/2,button='right');page.get_by_role('menuitem',name='装飾・注記',exact=True).click();page.get_by_role('menuitem',name='太字',exact=True).click()
 assert page.evaluate('editor.getValue()')==explorer+'**文字**';page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==explorer
 print('PASS: actual JSON Explorer bottom right-click at 4 offsets, stationary menu, insertion target and Undo',flush=True)
 assert not errors,errors;b.close()
