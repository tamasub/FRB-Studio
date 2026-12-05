"""Document search and standard table sizing: offline browser, optional actual README argument."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, sys
base=Path(__file__).resolve().parent.parent
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1150,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    html=(base/'experiment.html').read_text(encoding='utf-8')
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
    html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
    page.set_content(html)
    page.add_style_tag(content='.frb-markdown-editor > .CodeMirror{font-size:13px;}')
    source='本文の基準位置\n\n> 引用の基準位置\n> 引用の続き\n\n| # | 機能名 | 説明 |\n| --: | :-- | :-- |\n| 01 | **FRB ワープ差し棒** | 長い説明文です。長い説明文です。 |\n| 02 | 複雑な機能名称をここに記載 | 説明文が長い場合も適切に配分したい |\n\n'+('\n通常の段落です。\n'*70)+'\n最後の検索語 A+B\n\nもう一つの検索語 A+B\n'
    page.evaluate('s=>{editor.setValue(s);editor.focus();editor.cm.scrollTo(0,0)}',source)
    page.locator('.frb-grid-table').first.wait_for()
    geom=page.evaluate('''()=>{const t=editor.root.querySelector('.frb-grid-table');const line=[...editor.root.querySelectorAll('pre.CodeMirror-line')].find(e=>e.textContent==='本文の基準位置');const r=document.createRange();r.selectNodeContents(line);return {left:t.getBoundingClientRect().left,base:r.getBoundingClientRect().left,widths:[...t.rows[0].cells].map(c=>c.getBoundingClientRect().width),total:t.getBoundingClientRect().width,wrap:t.closest('.frb-table-wrap').getBoundingClientRect().width}}''')
    assert abs(geom['left']-geom['base'])<2,geom
    assert geom['widths'][0]<45 and geom['widths'][1]>geom['widths'][0]*2 and geom['widths'][2]>geom['widths'][0]*2,geom
    assert geom['total']<=geom['wrap'],geom
    # Inspect glyph rectangles, not just column widths: a narrow column can
    # have enough nominal width to pass the old test yet render 01 on two lines.
    def short_cells_single_line(table):
        return table.evaluate('''t=>[...t.rows].slice(1).map(row=>{const cell=row.cells[0],line=cell.querySelector('.frb-md-line');const r=document.createRange();r.selectNodeContents(line);const rects=[...r.getClientRects()].filter(x=>x.width>0);return {text:line.textContent,lines:new Set(rects.map(x=>Math.round(x.top))).size,width:cell.getBoundingClientRect().width};})''')
    def assert_short_cells(table):
        results=short_cells_single_line(table)
        assert results and all(r['lines']==1 for r in results),results
        return results
    quote_positions=page.locator('pre.frb-quote').evaluate_all('es=>es.map(e=>e.getBoundingClientRect().left)')
    assert len(quote_positions)==2 and all(abs(x-geom['base'])<1 for x in quote_positions), (quote_positions,geom)
    assert_short_cells(page.locator('.frb-grid-table').first)
    for viewport in (950,850,800,500,400):
        page.set_viewport_size({'width':viewport,'height':850});page.evaluate('editor.resize()')
        assert_short_cells(page.locator('.frb-grid-table').first)
    page.set_viewport_size({'width':1150,'height':850});page.evaluate('editor.resize()')
    print('PASS: quotation rule aligned with body; short cell glyphs remain on one line across viewport sizes',flush=True)
    page.evaluate("editor.root.style.setProperty('--frb-table-indent','12px')")
    assert abs(page.locator('.frb-grid-table').first.bounding_box()['x']-geom['left']-12)<2
    page.evaluate("editor.root.style.removeProperty('--frb-table-indent')")
    print('PASS: content-aware narrow numeric column; body-aligned table; configurable inset',geom,flush=True)
    page.keyboard.press('Control+f');search=page.get_by_role('textbox',name='文書内検索');assert search.is_visible()
    search.fill('A+B');assert page.locator('.frb-find-status').inner_text()=='1 / 2'
    assert page.locator('.frb-find-current').first.inner_text()=='A+B';assert page.evaluate('editor.cm.getScrollInfo().top')>500
    page.keyboard.press('Enter');assert page.locator('.frb-find-status').inner_text()=='2 / 2'
    page.keyboard.press('Shift+Enter');assert page.locator('.frb-find-status').inner_text()=='1 / 2'
    search.fill('FRB ワープ差し棒');assert page.locator('.frb-find-status').inner_text()=='1 / 1';assert page.locator('td.frb-find-current').inner_text()=='FRB ワープ差し棒'
    search.fill('nothing found');assert page.locator('.frb-find-status').inner_text()=='0 / 0'
    search.fill('A+B');page.keyboard.press('Escape');assert search.is_hidden();assert page.locator('.frb-find-current,.frb-find-hit').count()==0
    assert page.evaluate('editor.getValue()')==source and page.evaluate('editor.cm.historySize().undo')==0
    page.evaluate("editor.setMode('source');editor.focus()")
    page.keyboard.press('Control+f');search.fill('A+B');assert page.locator('.frb-find-status').inner_text()=='1 / 2';assert page.locator('.frb-find-current').first.inner_text()=='A+B'
    page.keyboard.press('Escape');print('PASS: Ctrl+F, literal matching, offscreen navigation, table cell, next/prev, no hits, source mode, clean history',flush=True)
    if len(sys.argv)>1:
        readme=Path(sys.argv[1]).read_text(encoding='utf-8');page.evaluate('s=>{editor.setMode("live-preview");editor.setValue(s);editor.focus()}',readme)
        page.keyboard.press('Control+f');search.fill('FRB ワープ差し棒');cell=page.locator('td.frb-find-current');cell.wait_for();assert cell.inner_text().startswith('FRB ワープ差し棒')
        widths=cell.evaluate('e=>[...e.closest("table").rows[0].cells].map(c=>c.getBoundingClientRect().width)')
        assert widths[0]<45 and widths[1]>widths[0]*3 and widths[2]>widths[0]*3,widths
        article_table=cell.locator('xpath=ancestor::table[1]')
        numbers=assert_short_cells(article_table)
        assert [r['text'] for r in numbers]==[f'{i:02d}' for i in range(1,15)],numbers
        page.set_viewport_size({'width':850,'height':850});page.evaluate('editor.resize()');page.wait_for_timeout(100)
        widths2=cell.evaluate('e=>[...e.closest("table").rows[0].cells].map(c=>c.getBoundingClientRect().width)');assert sum(widths2)<sum(widths), (widths,widths2)
        assert_short_cells(article_table)
        assert page.evaluate('editor.getValue()')==readme
        print('PASS: supplied README 14-feature table and responsive widths',widths,widths2,flush=True)
    assert not errors,errors
    browser.close()
