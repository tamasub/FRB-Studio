"""Shared UI: property definitions, tags, fold, date/enum, snippet context, theme."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
# Use the actual Forger catalog, rather than duplicating the property list.
js=(base.parent/'generic_editor/editor.js').read_text(encoding='utf8')
catalog=re.search(r'const forgerProperties=Object.freeze\((\[.*?\])\);',js,re.S)[1]
html=re.sub(r'propertyDefinitions:\[\{key:"title".*?\}\]', 'propertyDefinitions:'+catalog,html,count=1)
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':1000});page.set_default_timeout(4000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def val():return page.evaluate('editor.getValue()')
 def row(k):return page.locator('.frb-doc-property').filter(has=page.locator('.frb-doc-property-key').get_by_text(k,exact=True))
 def edit(k):row(k).locator('.frb-doc-property-value').click();return row(k).locator('.frb-doc-property-input')
 def load(text):page.evaluate('(s)=>{editor.setValue(s);editor.blur()}',text)
 original='---\ntitle: Test\ntags: ["AI", "FRB"]\ncreated_at: 2026-11-30\nupdated_at: "2026-11-29"\ntype: idea\npublished: false\nunknown: keep # comment\n---\n\n本文\n';load(original)
 assert row('tags').locator('.frb-doc-tag').count()==2
 # Type icon and calendar affordance are visible without entering edit mode.
 for name in ['title','tags','created_at','updated_at','type','published','unknown']:
  assert row(name).locator('.frb-doc-property-key svg').count()==1
 date=row('created_at');cal=date.get_by_role('button',name='created_at のカレンダー');value=date.locator('.frb-doc-date-text');assert cal.bounding_box()['x']+cal.bounding_box()['width']<=value.bounding_box()['x']
 # Verify a trusted click invokes the native picker API; the OS popup itself is Qt-specific.
 page.evaluate("()=>{window.pickerCalls=0;HTMLInputElement.prototype.showPicker=function(){window.pickerCalls++;}}")
 cal.click();date_input=date.locator('input[type=date]');assert date_input.count()==1 and page.evaluate('pickerCalls')==1;assert date_input.bounding_box()['width']<=150
 assert date_input.evaluate("e=>parseFloat(getComputedStyle(e).paddingLeft)")>=20;date_input.press('Escape');assert val()==original
 check=row('published').get_by_role('checkbox',name='published');assert not check.is_checked();check.check();assert val()==original.replace('published: false','published: true');page.evaluate('editor.cm.undo()');assert val()==original and not check.is_checked()
 page.locator('#readonly').check();assert check.is_disabled() and cal.is_disabled();page.locator('#readonly').uncheck();assert val()==original
 print('PASS: property type icons, left calendar button, native picker invocation, checkbox undo and read-only',flush=True)
 before_tags=row('tags').locator('.frb-doc-tag').evaluate_all('es=>es.map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})');before_row=row('tags').bounding_box();inp=edit('tags');assert row('tags').locator('.frb-doc-tag').count()==2;assert before_tags==row('tags').locator('.frb-doc-tag').evaluate_all('es=>es.map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})');assert before_row==row('tags').bounding_box();box=inp.bounding_box();assert all(box['x']>=x+w-0.5 or box['y']>=y+h-0.5 for x,y,w,h in before_tags), (box,before_tags);inp.fill('JSON');page.keyboard.press('Enter');assert '"JSON"' in val();edit('tags').fill('JSON');page.keyboard.press('Enter');assert row('tags').locator('.frb-doc-tag').count()==3
 row('tags').get_by_role('button',name='JSON を削除').click();assert '"JSON"' not in val()
 edit('created_at').fill('2026-12-01');page.keyboard.press('Enter');assert 'created_at: 2026-12-01' in val()
 edit('updated_at').press('Enter');assert 'updated_at: "2026-11-29"' in val()
 edit('type').select_option('tech');page.keyboard.press('Enter');assert 'type: "tech"' in val()
 row('published').get_by_role('checkbox',name='published').check();assert 'published: true' in val();assert 'unknown: keep # comment' in val()
 saved=val();head=page.get_by_role('button',name='プロパティの折り畳み');head.click();assert head.get_attribute('aria-expanded')=='false';assert not row('tags').is_visible();assert val()==saved
 page.evaluate('editor.focus()');assert head.get_attribute('aria-expanded')=='false';head.click();assert row('tags').is_visible();assert val()==saved
 load('---\ntitle: Test\ntags:\n  - AI\n  - FRB\nunknown: keep\n---\n本文');assert row('tags').locator('.frb-doc-tag').count()==2;edit('tags').fill('JSON');page.keyboard.press('Enter');assert 'tags: ["AI","FRB","JSON"]' in val() and 'unknown: keep' in val();
 print('PASS: actual Forger catalog, tag add/deduplicate/remove, date, enum, boolean, fold and unknown YAML fidelity',flush=True)
 page.get_by_role('button',name='プロパティを追加').click();page.locator('.frb-kex-popup').get_by_role('button',name='description',exact=True).click();assert 'description: ""' in val()
 page.locator('#theme').click();assert page.locator('.frb-markdown-editor').first.get_attribute('data-theme')=='dark';assert page.locator('.CodeMirror').first.evaluate('e=>getComputedStyle(e).backgroundColor')!='rgb(255, 255, 255)'
 print('PASS: add optional property and dark editor',flush=True)
 load('本文\n\n');page.evaluate('()=>{editor.cm.setCursor(2,0);editor.focus()}');page.keyboard.press('/');page.locator('.frb-popup-item').filter(has_text='装飾・注記').click();page.locator('.frb-popup-submenu').get_by_role('menuitem',name='Warn',exact=True).click();assert ':::note warn\n本文\n:::' in val();assert page.evaluate('editor.cm.getSelection()')=='本文'
 load('plain text');page.evaluate('()=>{editor.focus();editor.cm.setSelection({line:0,ch:0},{line:0,ch:5})}');line=page.locator('.CodeMirror-line').first;line.click(button='right');page.get_by_role('menuitem',name='装飾・注記',exact=True).click();page.get_by_role('menuitem',name='太字',exact=True).click();assert val()=='**plain** text',val()
 load('| 項目 | 値 |\n| --- | --- |\n| one | two |');page.locator('.frb-grid-table td').first.dblclick();cell=page.locator('.frb-grid-edit-overlay .CodeMirror').first;bars=cell.evaluate("e=>({v:getComputedStyle(e.querySelector('.CodeMirror-vscrollbar')).display,h:getComputedStyle(e.querySelector('.CodeMirror-hscrollbar')).display,native:getComputedStyle(e.querySelector('.CodeMirror-scroll')).scrollbarWidth})");assert bars['native']=='none' and bars['v']=='none' and bars['h']=='none',bars;page.keyboard.press('Escape');
 # Clipboard API success and denied fallback (actual OS clipboard is Qt-specific).
 load('plain text');page.evaluate("()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:()=>Promise.resolve('貼り付け成功')}});editor.focus();editor.cm.setSelection({line:0,ch:0},{line:0,ch:5})}");page.locator('.CodeMirror-line').first.click(button='right');page.get_by_role('menuitem',name='貼り付け').click();page.wait_for_function("editor.getValue()==='貼り付け成功 text'")
 page.evaluate("()=>{navigator.clipboard.readText=()=>Promise.reject(Error('denied'));editor.focus();editor.cm.setCursor(0,0)}");page.locator('.CodeMirror-line').first.click(button='right');with_dialog=[];page.once('dialog',lambda d:(with_dialog.append(d.message),d.accept()));page.get_by_role('menuitem',name='貼り付け').click();assert with_dialog and 'Ctrl+V' in with_dialog[0]
 print('PASS: tag chips remain visible and stationary; context paste selection and denied fallback',flush=True)
 # Theme routing without the external Mermaid bundle (not shipped in this ZIP).
 page.evaluate("""()=>{window.mermaid={theme:'',initialize(c){this.theme=c.theme;window.mermaidConfig=c},async render(id){return {svg:`<svg xmlns="http://www.w3.org/2000/svg" id="${id}" data-palette="${this.theme}" width="100" height="30"><rect width="100" height="30"/></svg>`}}};editor.setTheme('light')}""");load('```mermaid\nflowchart TD\nA-->B\n```')
 page.locator('.frb-layout-diagram svg[data-palette=neutral]').wait_for();raw=val();page.evaluate("editor.setTheme('dark')");page.locator('.frb-layout-diagram svg[data-palette=dark]').wait_for();assert val()==raw and page.evaluate("mermaidConfig.securityLevel==='strict'");assert page.locator('.frb-layout-diagram svg').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgba(0, 0, 0, 0)';page.evaluate("editor.setTheme('light')");page.locator('.frb-layout-diagram svg[data-palette=neutral]').wait_for();assert val()==raw
 print('PASS: Mermaid theme selection and redraw, strict config and transparent canvas (stub renderer)',flush=True)
 assert not errors,errors;print('PASS: compact / cascade, placeholder selection, right-click wrap, no page errors',flush=True);b.close()
