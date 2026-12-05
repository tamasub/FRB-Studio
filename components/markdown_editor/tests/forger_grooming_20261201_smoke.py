"""Offline Chromium: grooming, safe link dispatch, fieldset source fidelity and real drag selection."""
from pathlib import Path
import os,re
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+ (base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1400,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def load(text):page.evaluate('v=>{editor.setMode("live-preview");editor.setValue(v);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0)}',text)
 def val():return page.evaluate('editor.getValue()')
 text='`datasource`\n\n[安全](https://example.com/a)\n\n[危険](javascript:alert)\n\n:::note info\nInfo\n:::\n\n:::note warn\nWarn\n:::\n\n:::note alert\nAlert\n:::'
 load(text)
 code=page.locator('.frb-code').first;assert code.evaluate('e=>getComputedStyle(e).backgroundColor')!='rgba(0, 0, 0, 0)'
 assert page.locator('.frb-note-start').count()==3 and page.locator('.frb-note-end').count()==3
 assert page.locator('.frb-note-start').first.evaluate('e=>getComputedStyle(e).borderTopLeftRadius')=='8px'
 assert page.locator('.frb-note-end').first.evaluate('e=>getComputedStyle(e).borderBottomLeftRadius')=='8px'
 page.evaluate('()=>{window.opened=[];window.open=(...args)=>opened.push(args)}')
 link=page.locator('[data-frb-link]').first;assert link.get_attribute('data-frb-link')=='https://example.com/a'
 link.click();assert page.evaluate('window.opened.length')==0, page.evaluate('window.opened')
 link.click(modifiers=['Control']);assert page.evaluate('opened')==[['https://example.com/a','_blank','noopener,noreferrer']]
 page.locator('.frb-link',has_text='危険').click(modifiers=['Control']);assert page.evaluate('opened.length')==1
 assert val()==text
 print('PASS: inline code, rounded note ends, ordinary click inert, Ctrl-click HTTP(S) only, source unchanged',flush=True)
 text='前の文章\n\n<fieldset>\n  <legend>動作制約</legend>\n\n- 既存データを変更しない。\n- 未定義項目を補完しない。\n\n</fieldset>\n\n後続の文章'
 load(text);field=page.locator('.frb-layout-fieldset');assert field.count()==1
 assert field.locator('legend').inner_text()=='動作制約';assert val()==text
 assert field.locator('.frb-md-list').count()==2
 assert page.locator('.frb-source-button').count()==1;assert page.locator('.frb-source-button').evaluate('e=>getComputedStyle(e).borderTopWidth')=='0px'
 field.locator('legend span').click();inp=field.locator('input');inp.fill('品質制約');inp.press('Enter');assert val()==text.replace('動作制約','品質制約')
 assert field.locator('legend').inner_text()=='品質制約';page.evaluate('editor.cm.undo()');assert val()==text
 field.locator('.frb-fieldset-body .frb-md-line').first.click();assert field.locator('.frb-markdown-compact').count()==1
 page.keyboard.press('Control+a');page.keyboard.insert_text('- 変更した文章\n- 二行目');assert val()==text
 page.keyboard.press('Control+Enter');expected=text.replace('- 既存データを変更しない。\n- 未定義項目を補完しない。','- 変更した文章\n- 二行目');assert val()==expected,(val(),expected)
 page.evaluate('editor.cm.undo()');assert val()==text
 field.locator('legend span').click();inp=field.locator('input');inp.fill('取消');inp.press('Escape');assert val()==text
 field.locator('.frb-fieldset-body .frb-md-line').first.click();page.keyboard.press('Control+a');page.keyboard.insert_text('保存時確定');page.evaluate('editor.commitPendingEdits()');assert val()==text.replace('- 既存データを変更しない。\n- 未定義項目を補完しない。','保存時確定')
 load(text);field.locator('.frb-fieldset-body .frb-md-line').first.click();page.keyboard.press('Control+a');page.keyboard.insert_text('外部クリック確定');page.locator('#raw').click();page.wait_for_function('editor.getValue().includes("外部クリック確定")')
 load(text);page.locator('#readonly').check();field.locator('legend span').click();assert field.locator('input').count()==0;field.locator('.frb-fieldset-body').click();assert field.locator('.frb-markdown-compact').count()==0;assert val()==text;page.locator('#readonly').uncheck()
 print('PASS: fieldset legend + body in-place, markdown, source isolation, undo, cancellation, save, blur, read-only',flush=True)
 def drag(a,b):
  coords=page.evaluate('''([a,b])=>[editor.cm.charCoords({line:a[0],ch:a[1]},'window'),editor.cm.charCoords({line:b[0],ch:b[1]},'window')]''',[a,b]);x,y=coords
  page.mouse.move(x['left']+1,(x['top']+x['bottom'])/2);page.mouse.down();page.mouse.move(y['left']+1,(y['top']+y['bottom'])/2,steps=12);page.mouse.up()
 load(text);page.locator('.frb-layout-widget').hover();page.locator('.frb-source-button').click();assert field.count()==1
 inp=page.locator('.frb-bounded-source-input');inp.evaluate('e=>{let i=e.value.indexOf("<legend>");e.setSelectionRange(i,i+8)}');assert inp.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')=='<legend>';inp.press('Escape')
 assert val()==text
 page.evaluate('editor.setMode("source");editor.cm.scrollTo(0,0)');drag([2,0],[4,0]);assert page.evaluate('editor.cm.getSelection()')=='<fieldset>\n  <legend>動作制約</legend>\n';assert val()==text
 dl='<dl>\n  <dt>Context</dt>\n  <dd>目的・背景・方針</dd>\n</dl>'
 load(dl);page.locator('.frb-html-preview').hover();page.locator('.frb-block-edit').click();inp=page.locator('.frb-bounded-source-input');inp.evaluate('e=>{let i=e.value.indexOf("<dt>");e.setSelectionRange(i,i+4)}');assert inp.evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')=='<dt>';inp.press('Escape');assert val()==dl
 print('PASS: native source selection in fieldset/dl and actual drag in document source',flush=True)
 nested='<fieldset>\n<legend>外側</legend>\n<fieldset>\n<legend>内側</legend>\n- 本文\n</fieldset>\n</fieldset>'
 load(nested);assert field.count()==2;assert val()==nested
 assert page.evaluate('editor.exportStandardMarkdown()')==nested
 load('<fieldset onclick="alert(1)">\n<legend>危険</legend>\n</fieldset>');assert field.count()==0
 load('```html\n'+nested+'\n```');assert field.count()==0
 load('<fieldset>\n- 未定義\n</fieldset>');assert field.count()==0
 print('PASS: nested fieldsets, no arbitrary HTML execution, fenced and invalid source unchanged',flush=True)
 assert not errors,errors;browser.close()
