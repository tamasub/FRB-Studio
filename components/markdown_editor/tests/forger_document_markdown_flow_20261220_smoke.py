"""Real Chromium regression. Run with Playwright installed and CHROMIUM_PATH
pointing at an installed Chromium/Chrome executable. Uses a local fixture
with the actual Markdown Editor, CodeMirror, registry, TextBox & layout manager.
The host value-validation port is a simple stub; no user data or API writes.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, json

base = Path(__file__).resolve().parents[1]
html = (base / 'experiment.html').read_text(encoding='utf8')
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m:
              '<style>' + (base / m[1]).read_text(encoding='utf8') + '</style>' if (base / m[1]).exists() else '', html)
html = re.sub(r'<script src="([^"]+)"></script>', lambda m:
              '<script>' + (base / m[1]).read_text(encoding='utf8').replace('</script', '<\\/script') + '</script>' if (base / m[1]).exists() else '', html)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1600, 'height': 1200})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_content(html)
    for script in ['../editor_contract/field_registry.js', '../editor_contract/string_field.js',
                   '../text_box/text_box.js', '../component_layout_manager/component_layout_manager.js']:
        page.add_script_tag(path=str(base / script))
    for css in ['../editor_contract/string_field.css', '../component_layout_manager/component_layout_manager.css']:
        page.add_style_tag(path=str(base / css))
    page.evaluate("""()=>{window.FRBLogosSingleItemCheck={assertValue:({value})=>value};
      editor.options.fieldComponentHost={read:()=> 'value',write(){},subscribe:()=>()=>{},check(){},onError:console.log};
      editor.cm.setOption('viewportMargin',Infinity)}""")

    def field(name, **extra):
        return '```textbox\n' + json.dumps(dict(type='text',dataPath='$.data',field=name,caption=name,size='M',**extra),
                                               ensure_ascii=False,indent=2) + '\n```'

    original = field('A') + '\n\n' + field('B') + '\n\nnormal'
    def load(raw):
        page.evaluate('v=>{editor.setValue(v);editor.blur()}', raw)
        page.locator('.frb-layout-document-handle').first.wait_for()

    def boundary():
        handle = page.locator('.frb-layout-document-handle').first
        assert handle.evaluate('e=>e.tagName==="SPAN" && e.tabIndex<0')
        handle.click(force=True)
        page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')

    def raw():
        return page.evaluate('editor.getValue()')

    def commit():
        page.evaluate('editor.commitPendingEdits()')

    load(original)
    boundary()
    assert page.evaluate('document.activeElement===editor._inlineEdit.editor.cm.getInputField()')
    assert page.evaluate('editor._inlineEdit.editor.options.singleLine')
    page.keyboard.insert_text('最初の文章')
    page.keyboard.press('Enter')
    assert page.evaluate('editor._inlineEdit.flowSide') == 'after-break'
    page.keyboard.insert_text('次の行')
    commit()
    assert '"text_after"' not in raw()
    assert 'mode=single_line size=S\n最初の文章' in raw()
    assert 'mode=single_line size=S\n次の行' in raw()
    assert '最初の文章\n次の行' not in raw()
    assert field('B') in raw()
    saved=raw()
    load(saved)
    run=page.locator('.frb-document-markdown-run').first
    run.click()
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    assert page.evaluate('editor._inlineEdit.editor.getValue()') == '最初の文章'
    assert page.evaluate('editor._inlineEdit.editor.options.singleLine')
    commit()
    # Compare first visual text line against first field's value area.
    page.wait_for_function("""()=>{const a=document.querySelector('.frb-field-widget [data-frb-flow-value-anchor]');
      const b=document.querySelector('.frb-flow-markdown-content');if(!a||!b)return false;
      const r=a.getBoundingClientRect(),t=b.getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-(t.top+t.bottom)/2)<8;}""")
    run.hover()
    run.get_by_role('button',name='Markdown Editor — プロパティ').click()
    page.locator('dialog select').last.select_option('multi_line')
    page.locator('dialog button').filter(has_text=re.compile('OK|適用|保存')).last.click()
    page.wait_for_function("editor.getValue().includes('mode=multi_line')")
    # Multi-line object's resize edge denotes a document position too.
    page.locator('.frb-document-markdown-run').first.locator('.frb-layout-document-handle').click(force=True)
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    assert not page.evaluate('editor._inlineEdit.editor.options.singleLine')
    page.keyboard.insert_text('一行目')
    page.keyboard.press('End')
    page.keyboard.press('Enter')
    page.keyboard.insert_text('二行目')
    assert page.evaluate('editor._inlineEdit.editor.getValue()') == '一行目\n二行目'
    commit()
    assert 'mode=multi_line size=S\n一行目\n二行目' in raw()
    print('PASS: single-line document rows, value alignment, property mode, multiline inheritance',flush=True)

    load(original)
    boundary()
    page.keyboard.press('Enter')
    assert '"break_after": true' in raw()
    page.wait_for_function('editor._inlineEdit?.editor?.cm?.hasFocus()')
    page.keyboard.press('Backspace')
    assert '"break_after"' not in raw()
    page.keyboard.press('ArrowRight')
    assert page.evaluate('editor._inlineEdit.flowEntry.spec.field') == 'B'
    page.keyboard.press('ArrowLeft')
    assert page.evaluate('editor._inlineEdit.flowEntry.spec.field') == 'A'
    commit()
    assert raw()==original
    print('PASS: document position Enter/Backspace and left/right without field focus',flush=True)

    # Capture actual geometry before focusing a document gap. All
    # existing components must keep their x/y/width/height on arrows.
    load(original)
    def geometry():
        return page.evaluate("""()=>editor._fieldComponentMarks.map(e=>{
          const r=e.wrap.getBoundingClientRect();return [r.x,r.y,r.width,r.height];})""")
    page.wait_for_timeout(100)
    before=geometry()
    boundary()
    page.wait_for_timeout(80)
    assert all(abs(a-b)<1 for row1,row2 in zip(before,geometry()) for a,b in zip(row1,row2)), (before,geometry())
    page.keyboard.press('ArrowRight')
    page.wait_for_timeout(80)
    assert all(abs(a-b)<1 for row1,row2 in zip(before,geometry()) for a,b in zip(row1,row2)), (before,geometry())
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('Delete')
    assert field('B') not in raw() and field('A') in raw()
    page.keyboard.press('Control+z')
    assert raw()==original
    page.keyboard.press('Control+y')
    assert field('B') not in raw()
    page.keyboard.press('Control+z')
    assert raw()==original
    commit()
    print('PASS: caret geometry remains stable; Delete and parent undo/redo',flush=True)

    # Shared layout manager Form fixture. Native inputs keep text editing,
    # the layout cursor moves without changing widths.
    page.evaluate("""()=>{const root=document.createElement('div');root.id='form-cursor-fixture';
      root.className='frb-layout-flow';root.style.cssText='width:600px;padding:8px;position:fixed;left:20px;top:20px;background:white;z-index:10000';
      document.body.append(root);window.formCursorWidths=[];
      for(let i=0;i<3;i++){const w=document.createElement('div'),input=document.createElement('input');
        input.value='111';w.append(input);root.append(w);
        const spec={size:'M'};let layout=FRBComponentLayoutManager.bind(w,{spec,onLayout:p=>{formCursorWidths.push(p);Object.assign(spec,p);layout.refresh(spec);}});
      }}""")
    form=page.locator('#form-cursor-fixture')
    handles=form.locator('.frb-layout-form-handle')
    form.locator('input').first.focus()
    page.keyboard.press('End')
    page.keyboard.press('ArrowRight')
    assert handles.nth(0).evaluate('e=>e===document.activeElement')
    page.keyboard.press('ArrowRight')
    assert handles.nth(1).evaluate('e=>e===document.activeElement')
    assert page.evaluate('formCursorWidths.length')==0
    page.keyboard.press('Shift+ArrowLeft')
    assert page.evaluate('formCursorWidths.at(-1).size')=='S'
    page.keyboard.press('ArrowLeft')
    assert handles.nth(0).evaluate('e=>e===document.activeElement')
    form.evaluate('e=>e.remove()')
    print('PASS: Form layout cursor moves on arrows and resizes only on Shift+arrows',flush=True)

    legacy=field('A',text_after='aaaa\n\n',break_after=True)+'\n\n'+field('B')
    load(legacy)
    assert '"text_after"' not in raw() and 'aaaa\n\n' in raw()
    assert 'frb-markdown-flow break-after' in raw()
    assert not errors,errors
    print('PASS: legacy migration',flush=True)
    browser.close()
