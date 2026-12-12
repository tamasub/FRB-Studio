"""Physical keys and raw-prefix geometry; check raw data as well as view."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def load(s):page.evaluate('(s)=>{editor.setValue(s);editor.focus();editor.cm.setCursor(editor.cm.lastLine(),editor.cm.getLine(editor.cm.lastLine()).length);editor.cm.clearHistory()}',s)
 def value():return page.evaluate('editor.getValue()')
 def key(k):page.keyboard.press(k)
 def check(s,d=None):
  assert value()==s,(value(),s)
  if d is not None:assert page.evaluate('()=>FRBMarkdownCore.listInfo(editor.getValue().split("\\n")).get(editor.cm.getCursor().line)?.depth')==d
 for indent in ('  ','    ','\t'):
  raw='- dd\n- ee\n'+indent+'- EE01\n'+indent+'- ee02';load(raw);key('Enter');check(raw+'\n'+(' '* (4 if indent=='\t' else len(indent)))+'- ',1);key('Backspace');check(raw+'\n- ',0);page.keyboard.type('a');check(raw+'\n- a',0);key('Enter');key('Backspace');check(raw+'\n- a\n');page.keyboard.type('normal');check(raw+'\n- a\nnormal')
  load(raw+'\n'+indent+'-');key('Backspace');check(raw+'\n- ',0);key('Backspace');check(raw+'\n')
 print('PASS: Enter / BS / typing; 2 spaces, 4 spaces, Tab; bare marker')
 raw='- A\n  - B\n    - C\n      - ';load(raw)
 for suffix,depth in [('    - ',2),('  - ',1),('- ',0)]:key('Backspace');check(raw.rsplit('\n',1)[0]+'\n'+suffix,depth)
 key('Backspace');check(raw.rsplit('\n',1)[0]+'\n')
 print('PASS: four levels, one key per level, top exit')
 for raw,expected in [('- ee\n  - abc','- ee\n  - ab'),('normal','norma'),('    -','    '),('```text\n-','```text\n'),('- ee\n  - \u3000','- ee\n  - ')]:load(raw);key('Backspace');check(expected)
 load('- ee\n  - ');page.evaluate('editor.cm.setCursor(1,3)');key('Backspace');check('- ee\n   ')
 load('- ee\n  - ');page.evaluate("editor.setMode('source')");key('Backspace');check('- ee\n  -');page.evaluate("editor.setMode('live-preview')")
 load('- ee\n  - ');key('Backspace');check('- ee\n- ',0);key('Control+z');check('- ee\n  - ',1);key('Control+y');check('- ee\n- ',0)
 print('PASS: normal text, code, fullwidth space, prefix and source mode, undo/redo')
 for size in (13,16,20):
  page.evaluate('(size)=>{editor.cm.getWrapperElement().style.fontSize=size+"px";editor.cm.refresh()}',size)
  for indent in ('  ','    ','\t'):
   raw='- ee\n'+indent+'- EE01\n'+indent+'- ee02';load(raw);page.evaluate('editor.blur()')
   def geometry():return page.evaluate('''()=>{const cm=editor.cm,pre=editor.root.querySelectorAll('pre.frb-structured-list')[2],marker=pre.querySelector('.frb-struct-marker,.frb-list-raw-marker'),s=cm.getLine(2),at=s.indexOf('-');return {marker:marker.getBoundingClientRect().left,body:cm.charCoords({line:2,ch:at+2},'window').left,caret:cm.cursorCoords(null,'window').left,glyph:marker.textContent}}''')
   ref=geometry();assert ref['glyph']=='○'
   for ch in range(len(indent)+3):
    page.evaluate('(ch)=>{editor.focus();editor.cm.setCursor(2,ch)}',ch);g=geometry();assert g['glyph'].startswith('-') and abs(g['marker']-ref['marker'])<1 and abs(g['body']-ref['body'])<1,(size,indent,ch,ref,g)
    if ch==len(indent):assert abs(g['caret']-g['marker'])<1,(size,indent,ch,g)
    assert value()==raw
   # Reach the marker from the body using real arrow keys, then click its left edge.
   page.evaluate('(ch)=>{editor.focus();editor.cm.setCursor(2,ch)}',len(indent)+2)
   key('ArrowLeft');key('ArrowLeft');g=geometry();assert abs(g['marker']-ref['marker'])<1 and abs(g['caret']-g['marker'])<1,(indent,g)
   point=page.evaluate("()=>{const r=editor.root.querySelectorAll('pre.frb-structured-list')[2].querySelector('.frb-list-raw-marker').getBoundingClientRect();return {x:r.left+.2,y:(r.top+r.bottom)/2}}")
   page.mouse.click(point['x'],point['y']);page.wait_for_timeout(30);g=geometry();assert abs(g['marker']-ref['marker'])<1 and abs(g['body']-ref['body'])<1,(indent,g)
   page.evaluate('editor.blur()');assert geometry()['glyph']=='○'
  print(f'PASS: {size}px, all prefix positions incl. immediately before marker, 2/4/Tab')
 assert not errors,errors;b.close()
