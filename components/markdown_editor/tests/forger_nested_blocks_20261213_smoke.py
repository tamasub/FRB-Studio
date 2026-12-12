"""Mixed block ownership, geometry, raw source and whole-block commands."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':1300});page.set_default_timeout(4000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 def source(s):page.evaluate('(s)=>{editor.setValue(s);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0);editor.cm.refresh()}',s)
 def actual():return page.evaluate('editor.getValue()')
 def info():return page.evaluate('''()=>[...FRBMarkdownDocumentStructure(editor.getValue().split('\\n')).lists].map(([i,v])=>[i,v.kind,v.block?.type??null,v.owner?.line??null])''')
 def geometry(i,o,sel):return page.evaluate('''([i,o,sel])=>{const cm=editor.cm,ls=FRBMarkdownDocumentStructure(cm.getValue().split('\\n')).lists,el=cm.display.view.find(v=>v.line===cm.getLineHandle(i)).text;const item=ls.get(o);return [sel?el.querySelector(sel).getBoundingClientRect().left:el.getBoundingClientRect().left,cm.charCoords({line:o,ch:item.prefix},'window').left]}''',[i,o,sel])
 for pad in ['  ','    ','\t']:
  lines=['- A', '',pad+'- B','']; checks=[]
  for typ,chunk in [('quote',['> quote','> next']),('table',['| 項目 | 値 |','| --- | --- |','| ああ | いい |']),('fence',['```json','{"value": 10}','```']),('note',[':::note alert','**bbbb**',':::']),('html',['<dl>','<dt>用語</dt>','<dd>説明</dd>','</dl>']),('html',['<details open><summary>詳細</summary>','','```json','{}','```','','</details>'])]:
   checks.append((len(lines),typ));lines.extend(pad*2+x if x else '' for x in chunk);lines.append('')
  lines+= [pad+'- C','- D',''];s='\n'.join(lines);source(s);data=info();d={x[0]:x[1:] for x in data}
  for i,t in checks:assert d[i]==['block',t,2],(i,t,d.get(i),data)
  assert page.locator('pre.frb-note-alert.frb-indented-code,pre.frb-note-alert.frb-fenced').count()==0
  assert page.locator('pre.frb-fenced').count()==3 and page.locator('pre.frb-fence-hidden').count()==2
  assert page.locator('.frb-note-first-body').inner_text().strip()=='bbbb',page.locator('.frb-note-first-body').inner_text()
  assert page.locator('.frb-detail-code').inner_text()=='{}'
  for i,t in checks[:4]:
   x,y=geometry(i,2,'.frb-grid-table' if t=='table' else None);print('geometry',repr(pad),t,x,y,flush=True);assert abs(x-y)<2.0,(pad,t,x,y)
  assert actual()==s
  assert d[len(lines)-3][0]=='item' and d[len(lines)-2][0]=='item'
 print('PASS mixed blocks and owner alignment with 2/4 spaces and tabs')
 s='- A\n  - B\n\n    | 項目 | 値 |\n    | --- | --- |\n    | ああ | いい |\n\n- C';source(s)
 cell=page.locator('#editor .frb-grid-table [data-row="1"][data-col="0"]');cell.dblclick();page.keyboard.press('Control+a');page.keyboard.insert_text('購入金額');page.keyboard.press('Enter');assert '    | 購入金額 | いい |' in actual(),actual()
 page.evaluate('editor._grids[0].action("row-after")');assert all(x.startswith('    |') for x in actual().splitlines() if '|' in x),actual()
 print('PASS cell edit and added row preserve container indentation')
 s='- A\n  - B\n\n    | A | B |\n    | --- | --- |\n    | X | Y |\n\n- C';source(s)
 page.locator('#editor .frb-grid-table td').first.click(button='right');page.get_by_text('インデントを減らす',exact=True).click();assert '\n  | A | B |\n  | --- | --- |\n  | X | Y |' in actual(),actual();assert info()[2][-1]==0,info()
 page.evaluate('editor.cm.undo()');assert actual()==s
 print('PASS table context menu moves whole table and undo restores source')
 s='- A\n\n| A | B |\n| --- | --- |\n| X | Y |';source(s);page.locator('#editor .frb-grid-table td').first.click(button='right');page.get_by_text('インデントを増やす',exact=True).click();assert '\n  | A | B |' in actual(),actual()
 print('PASS table context indent increase')
 s='- A\n  - B';source(s);page.evaluate('editor.focus();editor.cm.setCursor(1,5);FRBMarkdownSnippets.apply(editor,"table")');assert '\n    | 項目 | 値 |\n    | --- | --- |' in actual(),actual()
 print('PASS new table inherits list owner')
 s='- A\n  - B\n\n    > first\n    > second\n\n- C';source(s)
 page.locator('pre.frb-quote').first.click(button='right');page.get_by_text('インデントを減らす',exact=True).click();assert '\n  > first\n  > second' in actual(),actual()
 print('PASS quote context menu moves both lines')
 s='- A\n  - B\n\n    ```text\n    hello\n    ```\n\n- C';source(s)
 page.evaluate('editor.focus();editor.cm.setCursor(1,5)');page.keyboard.press('Shift+Tab');assert actual()=='- A\n- B\n\n  ```text\n  hello\n  ```\n\n- C',actual()
 print('PASS list subtree movement keeps fenced child block')
 s='- A\n\n  ## Heading\n\n  > quote\n\n  ---\n\n- B';source(s);assert page.locator('pre.frb-heading-2').count()==1 and page.locator('pre.frb-nested-rule').count()==1
 print('PASS nested ATX heading and rule after quote')
 rich='- A\n\n  ```frb-table\n  {"version":1,"rows":[["A","B"],["X","Y"]],"align":["left","left"]}\n  ```';source(rich);assert page.locator('#editor .frb-grid-table').count()==1;exp=page.evaluate('editor.exportStandardMarkdown()');assert '\n  | A | B |' in exp and 'frb-table' not in exp,exp
 print('PASS nested rich table standard Markdown export')
 s='    | A | B |\n    | --- | --- |\n    | X | Y |\n\n```text\n:::note alert\n| X | Y |\n::: \n```';source(s);assert page.locator('#editor .frb-grid-table').count()==0 and page.locator('pre.frb-note-alert').count()==0
 png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xg0YAAAAASUVORK5CYII='
 s=f'- A\n  - B\n\n    <img src="{png}" width="100" />\n\n- C';source(s);x,y=geometry(3,1,'.frb-readme-html img');assert abs(x-y)<1.5,(x,y)
 print('PASS existing nested HTML image alignment')
 s='- A\n  - B\n\n    :::note alert\n    text\n    :::\n\n- C';source(s);page.locator('pre.frb-note-first-body').click(button='right');page.get_by_text('インデントを減らす',exact=True).click();assert '\n  :::note alert\n  text\n  :::' in actual(),actual()
 print('PASS note context menu moves all lines')
 s='<box>\n\n```frb-table\n{"version":1,"rows":[["A","B"],["X","Y"]],"align":["left","left"]}\n```\n\n</box>';source(s);assert page.locator('.frb-layout-box').count()==1;exp=page.evaluate('editor.exportStandardMarkdown()');assert '<box>' not in exp and 'frb-table' not in exp and '| X | Y |' in exp,exp
 print('PASS root layout remains displayed and rich table inside layout exports')
 assert not errors,errors;b.close();print('PASS literal code exclusions')
