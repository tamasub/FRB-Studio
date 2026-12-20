// Run with Playwright Chromium (CHROMIUM_PATH may point to a local browser).
// Real Forger loopback server + temporary DataJSON; never updates installed config.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
const {chromium}=createRequire(import.meta.url)('playwright');
const studio=fileURLToPath(new URL('../../../',import.meta.url));
const dir=await mkdtemp(path.join(tmpdir(),'frb-path-field-browser-'));
const sys=path.join(dir,'config'),user=path.join(dir,'user'),doc=path.join(dir,'trial.json'),folder=path.join(dir,'ExpRoot');
let server,browser;
try{
 for(const p of [sys,user,folder])await mkdir(p);
 const sample=JSON.parse(await readFile(path.resolve(studio,'../FRB_Launch/examples/forge/Keyboarder Ex Component Trial.json'),'utf8'));
 await writeFile(doc,JSON.stringify(sample));
 server=spawn(process.execPath,[path.join(studio,'tools/option_settings/server.mjs'),'--studio-root',studio,'--system-root',sys,'--user-root',user,'--document',doc,'--exp-roots',JSON.stringify([{label:'TrialRoot',path:folder}])],{stdio:['ignore','pipe','pipe']});
 const startup=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('server startup timed out')),5000);server.stdout.on('data',d=>{s+=d;if(s.includes('\n')){clearTimeout(timer);resolve(JSON.parse(s.split('\n')[0]));}});server.on('exit',code=>{clearTimeout(timer);reject(Error('server exit '+code));});});
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:900,height:850}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+startup.port+'/?token='+startup.token);
 const form=page.locator('.field.frb-path-field'),md=page.locator('.frb-path-field-widget');
 await form.waitFor();await md.waitFor();
 assert.equal(await form.locator('.frb-component-controls button').count(),1);
 assert.equal(await md.locator('.frb-component-controls button').count(),3);
 assert.equal(await form.locator('.frb-source-button').count(),0);
 assert.equal(await md.locator('input').inputValue(),sample.variables.zenn_articles_root);
 const gear=w=>w.locator('.frb-path-settings');
 const dialog=page.getByRole('dialog',{name:'Keyboarder Ex — プロパティ',exact:true});
 await form.hover();await gear(form).click();await dialog.waitFor();
 assert.equal(await dialog.locator('.frb-property-grid-draft').count(),1);
 await dialog.getByLabel('ラベル',{exact:true}).fill('Form改名');
 await dialog.getByRole('button',{name:'適用',exact:true}).click();
 assert.equal(await form.locator('label').textContent(),'Form改名');
 await md.hover();await gear(md).click();await dialog.waitFor();
 await dialog.getByLabel('ラベル',{exact:true}).fill('Markdown改名');
 await dialog.getByRole('button',{name:'適用',exact:true}).click();
 assert.equal(await md.locator('label').textContent(),'Markdown改名');
 await md.locator('input').fill('F:/changed/articles');
 // Existing path selection on the shared Form opener, including slash.
 await form.locator('.ge-file-pick').focus();await page.keyboard.press('/');
 const popup=page.locator('.frb-kex-select-popup');
 await popup.getByText('TrialRoot',{exact:true}).click();
 await popup.getByText('（このフォルダーを選択）',{exact:true}).click();
 await page.locator('#save').click();await page.getByText('保存しました。',{exact:true}).waitFor();
 const saved=JSON.parse(await readFile(doc,'utf8'));
 assert.equal(saved.variables.zenn_articles_root,'F:/changed/articles');
 assert.match(saved.body,/Markdown改名/);assert.doesNotMatch(saved.body,/F:\/changed\/articles/);
 assert.equal(saved.view_def.views[0].sections[1].fields[0].caption,'Form改名');
 assert.equal(saved.image_roots.images_Root_FRB_Images,folder);
 await page.locator('#reset').click();await md.waitFor();
 assert.equal(await md.locator('input').inputValue(),'F:/changed/articles');
 // Insert another instance through the existing context-menu catalog.
 await page.locator('.CodeMirror-line').filter({hasText:'右クリック'}).first().click({button:'right'});
 await page.getByText('コンポーネント',{exact:true}).hover();
 await page.getByText('Keyboarder Ex',{exact:true}).click();
 await md.nth(1).waitFor();assert.equal(await md.count(),2);
 assert.deepEqual(errors,[]);
 console.log('PASS: Form/Markdown shared controls, Property Grid, picker, persistence and context menu insertion');
}finally{await browser?.close();server?.kill();await rm(dir,{recursive:true,force:true});}
