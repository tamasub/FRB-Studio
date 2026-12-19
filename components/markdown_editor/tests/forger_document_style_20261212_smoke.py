"""Approved 770 document theme, image alignment, table overflow, BAT tokens."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,re,base64
base=Path(__file__).resolve().parents[1]
html=(base/'experiment.html').read_text(encoding='utf-8')
html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(base/m[1]).read_text(encoding='utf-8')+'</style>',html)
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'' if not (base/m[1]).exists() and Path(m[1]).name=='mermaid.min.js' else '<script>'+(base/m[1]).read_text(encoding='utf-8').replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':1300,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html)
    page.add_style_tag(content='.frb-markdown-editor > .CodeMirror{font-size:13px;}')
    def source(s):page.evaluate('s=>{editor.setValue(s);editor.blur();editor.cm.setOption("viewportMargin",Infinity);editor.cm.scrollTo(0,0);editor.cm.refresh()}',s);assert page.evaluate('editor.getValue()')==s
    def css(sel,prop):return page.locator(sel).first.evaluate('(e,p)=>getComputedStyle(e)[p]',prop)
    def box(sel):return page.locator(sel).first.bounding_box()
    raw='\n'.join('#'*i+' 見出し'+str(i) for i in range(1,7))+'\n\n本文 **太字**\n\n> 引用文\n> 続き\n\n- 親\n  - 子\n'
    source(raw)
    for i,size in enumerate([25,23,19,16,15,14],1):
        sel=f'pre.frb-heading-{i}';assert abs(float(css(sel,'fontSize')[:-2])-size)<.1,(sel,css(sel,'fontSize'));assert css(sel,'fontWeight')=='770';assert css(sel,'color')=='rgb(34, 34, 34)'
    assert css('.frb-strong','fontWeight')=='770' and css('pre.frb-quote','borderLeftWidth')=='4px' and css('pre.frb-quote','borderLeftColor')=='rgb(221, 221, 221)' and css('pre.frb-quote','color')=='rgb(102, 102, 102)'
    assert page.locator('.frb-bullet-glyph').all_text_contents()==['●','○'];assert abs(float(css('.frb-bullet-glyph','fontSize')[:-2])-6.89)<.1
    page.evaluate('editor.setMode("source")');assert page.locator('pre.frb-heading-1').count()==0 and page.evaluate('editor.getValue()')==raw
    page.evaluate('editor.setMode("live-preview")');assert css('pre.frb-heading-1','fontWeight')=='770'
    print('PASS: 770, six heading sizes, strong, quote, bullet symbols/size, source isolation',flush=True)
    png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xg0YAAAAASUVORK5CYII='
    raw=f'本文\n\n<img src="{png}" width="100" height="50" />\n\n- 親項目\n\n  <img src="{png}" width="100" height="50" />\n\n  - 子項目\n\n    <img src="{png}" width="100" height="50" />\n\n- 次の項目'
    source(raw)
    ims=page.locator('.frb-readme-html img');assert ims.count()==3
    image_x=[im.bounding_box()['x'] for im in ims.all()]
    offsets=page.evaluate('''()=>{const textX=(e)=>{const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);while(w.nextNode()){const t=w.currentNode;if(/親項目|子項目|本文/.test(t.data)){const r=document.createRange();r.selectNodeContents(t);return r.getBoundingClientRect().left;}}};const ps=[...editor.root.querySelectorAll('pre.CodeMirror-line')];return ['本文','親項目','子項目'].map(t=>textX(ps.find(e=>e.textContent.includes(t))));}''')
    assert all(abs(a-b)<1.5 for a,b in zip(image_x,offsets)),(image_x,offsets)
    assert css('.frb-readme-preview','borderLeftWidth')=='0px' and css('.frb-readme-preview','paddingLeft')=='0px'
    assert page.locator('pre.frb-structured-list').count()==3
    print('PASS: image x aligned to body/parent/nested text',image_x,offsets,flush=True)
    # Short tables: no vertical bar on wrapper, root or the inner surface;
    # the selection control appears only on hover (keyboard focus is allowed).
    small='| 項目 | 値 |\n| --- | --- |\n|  |  |'
    source(small+'\n\n'+small)
    wraps=page.locator('.frb-document-table-inset');assert wraps.count()==2
    def geo(w=None):
        return (w or wraps.first).evaluate("""w=>{const g=w.querySelector('.frb-table-grid'),s=g.querySelector('.frb-grid-scroll'),t=s.querySelector('table'),c=getComputedStyle(s);return {outer:getComputedStyle(w).overflowY,root:getComputedStyle(g).overflowY,scroll:s.scrollHeight,client:s.clientHeight,table:t.getBoundingClientRect().height,overflowY:c.overflowY,overflowX:c.overflowX,scrollWidth:s.scrollWidth,clientWidth:s.clientWidth,rows:t.rows.length,capped:s.classList.contains('frb-grid-height-capped')}}""")
    page.mouse.move(0,0)
    for w in wraps.all():
        g=geo(w);assert g['outer']=='visible' and g['root']=='visible' and g['overflowY']=='hidden' and not g['capped'] and g['scroll']<=g['client']+1,g
        button=w.get_by_role('button',name='表全体を選択')
        assert button.evaluate('e=>getComputedStyle(e).opacity')=='0'
    first=wraps.first;first.locator('table').hover();button=first.get_by_role('button',name='表全体を選択')
    assert button.evaluate('e=>getComputedStyle(e).opacity')=='1';button.click();assert first.locator('.frb-grid-selected').count()==4
    page.mouse.move(0,0);assert button.evaluate('e=>getComputedStyle(e).opacity')=='0'
    print('PASS: two short tables, single scroll surface, select-all only on hover',flush=True)
    raw='| 項目 | 値 |\n| --- | --- |\n'+'\n'.join(f'| 行{i} | 説明{i} |' for i in range(35))+'\n\n終了'
    source(raw)
    page.wait_for_function("document.querySelector('.frb-grid-scroll')?.classList.contains('frb-grid-height-capped')")
    g=geo();assert g['rows']==36 and g['table']>800 and g['scroll']>g['client'] and g['client']<=480 and g['overflowY']=='auto' and g['root']=='visible',g
    scroll=wraps.first.locator('.frb-grid-scroll');scroll.evaluate('e=>e.scrollTop=e.scrollHeight')
    assert scroll.evaluate('e=>e.scrollTop')>0
    # Return to a short table. The cap must be removed rather than leaving an empty viewport.
    source(small);page.wait_for_function("!document.querySelector('.frb-grid-scroll')?.classList.contains('frb-grid-height-capped')")
    g=geo();assert g['client']<480 and g['overflowY']=='hidden' and g['scroll']<=g['client']+1,g
    assert css('.frb-grid-table td','borderLeftColor')=='rgb(211, 211, 211)'
    raw='| '+' | '.join('列'+str(i) for i in range(18))+' |\n| '+' | '.join('---' for _ in range(18))+' |\n| '+' | '.join('長い文字列'+str(i) for i in range(18))+' |'
    source(raw);page.set_viewport_size({'width':450,'height':900});page.evaluate('editor.resize()');g2=geo();assert g2['overflowX']=='auto' and g2['scrollWidth']>g2['clientWidth'] and g2['scroll']<=g2['client']+1 and not g2['capped'],g2
    print('PASS: tall table cap, short table shrinks naturally, wide table horizontal overflow only',g,g2,flush=True)
    page.set_viewport_size({'width':1300,'height':1000})
    raw='```bat\npy -3.15 --version\nupdate_python_env.bat --no-build\n_★run_windows.bat\n```\n\n```python\nprint("hello")\n```\n\n```json\n{"read_only":true}\n```'
    source(raw)
    assert page.locator('.frb-code-token-command-name').first.inner_text()=='py'
    assert '--version' in page.locator('.frb-code-token-parameter').all_text_contents() and '--no-build' in page.locator('.frb-code-token-parameter').all_text_contents()
    assert css('.frb-code-token-batch-number','color')=='rgb(174, 129, 255)'
    assert css('.frb-code-token-parameter','color')=='rgb(166, 226, 46)' and css('.frb-code-token-command-name','color')=='rgb(230, 219, 116)'
    assert page.locator('.frb-code-token-boolean').count()==1 and page.locator('.frb-code-token-string').count()==1
    assert not errors,errors
    print('PASS: actual BAT sample command and flag colors, Python and JSON, unchanged source',flush=True)
    b.close()
