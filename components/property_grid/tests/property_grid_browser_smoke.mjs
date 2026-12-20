// Standalone smoke: node property_grid_browser_smoke.mjs
// CHROMIUM_PATH optionally specifies the installed Chromium executable.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const file=name=>fileURLToPath(new URL(name,import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:900,height:620}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<main id="doc"></main>');
 await page.addStyleTag({path:file('../property_grid.css')});
 await page.addStyleTag({path:file('../../keyboarder_ex_web/keyboarder_ex_web.css')});
 for(const name of ['../../keyboarder_ex_web/keyboarder_ex_web.js','../property_grid.js','../../document_properties/document_properties.js','../../markdown_editor/document_layout.js'])await page.addScriptTag({path:file(name)});
 await page.evaluate(()=>{
  window.docRaw='---\ntitle: "before"\n# keep\n---';
  window.draw=()=>{
   const root=FRBDocumentProperties.render(FRBDocumentProperties.parse(docRaw),()=>{},{definitions:[{key:'title',type:'text',standard:true},{key:'extra',type:'text'}],start(row,prepare,restore,focus){focus();return {finish(save){const commit=save?prepare():null;restore();commit?.();}};},apply(next){docRaw=next;draw();}});
   document.querySelector('#doc').replaceChildren(root);
  };draw();
 });
 const title=page.locator('[data-property-key=title] .frb-doc-property-value');await title.click();
 await title.locator('input').fill('after');await title.locator('input').press('Enter');
 assert.match(await page.evaluate(()=>docRaw),/title: "after"\n# keep/);
 await page.getByRole('button',{name:'プロパティを追加',exact:true}).click();
 await page.locator('.frb-kex-popup').getByRole('button',{name:'extra',exact:true}).click();
 assert.match(await page.evaluate(()=>docRaw),/extra: ""/);
 await page.locator('[data-property-key=extra]').hover();
 await page.getByRole('button',{name:'extra を削除',exact:true}).click();
 assert.doesNotMatch(await page.evaluate(()=>docRaw),/extra:/);
 await page.evaluate(()=>{window.applied=[];window.openLayout=()=>FRBDocumentLayout.dialog('画像のサイズ・配置',[
  {key:'width',label:'表示幅（px または %）',value:'267px',validate:FRBDocumentLayout.width},
  {key:'align',label:'画像の配置',value:'center',options:FRBDocumentLayout.alignmentOptions}
 ],v=>applied.push(v));openLayout();});
 let modal=page.getByRole('dialog',{name:'画像のサイズ・配置'});
 assert.equal(await modal.locator('.frb-property-grid-draft').count(),1);
 assert.equal(await modal.getByRole('button',{name:'プロパティを追加'}).count(),0);
 await modal.getByLabel('表示幅（px または %）').fill('bad');await modal.getByRole('button',{name:'適用'}).click();
 assert.equal(await page.evaluate(()=>applied.length),0);
 await modal.getByLabel('表示幅（px または %）').fill('50%');await modal.getByLabel('画像の配置').selectOption('right');await modal.getByRole('button',{name:'適用'}).click();
 assert.deepEqual(await page.evaluate(()=>applied),[{width:'50%',align:'right'}]);
 await page.evaluate(()=>openLayout());modal=page.getByRole('dialog',{name:'画像のサイズ・配置'});await modal.getByLabel('表示幅（px または %）').fill('300px');await modal.getByRole('button',{name:'キャンセル'}).click();assert.equal(await page.evaluate(()=>applied.length),1);
 assert.deepEqual(errors,[]);
 console.log('PASS: embedded add/edit/remove and shared modal apply/validation/cancel');
}finally{await browser.close();}
