"""Live-preview markers and text must remain aligned while editing list bodies."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def load(s):page.evaluate('(s)=>{editor.setValue(s);editor.blur()}',s)
 def focus(line,ch):page.evaluate('([line,ch])=>{editor.focus();editor.cm.setCursor(line,ch)}',[line,ch])
 def geo(line):return page.evaluate("(line)=>{const cm=editor.cm,info=FRBMarkdownCore.listInfo(cm.getValue().split('\\n')).get(line),pre=editor.root.querySelectorAll('pre.frb-structured-list')[line],marker=pre.querySelector('.frb-struct-marker'),prefix=info.prefix+(/^\\[[ xX]\\](?:[ \\t]+|$)/.exec(cm.getLine(line).slice(info.prefix))?.[0].length||0);return {glyph:marker?.textContent??null,marker:marker?.getBoundingClientRect().left??null,body:cm.charCoords({line,ch:prefix},'window').left,prefix}}",line)
 for size in (13,16,20):
  page.evaluate('(size)=>{editor.cm.getWrapperElement().style.fontSize=size+"px";editor.cm.refresh()}',size)
  for indent in ('  ','    ','\t'):
   s='- aaa\n- bbb\n'+indent+'- bb01\n'+indent+'- bb02\n- ccc\n'+indent+'- cc01\n'+indent+'- cc02\n'+indent+'- '
   load(s);refs={i:geo(i) for i in range(8)}
   for i in range(8):
    ref=refs[i]
    for ch in sorted({ref['prefix'], min(ref['prefix']+1,len(s.split('\n')[i])),len(s.split('\n')[i])}):
     focus(i,ch);g=geo(i)
     assert g['glyph']=='-' and g['marker'] is not None and abs(g['marker']-ref['marker'])<1 and abs(g['body']-ref['body'])<1,(size,indent,i,ch,ref,g)
     assert page.evaluate('editor.getValue()')==s
   print(f'PASS: {size}px {indent!r} markers and body positions')
 # Mouse focus, prefix navigation, text insertion and configured symbols.
 load('- aaa\n- bbb\n  - bb01\n  - bb02\n- ccc\n  - cc01\n  - cc02\n  - ')
 ref=geo(5);point=page.evaluate("()=>editor.cm.charCoords({line:5,ch:6},'window')")
 page.mouse.click(point['left'],(point['top']+point['bottom'])/2);page.wait_for_timeout(100)
 assert page.evaluate('editor.cm.getCursor().line')==5
 assert geo(5)=={**ref,'glyph':'-'},(geo(5),ref)
 focus(5,ref['prefix']);page.keyboard.press('ArrowLeft')
 assert page.locator('pre.frb-structured-list').nth(5).locator('.frb-syntax').count()==1
 page.keyboard.press('ArrowRight');assert geo(5)=={**ref,'glyph':'-'}
 page.keyboard.insert_text('日本語');assert page.evaluate('editor.cm.getLine(5)')=='  - 日本語cc01';assert geo(5)=={**ref,'glyph':'-'}
 page.evaluate("editor.setListSymbols(['◆','◇','□'])");assert geo(5)['glyph']=='-';page.evaluate('editor.blur()');assert geo(5)['glyph']=='◇'
 page.evaluate("editor.setMode('source')");assert page.locator('.frb-struct-marker').count()==0
 page.evaluate("editor.setMode('live-preview')");assert geo(5)['glyph']=='◇'
 # Mixed real-world text and headings: click between items, then outside.
 for intro in ('フリーテスト\nこれはフリーテストです。\n　段落です。\nいいかんじです。\n\n\n', '### フリーテスト\n\n', ''):
  page.evaluate("editor.setListSymbols(['●','○','▪'])")
  raw=intro+'- aa\n- bb\n  - bb01\n  - bb02\n- cc\n- dd\n- ee\n  -'
  load(raw);offset=intro.count('\n')
  def markers():return page.locator('pre.frb-structured-list .frb-struct-marker').all_text_contents()
  expected=['●','●','○','○','●','●','●','○']
  assert markers()==expected,(intro,markers())
  for i in (3,0,5,2,7,1):
   point=page.evaluate("([line])=>{const cm=editor.cm;return cm.charCoords({line,ch:cm.getLine(line).length},'window')}",[offset+i])
   page.mouse.click(point['left'],(point['top']+point['bottom'])/2);page.wait_for_timeout(80)
   assert page.evaluate('editor.cm.getCursor().line')==offset+i
   wanted=expected.copy();wanted[i]='-';assert markers()==wanted,(intro,i,markers())
   assert page.evaluate('editor.getValue()')==raw
  page.evaluate('editor.blur()');assert markers()==expected,(intro,markers())
  print('PASS: mixed document click/focus/blur, heading='+str(intro.startswith('###'))+', prefix lines='+str(offset))
 assert not errors,errors
 print('PASS: click, prefix navigation, Japanese input, custom marker, source mode')
 b.close()
