"""Hover copy controls preserve exact canonical Markdown and native edit geometry."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script>')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1150,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copied=s}}})")
 def load(raw):
  page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',raw)
 def copy(btn,source,raw):
  before=page.evaluate('editor.cm.historySize()');btn.click();page.wait_for_function('s=>window.copied===s',arg=source);assert page.evaluate('editor.getValue()')==raw;assert page.evaluate('editor.cm.historySize()')==before
 source='```bat\npy -3.15 --version\n    indented\n```';raw='前の文章\n\n'+source+'\n\n後ろの文章';load(raw)
 lines=page.locator('pre.frb-fenced');assert lines.count()==4
 assert lines.first.evaluate('e=>getComputedStyle(e).borderTopLeftRadius')=='7px';assert lines.last.evaluate('e=>getComputedStyle(e).borderBottomLeftRadius')=='7px'
 assert lines.first.locator('.frb-fence-controls').evaluate('e=>getComputedStyle(e).opacity')=='0'
 lines.nth(2).hover();controls=page.locator('pre.frb-fence-controls-visible > .frb-fence-controls');assert controls.count()==1
 copy(controls.locator('.frb-source-copy'),source,raw)
 controls.locator('.frb-source-button').click();assert page.evaluate('editor.cm.hasFocus() && editor.cm.getCursor().line===2');assert page.locator('.frb-fence .frb-syntax').count()==2
 assert page.evaluate('editor.getValue()')==raw
 page.evaluate('editor.setMode("source")');assert not page.locator('.frb-fence-controls').count()
 print('PASS native code hover/copy/source, rounded corners, source mode isolation',flush=True)
 for source in ['<div align="center">\n<h1>Test</h1>\n</div>','<box>\n本文\n</box>','| A | B |\n| --- | --- |\n| 01 | test |','```frb-table\n{"version":1,"rows":[["A"],["B"]],"align":["left"]}\n```','![画像](https://example.invalid/img.png)']:
  raw='前の文章\n\n'+source+'\n\n後ろの文章';load(raw);frame=page.locator('.frb-source-object').first;frame.wait_for();frame.hover();btn=frame.locator(':scope > .frb-source-copy');assert btn.count()==1,source
  if '画像' in source: page.wait_for_timeout(150)
  rect=frame.bounding_box();copy(btn,source,raw);assert all(abs(frame.bounding_box()[k]-rect[k])<1.2 for k in ('x','y','width','height')),source
  print('PASS shared raw copy: '+source.splitlines()[0],flush=True)
 # Exercise the non-secure-context fallback with a mocked OS clipboard bridge.
 page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=command=>{if(command!=='copy')return false;window.copied=document.activeElement.value;return true}")
 source='~~~text\n空白  \n    indented\n~~~';raw='前\n\n'+source+'\n\n後';load(raw);page.locator('pre.frb-fenced').nth(1).hover();copy(page.locator('pre.frb-fence-controls-visible .frb-source-copy'),source,raw)
 print('PASS clipboard fallback and tilde fence, whitespace preserved',flush=True)
 assert not errors,errors;b.close()
