"""Chromium: host-defined properties, stable geometry, focus commit and unchanged YAML."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':1000});page.set_default_timeout(3000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 original='---\n# keep this\ntitle: old\ncount: 3\npublished: false\ntopics: ["ai", "json"]\ncomplex: |\n  hello\ncommented: keep # comment\n---\n\n本文\n'
 def val():return page.evaluate('editor.getValue()')
 def load():page.evaluate('(s)=>{editor.setValue(s);editor.blur()}',original)
 def row(k):return page.locator('.frb-doc-property').filter(has=page.locator('.frb-doc-property-key').get_by_text(k,exact=True))
 def edit(k):row(k).locator('.frb-doc-property-value').click();return page.get_by_role('textbox',name='プロパティ値')
 def geom():return page.evaluate('''()=>{let v=document.querySelector('.frb-doc-property-value'), r=v.getBoundingClientRect(), e=editor.cm;return [r.x,r.y,r.width,r.height,e.heightAtLine(e.lastLine(),'local'),e.getScrollInfo().top]}''')
 load();before=geom();inp=edit('title');assert geom()==before,(before,geom());inp.fill('日本語');assert val()==original;page.locator('#raw').click();page.wait_for_function('editor.getValue().includes("日本語")');assert 'title: "日本語"' in val(),val()
 page.evaluate('editor.cm.undo()');assert val()==original,val()
 assert not row('count').locator('[tabindex]').count();assert not row('title').get_by_role('button',name='title を削除').count()
 before=geom();page.get_by_role('button',name='プロパティを追加').click();assert geom()==before,(before,geom());assert val()==original;page.locator('.frb-kex-popup').get_by_role('button',name='datasource',exact=True).click();assert 'datasource: ""' in val();assert page.get_by_role('button',name='プロパティを追加').is_disabled()
 inp=edit('datasource');inp.fill('other.json');inp.press('Escape');assert 'datasource: ""' in val()
 inp=edit('datasource');inp.fill('sample.json');page.evaluate('editor.commitPendingEdits()');assert 'datasource: "sample.json"' in val()
 row('datasource').hover();page.get_by_role('button',name='datasource を削除').click();assert val()==original,val()
 assert not page.get_by_role('combobox',name='プロパティ型').count();assert not page.get_by_role('button',name='プロパティ確定').count();assert not page.get_by_role('button',name='プロパティ原文').count()
 # Click immediately below the add-property row, type, and preserve YAML.
 load();header=page.locator('.frb-doc-properties');rect=header.bounding_box();page.mouse.click(rect['x']+12,rect['y']+rect['height']+3);page.keyboard.insert_text('追記');assert val().startswith(original.split('\n\n本文')[0]+'\n'),val();assert '追記' in val() and header.count()==1,val()
 load();page.evaluate('()=>{editor.cm.focus();editor.cm.setCursor(0,0)}');page.keyboard.insert_text('先頭本文');assert val()==original.replace('\n\n本文','\n先頭本文\n本文'),val();page.evaluate('editor.cm.undo()');assert val()==original,val()
 page.evaluate('()=>{editor.cm.setCursor(9,0)}');page.keyboard.press('Backspace');assert val()==original,val()
 page.evaluate('()=>{editor.setMode("source");editor.cm.setCursor(0,0);editor.cm.replaceSelection("X","end","+input")}');assert val()=='X'+original
 page.evaluate('editor.setMode("live-preview")');load();
 page.locator('#readonly').check();assert not page.get_by_role('button',name='プロパティを追加').count();assert not errors,errors
 print('PASS: defined properties only, stable edit/add geometry, blur commit, cancel, undo, untouched YAML, read-only');b.close()
