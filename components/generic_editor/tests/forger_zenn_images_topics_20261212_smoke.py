"""Real editor and Node host: topics, Zenn image links, normal defaults."""
import json, os, pathlib, shutil, subprocess, tempfile, re
from playwright.sync_api import sync_playwright
from PIL import Image
root=pathlib.Path(__file__).resolve().parents[3]

def paste(page):
 page.locator('#field_body .CodeMirror').evaluate('''e=>{const c=e.CodeMirror;c.setCursor(c.lastLine(),c.getLine(c.lastLine()).length);c.focus();const canvas=document.createElement('canvas');canvas.width=20;canvas.height=15;canvas.getContext('2d').fillRect(0,0,20,15);return new Promise(resolve=>canvas.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'test.png',{type:'image/png'}));c.getInputField().dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));resolve();}));}''')
def text(page):return page.locator('#field_body .CodeMirror').evaluate('e=>e.CodeMirror.getValue()')
def row(page,key):return page.locator('.frb-doc-property').filter(has=page.locator('.frb-doc-property-key-label',has_text=re.compile('^'+key+'$')))

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
 base=pathlib.Path(tmp);config=base/'config';user=base/'user';articles=base/'repo/articles';images=base/'repo/images';assets=base/'assets';templates=base/'templates/forger'
 for d in [config,user,articles,images,assets,templates]:d.mkdir(parents=True)
 shutil.copy2(root.parent/'FRB_Launch/templates/forger/Forger Document Template.json',templates/'Forger Document Template.json')
 (config/'forger_image_roots.json').write_text(json.dumps({'variables':{'zenn_articles_root':str(articles)},'image_roots':{'images_Root_FRB_Images':str(assets)},'default_image_root':'images_Root_FRB_Images'}),encoding='utf8')
 Image.new('RGB',(37,21),'green').save(images/'existing.png')
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 def start(doc,raw):
  doc.write_text(raw,encoding='utf8');child=subprocess.Popen(['node',str(root/'tools/option_settings/server.mjs'),'--studio-root',str(root),'--system-root',str(config),'--user-root',str(user),'--document',str(doc)],stdout=subprocess.PIPE,text=True)
  try:
   info=json.loads(child.stdout.readline());page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(7000)
   page.goto(f'http://127.0.0.1:{info["port"]}/?token={info["token"]}&native=1');page.wait_for_function("document.querySelector('#status').textContent==='文書を読み込みました'")
  except:child.terminate();child.wait();raise
  return child,page,errors
 try:
  child,page,errors=start(articles/'sample.md','---\ntitle: "テスト"\ntopics: ["AI駆動開発","FRB"]\npublished: false\n---\n\n![既存](/images/existing.png)\n\n本文\n')
  try:
   chips=row(page,'topics').locator('.frb-doc-tag');assert chips.count()==2
   row(page,'topics').locator('.frb-doc-tag-add').click();inp=row(page,'topics').locator('input');inp.fill('思考拡張');inp.press('Enter');assert chips.count()==3
   chips.filter(has_text='FRB').locator('button').click();assert chips.count()==2;assert 'topics: ["AI駆動開発","思考拡張"]' in text(page)
   page.wait_for_function("document.querySelector('.frb-managed-image img')?.naturalWidth===37")
   for i in range(2):
    paste(page);page.wait_for_function("n=>document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().split('![画像](/images/').length===n+1",arg=i+1)
   paths=re.findall(r'!\[画像\]\(/images/([^)]*)\)',text(page));assert len(paths)==2 and paths[0]==paths[1];assert (images/paths[0]).is_file();assert len(list(images.rglob('*.png')))==2
   assert 'image_root:' not in text(page) and 'image_storage_mode:' not in text(page);assert not list(assets.rglob('*.png'))
   page.wait_for_function("Array.from(document.querySelectorAll('.frb-managed-image img')).filter(e=>e.naturalWidth===20).length===2")
   assert not errors,errors;print('PASS: topics add/remove, existing Zenn image, paste /images/ hash and dedup, live preview',flush=True)
  finally:page.close();child.terminate();child.wait()
  child,page,errors=start(base/'ordinary.md','---\ntitle: "通常"\ntopics:\n  - FRB\n  - 思考拡張\n---\n\n本文\n')
  try:
   assert row(page,'topics').locator('.frb-doc-tag').count()==2
   paste(page);page.wait_for_function("document.querySelector('#field_body .CodeMirror').CodeMirror.getValue().includes('![画像](%image_root%/')")
   result=text(page);assert 'image_root: "%images_Root_FRB_Images%"' in result and 'image_storage_mode: "hash"' in result;assert 'image_storage_id:' not in result;assert len(list(assets.rglob('*.png')))==1
   assert not errors,errors;print('PASS: YAML block topics and ordinary Markdown hash defaults',flush=True)
  finally:page.close();child.terminate();child.wait()
 finally:browser.close()
