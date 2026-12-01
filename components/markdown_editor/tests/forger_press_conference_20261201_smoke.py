"""Geometry, painted selection, and diagram edit contract (real bundle if installed)."""
from pathlib import Path
from io import BytesIO
from playwright.sync_api import sync_playwright
from PIL import Image
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
real=(base/'../../wwwroot/js/lib/mermaid/mermaid.min.js').exists()
external=os.environ.get('FRB_TEST_MERMAID') # optional local real test library, not an app dependency
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
# A deterministic SVG adapter double is only used when the upstream bundle was omitted.
# It checks editor integration, not the actual Mermaid parser or drawing engine.
mock=r'''window.mermaid={initialize(){},async render(id,raw){
 await new Promise(r=>setTimeout(r,raw.includes('遅延')?350:25));
 if(raw.includes('INVALID'))throw Error('invalid');
 const nodes=[...raw.matchAll(/([A-Za-z][\w-]*)\[([^\]]+)\]/g)];
 const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return {svg:'<svg xmlns="http://www.w3.org/2000/svg" id="'+id+'" width="400" height="100" viewBox="0 0 400 100">'+nodes.map((n,i)=>'<g class="node" id="flowchart-'+n[1]+'-'+i+'" transform="translate('+(20+125*i)+',20)"><rect width="110" height="50" fill="#eee" stroke="#999"/><text x="55" y="30" text-anchor="middle">'+escape(n[2])+'</text></g>').join('')+'</svg>'};
 }};'''
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=browser.new_page(viewport={'width':900,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 if not real:page.add_script_tag(content=Path(external).read_text(encoding='utf8') if external else mock)
 def load(v):page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',v)
 def val():return page.evaluate('editor.getValue()')
 def same(a,b,keys=('width','height'),tol=1):
  for k in keys:assert abs(a[k]-b[k])<=tol,(k,a,b)
 raw='<details open><summary>JSONサンプル（初期状態：開）</summary>\n\n```json\n{\n  "name": "FRB ちょい掘り！",\n  "purpose": "データ探索の敷居を最小化する",\n  "read_only": true\n}\n```\n\n</details>\n\n後続の文章'
 load(raw);frame=page.locator('.frb-html-preview');body=frame.locator('.frb-detail-code');following=page.locator('.CodeMirror-line',has_text='後続の文章').last;orig=frame.bounding_box();origbody=body.bounding_box();follow=following.bounding_box();body.click();inp=body.locator('textarea');assert inp.count()==1;same(orig,frame.bounding_box());same(origbody,body.bounding_box(),('x','y','width','height'));same(follow,following.bounding_box(),('y',));assert inp.evaluate('e=>e.scrollHeight>=e.clientHeight');inp.fill('{"updated": true}');same(orig,frame.bounding_box());inp.press('Escape');assert val()==raw;same(orig,frame.bounding_box());body.click();inp.fill('{"updated": true}');inp.press('Control+Enter');assert val()==raw.replace('\n\n```json\n{\n  "name": "FRB ちょい掘り！",\n  "purpose": "データ探索の敷居を最小化する",\n  "read_only": true\n}\n```\n\n','\n\n```json\n{"updated": true}\n```\n\n');page.evaluate('editor.cm.undo()');assert val()==raw
 load('<details><summary>クリックして設計思想を表示（初期状態：閉）</summary>\n本文\n</details>');orig=frame.bounding_box();frame.locator('.frb-details-label').click();same(orig,frame.bounding_box());page.keyboard.press('Escape');same(orig,frame.bounding_box());assert not frame.locator('details').evaluate('e=>e.open')
 print('PASS: details body/title frame width and height, following line, scroll, cancel and exact commit/undo',flush=True)
 raw='<dl>\n  <dt>Context</dt>\n  <dd>目的・背景・方針を含む文脈</dd>\n  <dt>Restrictions</dt>\n  <dd>守るべき境界と制約</dd>\n</dl>'
 load(raw);orig=frame.bounding_box();for_targets=frame.locator('dt,dd')
 for i in range(for_targets.count()):
  loc=for_targets.nth(i);before=loc.bounding_box();loc.click();same(orig,frame.bounding_box());same(before,loc.bounding_box());page.keyboard.press('Escape');same(orig,frame.bounding_box());assert val()==raw
 frame.locator('dd').first.click();inp=frame.locator('input');inp.fill('変更した説明');inp.press('Enter');assert val()==raw.replace('目的・背景・方針を含む文脈','変更した説明');page.evaluate('editor.cm.undo()');assert val()==raw
 print('PASS: dt/dd geometry and exact source/undo',flush=True)
 # Verify painted pixels, not only a non-empty CodeMirror selection.
 for theme in ['light','dark']:
  page.evaluate('t=>editor.setTheme(t)',theme);load(raw);frame.hover();page.locator('.frb-block-edit').click();coords=page.evaluate("()=>[editor.cm.charCoords({line:1,ch:2},'window'),editor.cm.charCoords({line:1,ch:6},'window')]");a,b=coords
  x=round(a['left']+2);y=round(a['top']+2);before=Image.open(BytesIO(page.screenshot())).getpixel((x,y))[:3]
  page.mouse.move(a['left']+1,(a['top']+a['bottom'])/2);page.mouse.down();page.mouse.move(b['left']+1,(b['top']+b['bottom'])/2,steps=8);page.mouse.up();assert page.evaluate('editor.cm.getSelection()')=='<dt>'
  after=Image.open(BytesIO(page.screenshot())).getpixel((x,y))[:3];assert sum(abs(c-d) for c,d in zip(before,after))>=35,(theme,before,after)
  assert page.locator('.CodeMirror-selected').first.evaluate('e=>getComputedStyle(e.parentElement).zIndex')=='4'
  page.evaluate('editor.setMode("source");editor.cm.setSelection({line:1,ch:2},{line:1,ch:6})');assert page.locator('.CodeMirror-selected').count()>0
  page.evaluate('editor.setMode("live-preview");editor.blur()');frame.locator('dd').first.click();native=frame.locator('input');native.select_text();assert native.evaluate("e=>getComputedStyle(e,'::selection').backgroundColor") not in ['rgba(0, 0, 0, 0)','transparent'];native.press('Escape')
 print('PASS: visible painted selection over source backgrounds (light/dark), whole source and native field selection',flush=True)
 page.evaluate('editor.setTheme("light")');raw='```mermaid\nflowchart LR\n  A[文書] --> B[構造化]\n  B --> C[業務システム]\n```';load(raw);diagram=page.locator('.frb-diagram-inline');svg=diagram.locator('.frb-layout-diagram[data-state=ready]');svg.wait_for(timeout=30000)
 groups=svg.locator('g.node');assert groups.count()==3
 groups.filter(has_text='文書').click();inp=diagram.get_by_role('textbox',name='ノード名');inp.wait_for();inp.fill('入力文書');assert val()==raw;inp.press('Enter');assert val()==raw.replace('A[文書]','A[入力文書]');svg.locator('g.node').filter(has_text='入力文書').wait_for(timeout=30000);page.evaluate('editor.cm.undo()');assert val()==raw;svg.locator('g.node').filter(has_text='文書').wait_for(timeout=30000)
 svg.locator('g.node').filter(has_text='文書').click();inp.fill('取消');inp.press('Escape');assert val()==raw;svg.locator('g.node').filter(has_text='文書').wait_for();svg.locator('g.node').filter(has_text='文書').click();inp.fill('A[不正]');inp.press('Enter');assert inp.get_attribute('aria-invalid')=='true' and val()==raw;inp.press('Escape')
 # The background enters definition editing, not the node label overlay.
 diagram.click(position={'x':2,'y':2});inp=diagram.get_by_role('textbox',name='図の内容');inp.wait_for();inp.fill('flowchart LR\n  A[編集中] --> B[構造化]\n  B --> C[業務システム]');svg.locator('g.node').filter(has_text='編集中').wait_for(timeout=30000);assert val()==raw
 inp.fill('INVALID $$$');page.locator('.frb-diagram-draft-status').wait_for(timeout=30000);assert svg.locator('g.node').filter(has_text='編集中').count()==1;assert val()==raw
 inp.fill('flowchart LR\n  A[最終] --> B[構造化]\n  B --> C[業務システム]');svg.locator('g.node').filter(has_text='最終').wait_for(timeout=30000);inp.press('Escape');svg.locator('g.node').filter(has_text='文書').wait_for(timeout=30000);assert val()==raw
 diagram.click(position={'x':2,'y':2});inp.fill('flowchart LR\n  A[保存] --> B[構造化]\n  B --> C[業務システム]');page.evaluate('editor.commitPendingEdits()');assert val()==raw.replace('文書','保存');svg.locator('g.node').filter(has_text='保存').wait_for(timeout=30000)
 print('PASS: visual node label edit, exact source, cancel, invalid label; live draft, error retention, cancel, save ('+('actual Mermaid' if real or external else 'SVG adapter double, no installed Mermaid bundle')+')',flush=True)
 assert not errors,errors;browser.close()
