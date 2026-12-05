"""Composite widgets must not reveal source when their border or nearby line is clicked."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script>')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1250,'height':950});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 for source in ['<dl>\n<dt>用語</dt>\n<dd>説明</dd>\n</dl>','<details open><summary>概要</summary>\n\n本文\n\n</details>','<box>\n本文\n</box>','<row>\n<box>\n左\n</box>\n<box>\n右\n</box>\n</row>','<column>\n本文\n</column>','<fieldset>\n<legend>制約</legend>\n本文\n</fieldset>','<diagram>\nA --> B\n</diagram>','```mermaid\nA --> B\n```']:
  raw='前の文章\n\n'+source+'\n\n後ろの文章'
  page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',raw)
  frame=page.locator('.frb-source-object').first;frame.wait_for();rect=frame.bounding_box()
  for x in (rect['x']+2,rect['x']+rect['width']-2):
   page.mouse.click(x,rect['y']+rect['height']/2)
   assert frame.count()==1,source
   assert page.evaluate('editor.getValue()')==raw
  # Simulate cursor placement on the block boundary by CodeMirror's outer line.
  page.evaluate('()=>{editor.cm.focus();editor.cm.setCursor(2,0)}');assert frame.count()==1,source
  frame.hover();rect=frame.bounding_box();before=page.evaluate('()=>[editor.cm.getScrollInfo().top,editor.cm.heightAtLine(editor.cm.lastLine(),"local"),editor.cm.historySize()]');frame.locator(':scope > .frb-source-button').click();assert frame.count()==1,source
  inp=frame.locator(':scope > .frb-bounded-source-input');assert inp.input_value()==source
  def same(a,b):assert all(abs(a[k]-b[k])<1.2 for k in ('x','y','width','height')),(source,a,b)
  def stable():
   now=page.evaluate('()=>[editor.cm.getScrollInfo().top,editor.cm.heightAtLine(editor.cm.lastLine(),"local"),editor.cm.historySize()]');assert abs(now[0]-before[0])<1.2 and abs(now[1]-before[1])<1.2 and now[2]==before[2],(source,before,now)
  same(rect,frame.bounding_box());stable()
  expand=frame.locator(':scope > .frb-source-expand');overflow=inp.evaluate('e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1');assert expand.is_visible()==overflow
  if overflow:
   expand.click();assert expand.get_attribute('aria-expanded')=='true';assert frame.bounding_box()['height']>=rect['height'];expand.click();same(rect,frame.bounding_box());stable()
  inp.press('Escape');same(rect,frame.bounding_box());stable();assert page.evaluate('editor.getValue()')==raw
  frame.hover();frame.locator(':scope > .frb-source-button').click();inp.fill(source.replace('本文','変更本文') if '本文' in source else source+'\n追加');inp.press('Control+Enter');assert page.evaluate('editor.getValue()')!=raw
  page.evaluate('editor.cm.undo()');assert page.evaluate('editor.getValue()')==raw
  assert frame.count()==1,source
  print('PASS: bounded source / exact geometry / expansion / Escape / commit / Undo: '+source.splitlines()[0],flush=True)
 assert not errors,errors;b.close()
