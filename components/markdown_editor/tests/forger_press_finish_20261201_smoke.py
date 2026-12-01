"""Forger compact showcase: exact code body, hover controls, tags and real SVG label edit."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
root=base.parents[2]
html=(base/'experiment.html').read_text(encoding='utf8')
js=(base.parent/'generic_editor/editor.js').read_text(encoding='utf8')
catalog=re.search(r'const forgerProperties=Object.freeze\((\[.*?\])\);',js,re.S)[1]
html=re.sub(r'propertyDefinitions:\[\{key:"title".*?\}\]', 'propertyDefinitions:'+catalog,html,count=1)
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
real=(base/'../../wwwroot/js/lib/mermaid/mermaid.min.js').exists()
external=os.environ.get('FRB_TEST_MERMAID')
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':820,'height':1000});page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 # Use the actual host CSS and its 13px document-body font. Keep the experiment harness and force a narrow document width.
 page.add_style_tag(content=(base.parent/'generic_editor/editor.css').read_text(encoding='utf8')+'\nsection.layout{display:block!important} section.layout>.panel:last-child{display:none} #editor{height:690px!important} #editor > .frb-markdown-editor > .CodeMirror{font-size:13px!important}')
 if not real and external:page.add_script_tag(content=Path(external).read_text(encoding='utf8'))
 def load(v):page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',v)
 def val():return page.evaluate('editor.getValue()')
 def same(a,b,keys=('x','y','width','height'),tol=1):
  for k in keys:assert abs(a[k]-b[k])<=tol,(k,a,b)
 def opacity(loc):return loc.evaluate('e=>getComputedStyle(e).opacity')
 showcase=json.loads((root/'FRB_Launch/examples/forge/FRB_Forger_Markdown_Showcase.json').read_text(encoding='utf8'))['body']
 # Exact sample from Forger, isolate the relevant blocks to test positions reliably.
 details=re.findall(r'<details(?: open)?><summary>[^\n]*</summary>\n.*?\n</details>',showcase,re.S);assert len(details)>=2
 raw='\n\n'.join(details)+'\n\n後続の文章';load(raw)
 closed=page.locator('.frb-html-preview').first;opened=page.locator('.frb-html-preview').nth(1);code=opened.locator('.frb-detail-code');orig=opened.bounding_box();origcode=code.bounding_box();original_code=code.inner_text();assert '```' not in original_code
 code.click();inp=code.locator('textarea');assert inp.input_value()==original_code;assert '```' not in inp.input_value();same(orig,opened.bounding_box());same(origcode,code.bounding_box());inp.fill(original_code.replace('true','false'));same(orig,opened.bounding_box());inp.press('Control+Enter');assert val()==raw.replace('"read_only": true','"read_only": false');assert '```json' in val();page.evaluate('editor.cm.undo()');assert val()==raw
 closed.locator('.frb-details-label').click();inp=closed.locator('input');assert not closed.locator('details').evaluate('e=>e.open');inp.press('Escape');assert val()==raw
 print('PASS: exact Showcase details JSON, code-only edit, source fences retained, no geometry change at 13px',flush=True)
 # Existing source icons hover only, independent per top-level source object. No size change.
 load('<box>\nBox content\n</box>\n\n<dl>\n<dt>Context</dt>\n<dd>説明</dd>\n</dl>\n\noutside');a=page.locator('.frb-layout-widget');d=page.locator('.frb-html-preview');ba=a.bounding_box();bd=d.bounding_box();page.mouse.move(2,2);page.wait_for_timeout(160);assert opacity(a.locator('button'))=='0' and opacity(d.locator('button'))=='0'
 a.hover();page.wait_for_timeout(160);assert opacity(a.locator('button'))=='1' and opacity(d.locator('button'))=='0';assert a.evaluate('e=>getComputedStyle(e).outlineStyle')=='solid';same(ba,a.bounding_box());same(bd,d.bounding_box())
 d.hover();page.wait_for_timeout(160);assert opacity(a.locator('button'))=='0' and opacity(d.locator('button'))=='1';assert d.evaluate('e=>getComputedStyle(e).outlineStyle')=='solid';same(bd,d.bounding_box());d.locator('button').click();assert '<dl>' in val();assert d.count()==0
 print('PASS: local hover outline, hidden source buttons, no reflow, source click',flush=True)
 tags='---\ntitle: Showcase\ntags: ["FRB", "Forger", "Markdown"]\n---\n\n本文';load(tags)
 for theme in ['light','dark']:
  page.evaluate('t=>editor.setTheme(t)',theme);chip=page.locator('.frb-doc-tag').first;page.mouse.move(2,2);page.wait_for_timeout(160);bg=chip.evaluate('e=>getComputedStyle(e).backgroundColor');r=chip.bounding_box();chip.hover();page.wait_for_function("bg=>getComputedStyle(document.querySelector('.frb-doc-tag')).backgroundColor!==bg",arg=bg);page.wait_for_timeout(200);hover=chip.evaluate('e=>getComputedStyle(e).backgroundColor');assert bg!=hover and bg!='rgba(0, 0, 0, 0)',(theme,bg,hover);same(r,chip.bounding_box());assert chip.evaluate('e=>getComputedStyle(e).borderRadius')=='999px';assert val()==tags
 print('PASS: rounded property tag backgrounds and hover change in light/dark',flush=True)
 if real or external:
  page.evaluate('editor.setTheme("light")');diagrams=re.findall(r'```mermaid\n.*?\n```|<diagram>\n.*?\n</diagram>',showcase,re.S);assert len(diagrams)>=2
  raw='\n\n'.join(diagrams[:2]);load(raw);page.wait_for_function("document.querySelectorAll('.frb-layout-diagram[data-state=ready]').length===2",timeout=30000)
  for i,label in enumerate(['文書','共通データ']):
   diagram=page.locator('.frb-diagram-inline').nth(i);node=diagram.locator('g.node').filter(has_text=label);node.wait_for();before=node.bounding_box();node.click();inp=diagram.get_by_role('textbox',name='ノード名');inp.wait_for();assert inp.input_value()==label;assert diagram.get_by_role('textbox',name='図の内容').count()==0;same(before,node.bounding_box());ib=inp.bounding_box();assert ib['width']<=before['width'] and ib['height']<=before['height'];inp.fill(label+'変更');inp.press('Enter');assert val()==raw.replace('['+label+']','['+label+'変更]');page.evaluate('editor.cm.undo()');assert val()==raw;diagram.locator('g.node').filter(has_text=label).wait_for()
  print('PASS: both actual Showcase diagrams, real SVG node click/commit/undo, unchanged node bounds',flush=True)
 else:print('SKIP: actual Mermaid bundle not installed; run with FRB_TEST_MERMAID or installed asset',flush=True)
 assert not errors,errors;b.close()
