"""Thematic breaks: source structure, alignment, active line, code and cell preview."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':1200});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def source(s):page.evaluate('(s)=>{editor.setValue(s);editor.blur();editor.cm.scrollTo(0,0)}',s)
 def actual():return page.evaluate('editor.getValue()')
 def info(s):return page.evaluate('(s)=>[...FRBMarkdownCore.listInfo(s.split("\\n"))].map(([i,v])=>[i,v.kind,v.depth])',s)
 def geometry(line,owner):return page.evaluate('''([i,o])=>{const cm=editor.cm,ls=FRBMarkdownCore.listInfo(cm.getValue().split('\\n')),v=cm.display.view.find(v=>v.line===cm.getLineHandle(i)),el=v.text,css=getComputedStyle(el),r=el.getBoundingClientRect();return {left:r.left+parseFloat(css.paddingLeft),right:r.right-parseFloat(css.paddingRight),body:cm.charCoords({line:o,ch:ls.get(o).prefix},'window').left,background:css.backgroundImage,origin:css.backgroundOrigin,size:css.backgroundSize}}''',[line,owner])
 for prefix in ('  ','    ','\t'):
  s='- A\n'+prefix+'- B\n'+prefix*2+'- C\n\n'+prefix*3+'---\n'+prefix*2+'- D\n\n'+prefix*2+'***\n'+prefix+'- E\n\n'+prefix+'___\n- F\n\n---\n';source(s)
  assert [v for v in info(s) if v[1]=='rule']==[[4,'rule',2],[7,'rule',1],[10,'rule',0],[13,'rule',-1]],info(s)
  assert page.locator('pre.frb-rule').count()==4 and page.locator('pre.frb-nested-rule').count()==3
  for line,owner in ((4,2),(7,1),(10,0)):
   g=geometry(line,owner);assert abs(g['left']-g['body'])<1 and g['origin']=='content-box' and g['size']=='100% 1px',g
   assert g['right']>g['left'] and g['background']!='none',g
   page.evaluate('(i)=>{editor.focus();editor.cm.setCursor(i,editor.cm.getLine(i).length)}',line)
   active=geometry(line,owner);assert active['background']=='none' and abs(active['left']-g['left'])<1,active
   assert page.locator('pre.frb-rule-active .frb-syntax').inner_text() in ('---','***','___')
   page.evaluate('editor.cm.setCursor(0,3)');assert geometry(line,owner)['background']!='none'
  assert actual()==s
  page.evaluate("editor.setMode('source')");assert page.locator('pre.frb-rule').count()==0 and actual()==s
  page.evaluate("editor.setMode('live-preview')")
 print('PASS: 2/4 spaces and tabs, 3 nested levels + root, active marker and source preservation')
 s='- A\n\n  ---\n  - B\n\n    ---\n  - C\n- D\n\n---';source(s)
 assert info(s)==[[0,'item',0],[2,'rule',0],[3,'item',1],[5,'rule',1],[6,'item',1],[7,'item',0],[9,'rule',-1]],info(s)
 print('PASS: siblings after nested rules keep the correct list parent')
 s='Text\n---\n\n- A\n  ---\n\n- B\n\n        ---\n\n```text\n---\n```\n\n- C\n  - D\n    ```text\n    ---\n    ```\n\n    - - -\n\n　---\n\nabc --- def';source(s)
 data=info(s);assert [x for x in data if x[1]=='rule']==[[20,'rule',1]],data
 assert [x[0] for x in data if x[1]=='setext-underline']==[1,4],data
 assert page.locator('pre.frb-rule').count()==1 and page.locator('pre.frb-fenced').count()==6
 assert page.locator('pre.frb-indented-code').count()==1 and actual()==s
 print('PASS: Setext ambiguity, indented/fenced code, fullwidth and inline hyphens')
 s='- A\n  - B\n\n    ---\n\n  ***\n\n---';source(s)
 data=page.evaluate('''s=>{const h=FRBMarkdownCore.render(s);return [...h.querySelectorAll('.frb-md-rule')].map(e=>e.style.marginInlineStart)}''',s)
 assert data==['3.2em','1.6em',''],data
 print('PASS: shared static cell preview uses the same rule depth')
 s='A\n\n| A | B |\n| --- | --- |\n| x | y |\n\n---';source(s);assert page.locator('pre.frb-rule').count()==1 and actual()==s
 print('PASS: table separator is not a rule')
 assert not errors,errors;b.close()
