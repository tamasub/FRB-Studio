"""Actual shared explorer DOM: compact rows, no outer scroll, accessible insertion.
Qt's window mask is deliberately outside this Chromium test.
"""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(root))
from components.data_explorer.output_cv import resolve_outputs
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1400,'height':800})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    for name in ['components/generic_editor/editor.css','components/keyboarder_ex_web/keyboarder_ex_web.css','components/grid/grid.css','wwwroot/js/components/choice_combo/choice_combo.css','components/data_explorer/data_explorer.css']:
        page.add_style_tag(path=str(root/name))
    for name in ['components/keyboarder_ex_web/keyboarder_ex_web.js','wwwroot/js/responsibilities/smart_search_engine.js','wwwroot/js/components/choice_combo/choice_combo.js','wwwroot/js/ui/studio_smart_search_editor.js','components/data_source/data_source.js','wwwroot/js/responsibilities/grid_aggregator.js','components/data_aggregation/aggregation_core.js','components/data_aggregation/aggregation_view.js','components/data_aggregation/aggregation_explorer.js','components/grid/grid.js','components/data_explorer/data_explorer.js','components/keyboarder_ex_web/airgrid.js']:
        page.add_script_tag(path=str(root/name))
    page.expose_function("resolveOutput",resolve_outputs)
    page.evaluate('''()=>{
      const rows=Array.from({length:257},(_,i)=>({work_item_id:'studio_work_'+i,phase:'v0.4',title:'項目 '+i,incident_type:'review',priority:3,status:'完了',category:'test',nested:{note:'詳細'},follow_up_status:'未完了'}));
      const root=Object.fromEntries(Array.from({length:14},(_,i)=>['field_'+i,'内容 '+i]));root.work_items=rows;
      const adapter=new FRBDataSource.JSONAdapter({request:async(endpoint,params,options)=>endpoint==='explorer/outputs'?window.resolveOutput(JSON.parse(options.body)):({root})});
      window.adapter=adapter;window.results=[];window.air=new FRBAirGrid({registry:{},adapter,descriptor:{type:'json',direct:true,path:'incident.json'},origin:{left:15,right:15,top:15},onInsert:r=>results.push(r),onClose:()=>air.destroy()});air.open();
    }''')
    frames=page.locator('.frb-airgrid-window'); parent=frames.first
    parent.locator('.frb-json-key').get_by_text('work_items',exact=True).wait_for()
    parent.get_by_role('textbox',name='この階層を検索').fill('work_items')
    parent.locator('.frb-json-key').get_by_text('work_items',exact=True).click(); grid=frames.nth(1)
    grid.locator('.frb-data-row').first.wait_for()
    def measure(frame):
        return frame.evaluate('''el=>{const list=el.querySelector('.frb-data-list'),r=el.querySelector('.frb-data-row'),h=el.querySelector('.frb-json-result-header'),f=el.querySelector('.frb-wls-output-split');return {outer:el.clientHeight,scroll:el.scrollHeight,overflow:getComputedStyle(el).overflowY,r:r?.getBoundingClientRect().height,head:h?.getBoundingClientRect().height,bg:h&&getComputedStyle(h).backgroundColor,footer:f?.getBoundingClientRect().bottom,bottom:el.getBoundingClientRect().bottom,list:list?.clientHeight,radius:getComputedStyle(el).borderTopLeftRadius}}''')
    m=measure(grid);print('AirGrid',m);assert m['r']==m['head']==24 and m['bg']=='rgb(241, 243, 248)' and m['radius']=='12px';assert m['scroll']<=m['outer']+1 and m['footer']<=m['bottom'] and m['list']>=200
    # Header drag preserves the selected grid and its parent.
    old=grid.bounding_box();head=grid.locator('.frb-airgrid-head');hb=head.bounding_box()
    assert head.evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(229, 242, 233)'
    page.mouse.move(hb['x']+35,hb['y']+10);page.mouse.down();page.mouse.move(hb['x']+100,hb['y']+50,steps=8);page.mouse.up()
    new=grid.bounding_box();assert abs(new['x']-old['x']-65)<=1 and abs(new['y']-old['y']-40)<=1,(old,new)
    page.mouse.move(1,1);page.wait_for_timeout(600);assert frames.count()==2
    print('PASS: rounded green title, drag, outside hover preserves cascade')
    # Drag all axes via actual edge hit zones. Preserve query, selection and parent.
    parent_before=parent.bounding_box();grid.locator('.frb-data-row').first.click()
    def resize(frame,edge,dx,dy):
        grip=frame.locator('.frb-airgrid-resize-'+edge);b=grip.bounding_box();x=b['x']+b['width']/2;y=b['y']+b['height']/2
        page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+dx,y+dy,steps=8);page.mouse.up()
    before=grid.bounding_box();resize(grid,'e',100,0);after=grid.bounding_box()
    assert abs(after['width']-before['width']-100)<=1 and after['height']==before['height'],(before,after)
    before=after;resize(grid,'s',0,65);after=grid.bounding_box()
    assert abs(after['height']-before['height']-65)<=1 and after['width']==before['width'],(before,after)
    before=after;resize(grid,'nw',-45,-40);after=grid.bounding_box()
    assert abs(after['x']-before['x']+45)<=1 and abs(after['y']-before['y']+40)<=1 and abs(after['width']-before['width']-45)<=1 and abs(after['height']-before['height']-40)<=1,(before,after)
    resize(grid,'se',-1000,-1000);after=grid.bounding_box();assert after['width']==480 and after['height']==440,after
    assert parent.bounding_box()==parent_before and frames.count()==2 and grid.locator('.frb-data-row').first.locator('.frb-data-check').inner_text()=='✓'
    # Clear the selection so the original insertion regression remains unchanged.
    grid.get_by_role('button',name='解除',exact=True).click()
    m=measure(grid);assert m['footer']<=m['bottom'] and m['list']>100
    print('PASS: independent width/height/corner resize, minimum, state and outside release')
    # Same layout at smaller viewport/window and with completion open.
    grid.evaluate("e=>{e.style.height='360px';e.style.maxHeight='360px'}")
    m=measure(grid);print('AirGrid small',m);assert m['footer']<=m['bottom'] and m['list']>50 and m['scroll']<=m['outer']+1
    q=grid.get_by_role('textbox',name='超わがまま検索');before=measure(grid);q.press('/');popup=page.locator('.studio-smart-search-suggestions:visible');popup.wait_for();m=measure(grid);print('completion',m);assert m==before,(before,m);assert popup.evaluate('e=>getComputedStyle(e).position')=='fixed';assert popup.get_by_role('option').last.is_enabled()
    q.press('Escape');q.fill('status=完了');q.press('Enter');grid.locator('.frb-data-row').first.click();grid.get_by_role('button',name='表として挿入').click();page.wait_for_function('results.length>0');assert page.evaluate('results[0].kind')=='table'
    # Small arrays and scalar leaves must reserve enough space for controls.
    page.evaluate('''()=>{air.destroy();const root={one:[{id:1,name:'one'}],leaf:'one'};const adapter=new FRBDataSource.JSONAdapter({request:async(endpoint,params,options)=>endpoint==='explorer/outputs'?window.resolveOutput(JSON.parse(options.body)):({root})});window.air=new FRBAirGrid({registry:{},adapter,descriptor:{type:'json',direct:true,path:'small.json'},origin:{left:15,right:15,top:15},onInsert:()=>{},onClose:()=>air.destroy()});air.open()}''')
    parent=frames.first;parent.locator('.frb-json-key').get_by_text('one',exact=True).wait_for();assert parent.bounding_box()['height']>=280
    parent.locator('.frb-json-key').get_by_text('one',exact=True).click();small=frames.nth(1);small.locator('.frb-data-row').first.wait_for();m=measure(small);assert small.bounding_box()['height']>=440 and m['list']>=100 and m['footer']<=m['bottom'],m
    small.get_by_role('button',name='この階層を閉じる').click();parent.locator('.frb-json-key').get_by_text('leaf',exact=True).click();leaf=frames.nth(1);assert leaf.bounding_box()['height']>=280;assert leaf.get_by_role('button',name='値として挿入').is_visible();page.mouse.click(1,1);assert frames.count()==0
    print('PASS: one-row array and scalar leaf minimum heights, outside click closes')
    # Use the same actual explorer for a Treasure Box fixture.
    page.evaluate('''async()=>{air.destroy();const fields=[{field:'title',caption:'タイトル',width:200,type:'text'}],rows=Array.from({length:141},(_,i)=>({title:'記事'+i})),source={name:'Qiita',output_template:'%title%'};window.t=new FRBDataExplorer.DataExplorer({get:()=>({sources:async()=>[source],snapshot:async()=>({fields,rows,visibleFields:fields})})});await t.openTreasure(()=>{});await t.openTreasureSource(source)}''')
    t=page.locator('.frb-treasure-explorer');m=measure(t);print('Treasure',m);assert m['r']==m['head']==24 and m['bg']=='rgb(241, 243, 248)' and m['footer']<=m['bottom'];assert not errors,errors
    print('PASS: shared 24px density, header, rounded CSS, fixed footer, search and table insertion')
    browser.close()
