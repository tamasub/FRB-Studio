"""Browser regression: direct scoped edits of all box-like blocks, no source-mode switch."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=browser.new_page(viewport={'width':1400,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def load(v):page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',v)
 def val():return page.evaluate('editor.getValue()')
 def undo():page.evaluate('editor.cm.undo()');page.evaluate('editor.blur()')
 def md_edit(loc,new):
  loc.click();assert loc.locator('.frb-markdown-compact').count()==1;page.keyboard.press('Control+a');page.keyboard.insert_text(new)
 def plain(loc,new,label):
  loc.click();inp=page.get_by_role('textbox',name=label,exact=True);inp.wait_for();inp.fill(new);return inp
 raw='<box>\n`inline`\n</box>\n\n<row>\n左\n<box>\n右\n</box>\n</row>\n\n<column>\n上\n<box>\n下\n</box>\n</column>\n\n<fieldset>\n<legend>タイトル</legend>\n本文\n</fieldset>'
 load(raw)
 for old,new in [('`inline`','**変更**'),('左','左修正'),('右','右修正'),('上','上修正'),('下','下修正'),('本文','本文修正')]:
  target=page.locator('.frb-layout-text',has_text=old.strip('`')).first;md_edit(target,new);assert val()==raw;page.keyboard.press('Control+Enter');assert val()==raw.replace(old,new,1),(val(),old);undo();assert val()==raw
 print('PASS: Box, direct Row and Column text, nested Boxes and Fieldset one-click, exact source, undo',flush=True)
 load('<row>\n<box>\n左\n</box>\n<box>\n右\n</box>\n</row>');before=val();left=page.locator('.frb-layout-text').first;right=page.locator('.frb-layout-text').last;md_edit(left,'左変更');right.click();assert '左変更' in val();assert right.locator('.frb-markdown-compact').count()==1;page.keyboard.press('Control+a');page.keyboard.insert_text('右変更');page.keyboard.press('Control+Enter');assert val()==before.replace('左','左変更').replace('右','右変更')
 undo();assert val()==before.replace('左','左変更');undo();assert val()==before
 print('PASS: direct one-click switch between neighboring boxes, independent undo',flush=True)
 raw='<dl>\n  <dt>Context</dt>\n  <dd>目的 <strong>重要</strong></dd>\n  <dt>Other</dt>\n  <dd>不変</dd>\n</dl>'
 load(raw);inp=plain(page.locator('dt').first,'文脈','用語');assert val()==raw;inp.press('Enter');assert val()==raw.replace('Context','文脈');undo();assert val()==raw
 inp=plain(page.locator('dd').first,'目的 <strong>変更</strong>','説明');inp.press('Enter');assert val()==raw.replace('重要','変更');assert page.locator('dd strong').first.inner_text()=='変更';undo();assert val()==raw
 inp=plain(page.locator('dt').first,'取消','用語');inp.press('Escape');assert val()==raw
 inp=plain(page.locator('dd').first,'保存時確定','説明');page.evaluate('editor.commitPendingEdits()');assert val()==raw.replace('目的 <strong>重要</strong>','保存時確定')
 print('PASS: dt/dd direct edit, markup and indentation preserved, save, cancel and undo',flush=True)
 raw='<details><summary>折り畳み</summary>\n\n元の本文\n\n</details>'
 load(raw);details=page.locator('.frb-html-preview details');summary=details.locator('summary');summary.click(position={'x':5,'y':8});assert details.evaluate('e=>e.open');assert val()==raw
 inp=plain(details.locator('.frb-details-label'),'新タイトル','折り畳みのタイトル');inp.press('Enter');assert val()==raw.replace('折り畳み','新タイトル');assert details.evaluate('e=>e.open');undo();assert val()==raw and details.evaluate('e=>e.open')
 inp=plain(details.locator('.frb-details-body'),'\n本文修正\n','折り畳みの本文');assert details.evaluate('e=>e.open');inp.press('Control+Enter');assert val()==raw.replace('元の本文','本文修正');undo();assert val()==raw
 summary.click(position={'x':5,'y':8});assert not details.evaluate('e=>e.open');assert val()==raw
 print('PASS: details disclosure independent from one-click title/body editing, open state and source fidelity',flush=True)
 for raw in ['<diagram>\nA --> B\n</diagram>','```mermaid\nflowchart TD\nA --> B\n```','<box>\n<diagram>\nA --> B\n</diagram>\n</box>']:
  load(raw);diagram=page.locator('.frb-diagram-inline');diagram.wait_for();diagram.click(position={'x':2,'y':2});assert page.get_by_role('textbox',name='図の内容').count()==0 and val()==raw
  frame=page.locator('.frb-layout-widget').first;frame.hover();frame.locator(':scope > .frb-source-button').click();assert frame.count()==0
  page.evaluate('()=>{let c=editor.cm;let v=c.getValue();let n=v.indexOf("A --> B");c.replaceRange("A --> C",c.posFromIndex(n),c.posFromIndex(n+7),"+input")}');assert val()==raw.replace('A --> B','A --> C'),val();undo();assert val()==raw
 print('PASS: diagram, fenced Mermaid, nested diagram background is inert; explicit source, edit, undo',flush=True)
 load('`code`\n\n<box>\n`code`\n</box>');assert page.locator('.frb-code').first.evaluate('e=>getComputedStyle(e).getPropertyValue("--frb-inline-code-mix").trim()')=='11%';assert page.locator('.frb-md-code').first.evaluate('e=>getComputedStyle(e).getPropertyValue("--frb-inline-code-mix").trim()')=='11%'
 # both themes use the same percentage without changing fenced block colors
 page.locator('#theme').click();assert page.locator('.frb-code').first.evaluate('e=>getComputedStyle(e).getPropertyValue("--frb-inline-code-mix").trim()')=='11%'
 page.locator('#readonly').check();page.locator('.frb-layout-text').click();assert page.locator('.frb-markdown-compact').count()==0
 page.locator('#readonly').uncheck();load('<dl>\n<dt>用語</dt>\n<dd>説明</dd>\n</dl>');page.locator('#readonly').check();page.locator('dt').click();assert page.locator('.frb-inline-value-input').count()==0;page.locator('#readonly').uncheck()
 assert not errors,errors;print('PASS: shared inline-code 11% in both preview routes and themes, read-only',flush=True);browser.close()
