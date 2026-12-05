"""Reading polish: shared live/static Markdown and focus-dependent table selection."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re
base=Path(__file__).resolve().parent.parent
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1000,'height':850})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    html=(base/'experiment.html').read_text(encoding='utf-8')
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
    html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
    page.set_content(html)
    source='普通の文章\n\n- '+('長い箇条書きの本文です。'*16)+'\n  - 子項目\n12. 番号付き項目\n\n> 引用\n\n**[記事リンク](https://example.com/article)**\n\n| キー | 動作 |\n| :-- | --: |\n| A | B |\n\n終わり'
    page.evaluate('s=>{editor.setValue(s);editor.blur()}',source)
    page.locator('.frb-list-line').first.wait_for()
    layout=page.locator('pre.frb-list-line').first.evaluate('''e=>{const css=getComputedStyle(e);const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){if(n.textContent.includes('長い箇条書き')){const r=document.createRange();r.setStart(n,n.textContent.indexOf('長い箇条書き'));r.setEnd(n,n.length);return {padding:parseFloat(css.paddingInlineStart),indent:parseFloat(css.textIndent),lines:[...r.getClientRects()].map(x=>x.x)};}}}''')
    assert layout['padding']>12 and layout['indent']<0 and len(layout['lines'])>1,layout
    assert abs(layout['lines'][0]-layout['lines'][1])<5,layout
    quote=page.locator('pre.frb-quote');assert quote.evaluate('e=>parseFloat(getComputedStyle(e).borderInlineStartWidth)')>=2
    print('PASS: inset list, wrapped text alignment, nested/numbered list, quote')
    link=page.locator('.frb-strong[data-frb-link],.frb-strong [data-frb-link]').first
    assert link.get_attribute('data-frb-link')=='https://example.com/article' and link.inner_text()=='記事リンク'
    page.evaluate("()=>{window.open=(url)=>{window.clickedUrl=url}}")
    link.click(modifiers=['Control']);assert page.evaluate('window.clickedUrl')=='https://example.com/article'
    assert page.evaluate('''()=>{const e=FRBMarkdownCore.render('**[記事リンク](https://example.com/article)**');return e.querySelector('strong [data-frb-link]').dataset.frbLink==='https://example.com/article'}''')
    print('PASS: bold link in live and static rendering; Ctrl+click')
    table=page.locator('.frb-grid-table').first;table.wait_for();header=table.locator('th').first
    style=lambda:header.evaluate('e=>({outline:getComputedStyle(e).outlineStyle,shadow:getComputedStyle(e).boxShadow})')
    page.locator('#raw').focus();assert style()=={'outline':'none','shadow':'none'},style()
    header.click();assert style()['outline']=='solid' and style()['shadow']!='none',style()
    page.locator('#raw').focus();assert style()=={'outline':'none','shadow':'none'},style()
    assert page.evaluate('editor.getValue()')==source
    print('PASS: two-hyphen table delimiters; selection painted only with focus; raw unchanged')
    # Forger uses a 13px document font. Measure the glyphs, not just padding.
    page.add_style_tag(content='.frb-markdown-editor > .CodeMirror{font-size:13px;}')
    inset_source='普通の本文\n\n- [記事リンク](https://example.com)\n- '+('長い箇条書きの本文です。'*18)+'\n  - 子項目\n12. 番号付き項目\n\n```text\nABC DEF\n    XYZ\n```\n\n終わり'
    page.evaluate('s=>{editor.setValue(s);editor.blur();editor.cm.scrollTo(0,0)}',inset_source)
    page.locator('.frb-list-prefix').first.wait_for()
    geometry=page.evaluate('''()=>{const lines=[...editor.root.querySelectorAll('pre.CodeMirror-line')];
      const glyph=(element,text)=>{const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){const i=n.textContent.indexOf(text);if(i<0)continue;const range=document.createRange();range.setStart(n,i);range.setEnd(n,i+text.length);return range.getBoundingClientRect().x;}throw Error('Missing '+text);};
      const ordinary=lines.find(e=>e.textContent.includes('普通の本文'));
      const lists=lines.filter(e=>e.matches('.frb-list-line'));
      const code=lines.find(e=>e.matches('.frb-fenced')&&e.textContent.includes('ABC DEF'));
      const spaces=lines.find(e=>e.matches('.frb-fenced')&&e.textContent.includes('XYZ'));
      const markers=lists.map(e=>{const m=e.querySelector('.frb-list-prefix');return glyph(m,m.textContent);});
      return {base:glyph(ordinary,'普通の本文'),markers,link:glyph(lists[0],'記事リンク'),code:glyph(code,'ABC'),codeIndented:glyph(spaces,'XYZ')};}''')
    base_x=geometry['base'];markers=geometry['markers']
    assert 8<markers[0]-base_x<20,geometry
    assert abs(markers[1]-markers[0])<1,geometry
    assert markers[2]>markers[0]+8,geometry
    assert abs(markers[3]-markers[0])<1,geometry
    assert geometry['link']>markers[0]+8,geometry
    assert abs(geometry['code']-markers[0])<2,geometry
    assert geometry['codeIndented']>geometry['code']+15,geometry
    assert page.evaluate('editor.getValue()')==inset_source
    print('PASS: Forger-sized glyph inset, nested/numbered markers, link list and code whitespace',geometry)
    assert not errors,errors
    browser.close()
