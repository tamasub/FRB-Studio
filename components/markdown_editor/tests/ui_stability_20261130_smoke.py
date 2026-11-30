"""Geometry and behavior contract: menus/editors overlay, committed additions alone grow table."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,json
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page(viewport={'width':1400,'height':1050});page.set_default_timeout(3000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
 model={'version':1,'rows':[['work_item_id','phase','title'],['studio_work_0001','v0.4-split','app.js ソース分割']],'align':['left']*3}
 raw='```frb-table\n'+json.dumps(model,ensure_ascii=False,indent=2)+'\n```\n\n後続の文章'
 def load():page.evaluate('(s)=>{editor.setValue(s);editor.blur();editor.cm.setOption("viewportMargin",Infinity)}',raw)
 def val():return page.evaluate('editor.getValue()')
 def cell(r,c):return page.locator(f'.frb-grid-table [data-row="{r}"][data-col="{c}"]').first
 def geom():return page.evaluate('''()=>{const w=document.querySelector('.frb-table-wrap'),r=w.getBoundingClientRect(),cm=editor.cm;return [r.x,r.y,r.width,r.height,cm.heightAtLine(cm.lastLine(),'local'),cm.getScrollInfo().top]}''')
 def dims():return page.evaluate('''()=>{const t=document.querySelector('.frb-grid-table');return {rows:[...t.rows].map(x=>x.getBoundingClientRect().height),cols:[...t.rows[0].cells].map(x=>x.getBoundingClientRect().width)}}''')
 def menu():cell(1,1).click(button='right')
 def command(name):page.get_by_role('menuitem',name=name,exact=True).click()
 load();before=geom();box=page.locator('.frb-table-wrap').bounding_box();page.mouse.click(box['x']+box['width']+30,box['y']+box['height']/2);assert geom()==before and val()==raw and not page.locator('.frb-grid-source-input').count(),(before,geom())
 menu();assert geom()==before;command('Markdown原文');inp=page.locator('.frb-grid-source-input');inp.wait_for();assert inp.evaluate('e=>e.scrollHeight>e.clientHeight');after=geom();assert all(abs(a-b)<=2 for a,b in zip(before,after)),(before,after);inp.press('Escape');assert val()==raw
 print('PASS: outside click no JSON expansion, explicit bounded source + scroll',flush=True)
 before=geom();cell(1,1).dblclick();assert not page.locator('.frb-cell-insert-table,.frb-component-picker').count();after=geom();assert all(abs(a-b)<=2 for a,b in zip(before,after)),(before,after);page.keyboard.press('Control+a');page.keyboard.insert_text('line1\nline2\nline3');assert geom()==after;page.keyboard.press('Escape');assert val()==raw
 print('PASS: editing cell and multiline draft do not resize table',flush=True)
 menu();assert not page.get_by_role('menuitem',name='書式の継承').count();command('セル');assert geom()==before;command('コンポーネントの追加');assert geom()==before;command('Box');assert '<box>' in json.loads(val().split('```frb-table\n')[1].split('\n```')[0])['rows'][1][1];page.keyboard.press('Control+z');assert val()==raw
 menu();command('セル');command('表の追加');assert '| --- | --- |' in val();page.keyboard.press('Control+z');assert val()==raw
 print('PASS: cell > component > Box and cell > table, no selection layout shift, undo',flush=True)
 d=dims();menu();command('行');command('下に行を追加');new=dims();assert abs(new['rows'][2]-d['rows'][1])<=1.5,(d,new);page.keyboard.press('Control+z');assert val()==raw
 d=dims();menu();command('列');command('右に列を追加');new=dims();assert abs(new['cols'][2]-d['cols'][1])<=1.5,(d,new);saved=val();page.evaluate('(s)=>{editor.setValue(s);editor.blur()}',saved);assert abs(dims()['cols'][2]-new['cols'][2])<=1.5;assert not errors,errors
 print('PASS: row height and column width inherit predecessor; size persists on reload',flush=True);b.close()
