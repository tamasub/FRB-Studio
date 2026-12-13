"""Independent public contract, then same contract under Studio and explorer CSS."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[5]
base=root/'wwwroot/js/components/choice_combo'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    measurements=[]
    for host in ['standalone','studio','explorer']:
        page=browser.new_page(viewport={'width':1000,'height':720});page.set_default_timeout(4000)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content('<body><div id="host" style="position:relative;width:520px"><input id="anchor"><button id="outside">outside</button></div></body>')
        if host=='studio':
            page.evaluate("document.querySelector('#host').id='searchSection'")
            if (root/'wwwroot/styles.css').exists():page.add_style_tag(path=str(root/'wwwroot/styles.css'))
            else:raise AssertionError('Use full Studio source for Studio CSS regression')
        if host=='explorer':
            page.evaluate("document.querySelector('#host').className='frb-data-explorer frb-search-section'")
            page.add_style_tag(path=str(root/'components/data_explorer/data_explorer.css'))
        page.add_style_tag(path=str(base/'choice_combo.css'));page.add_script_tag(path=str(base/'choice_combo.js'))
        page.evaluate('''()=>{window.answers=[];window.c=FRBChoiceCombo.setup({input:document.querySelector('#anchor'),section:document.querySelector('#anchor').parentElement});window.reopen=()=>c.open({items:Array.from({length:80},(_,i)=>({label:'候補'+String(i).padStart(2,'0'),value:String(i)})),multiple:true,selectedValues:['0'],focusFilter:true,onApply:v=>answers.push(v)});reopen();}''')
        popup=page.locator('.frb-choice-combo');f=popup.locator('.studio-smart-search-candidate-filter');check=popup.get_by_role('checkbox',name='候補00 を複数選択');assert check.is_checked()
        label=popup.get_by_text('候補00',exact=True);assert label.evaluate('e=>getComputedStyle(e).textAlign')=='left'
        metrics=check.evaluate('''e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect(),l=e.nextElementSibling.getBoundingClientRect();return [r.width,r.height,s.appearance,s.visibility,s.opacity,Math.round(l.left-r.right)]}''');measurements.append(metrics);assert metrics[:5]==[14,14,'auto','visible','1'],(host,metrics)
        assert popup.get_by_role('option').count()==50
        f.press('ArrowDown');f.press('Space');assert popup.get_by_role('checkbox',name='候補01 を複数選択').is_checked()
        f.fill('候補79');assert popup.get_by_role('option').count()==1;f.press('Control+Space');assert popup.get_by_role('checkbox',name='候補79 を複数選択').is_checked()
        f.fill('');f.press('Shift+Space');assert f.input_value()==' ';f.press('Enter');assert page.evaluate('answers')==[['0','1','79']]
        page.evaluate('reopen()');popup.get_by_text('候補00',exact=True).click();assert not check.is_checked();f.press('Escape');assert page.evaluate('answers.length')==1;assert not popup.is_visible()
        page.evaluate('reopen()');popup.get_by_role('button',name='解除').click();popup.get_by_role('button',name='複数選択を確定').click();assert page.evaluate('answers[1]')==[]
        assert page.evaluate("()=>{try{c.open({multiple:'false'});return false}catch(e){return e instanceof TypeError}}")
        page.evaluate('c.destroy()');assert popup.count()==0;assert not errors,errors
        print('PASS',host,metrics,flush=True);page.close()
    assert measurements[0]==measurements[1]==measurements[2],measurements
    browser.close()
