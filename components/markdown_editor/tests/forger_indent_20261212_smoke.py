"""Forger/Qiita comparison regressions; source, structure and DOM geometry."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1200,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def source(s):page.evaluate('(s)=>{editor.setValue(s);editor.blur();editor.cm.scrollTo(0,0)}',s)
 def actual():return page.evaluate('editor.getValue()')
 def info(s):return page.evaluate('(s)=>[...FRBMarkdownCore.listInfo(s.split("\\n"))].map(([i,v])=>[i,v.kind,v.depth,v.number])',s)
 def geo():return page.evaluate('''()=>Array.from(editor.root.querySelectorAll('pre.frb-structured-list')).map(el=>{const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(/[A-D]/.test(n.textContent)){const r=document.createRange();r.setStart(n,n.length-1);r.setEnd(n,n.length);return r.getBoundingClientRect().x;}}})''')
 ref=None
 for prefix in ('  ','    ','\t'):
  text='- A\n'+prefix+'- B\n'+prefix*2+'- C\n- D';source(text)
  assert [x[2] for x in info(text)]==[0,1,2,0]
  assert actual()==text
  g=geo();assert len(g)==4 and g[1]>g[0] and g[2]>g[1] and abs(g[3]-g[0])<1,g
  if ref:assert all(abs(a-b)<1 for a,b in zip(g,ref)),(g,ref)
  ref=g;page.evaluate('editor.focus();editor.cm.setCursor(1,editor.cm.getLine(1).length)');assert all(abs(a-b)<1 for a,b in zip(g,geo())),(g,geo())
 print('PASS: 2/4 spaces and tabs; source preserved; active/inactive glyph alignment')
 text='- A\n  continuation\n  - B\n    continuation\n　- fullwidth\n- C\n        - excess\n- D\n-';source(text)
 assert [x[1] for x in info(text)]==['item','continuation','item','continuation','continuation','item','continuation','item','item']
 assert page.locator('pre.frb-structured-list').count()==5 and page.locator('pre.frb-structured-continuation').count()==4
 assert '　- fullwidth' in page.locator('pre.frb-structured-continuation').all_text_contents()
 assert actual()==text
 print('PASS: continuation, fullwidth literal, excess indent, empty item')
 text='zero\n\n one\n\n  two\n\n   three\n\n    four\n\n　full';source(text)
 assert [x[1] for x in info(text)]==['paragraph','paragraph','paragraph','code']
 assert page.locator('pre.frb-indented-code').count()==1 and actual()==text
 page.evaluate("editor.setMode('source')");assert page.locator('.frb-fullwidth-space').count()==1 and actual()==text;page.evaluate("editor.setMode('live-preview')")
 print('PASS: top-level indentation boundary, source-mode fullwidth marker, exact source')
 text='1. A\n   1. B\n      - C\n   2. D\n2. E\n\n- [ ] F\n  - [x] G';source(text)
 assert [x[2] for x in info(text)]==[0,1,2,1,0,0,1];assert page.locator('.frb-task').count()==2
 assert page.locator('.frb-task').nth(1).is_checked();page.locator('.frb-task').first.click();assert '- [x] F' in actual()
 print('PASS: mixed numbered and bullet lists; nested task state and commit')
 source('- a');page.evaluate('editor.focus();editor.cm.setCursor(0,3)');key=page.keyboard.press
 key('Enter');assert actual()=='- a\n- '
 key('Tab');assert actual()=='- a\n  - '
 page.keyboard.insert_text('b');key('Enter');assert actual()=='- a\n  - b\n  - '
 key('Enter');assert actual()=='- a\n  - b\n- '
 key('Enter');assert actual()=='- a\n  - b\n'
 source('- a\n  - b\n    - c');page.evaluate('editor.focus();editor.cm.setCursor(1,5)');key('Shift+Tab');assert actual()=='- a\n- b\n  - c',actual()
 print('PASS: Enter continuation, Tab nesting, empty-item exit, Shift+Tab subtree')
 source('- A\n  - B\n    - C');page.evaluate("editor.setListSymbols(['◆','◇','□'])");assert page.locator('.frb-struct-marker').all_text_contents()==['◆','◇','□'] and actual()=='- A\n  - B\n    - C'
 print('PASS: configurable symbols without data mutation')
 text=':::note info\n**Info:** message\n:::\n\n<dl>\n<dt>Context</dt>\n<dd>説明</dd>\n</dl>\n\n<details open><summary>JSON</summary>\n\n```json\n{}\n```\n</details>';source(text)
 assert page.locator('.frb-note-first-body').count()==1 and 'Info' not in page.locator('.frb-note-boundary').first.inner_text()
 for sel in ('.frb-html-dl','.frb-html-details'):assert page.locator(sel).evaluate('e=>getComputedStyle(e).borderTopWidth')=='0px'
 assert page.locator('.frb-html-details details').evaluate('e=>e.open') and page.locator('.frb-detail-code').inner_text()=='{}' and actual()==text
 print('PASS: note icon, dl/details borderless, code and source preserved');assert not errors,errors;b.close()
