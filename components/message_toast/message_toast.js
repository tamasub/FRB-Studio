(function(g){'use strict';
// MessageToast: the one common notification component (憲法25条).
// Every screen shows messages through this single mouth:
//   FRBMessageToast.show(message, {kind, title, duration, sticky})
// kind: info / success / warn / error. A flowing notice closes itself
// after its time (error 6.8s, others 4.2s, floor 1.2s — the Studio main
// toast practice); only a sticky notice, one that needs a human judgment,
// stays until the person closes it (click anywhere on the toast, or ×).
// A flowing notice never intercepts clicks (pointer-events:none in the
// CSS) and the stack sits above the document footer, so a toast can
// never cover the save button and make it unpressable.
// The component knows nothing about screens, documents or storage; the
// caller decides kind/sticky, the component owns display and disappearance.
if(g.FRBMessageToast)return;
const kinds=['info','success','warn','error'];
const titles={info:'通知',success:'完了',warn:'確認',error:'エラー'};
const kindOf=kind=>kinds.includes(kind)?kind:'info';
// Same classification vocabulary as the Studio main toast, for callers that
// only have message text.
function classify(message){
 const text=String(message??'');
 // Progress notices (…中… / …待ち…) are not warnings: 「実行確認待ち…」
 // must not become a 確認 toast sitting over the save button.
 if(/(中|待ち)…$/.test(text))return 'info';
 if(/エラー|失敗|不正|できません|ありません|合格しません|入力できない/.test(text))return 'error';
 if(/警告|注意|未使用|確認|補正/.test(text))return 'warn';
 if(/完了|読み込みました|保存しました|追加しました|更新しました|実行しました|コピー/.test(text))return 'success';
 return 'info';
}
function durationFor(kind,duration){
 const value=Number(duration??(kindOf(kind)==='error'?6800:4200));
 return Math.max(1200,Number.isFinite(value)?value:4200);
}
let stack=null;
function ensureStack(){
 const d=g.document;
 // A modal child Forger lives in the top layer; the stack must live there
 // too or the notice is hidden behind the dialog. Re-parent on every show
 // so a stack left inside a closed dialog comes back to the page.
 const host=d.querySelector('dialog[open]')||d.body;
 if(!stack){
  stack=d.createElement('div');
  stack.className='frb-message-toast-stack';
  stack.setAttribute('aria-live','polite');
  stack.setAttribute('aria-atomic','false');
 }
 if(stack.parentNode!==host)host.append(stack);
 return stack;
}
function close(toast){
 if(!toast||toast.dataset.closing)return;
 toast.dataset.closing='1';
 if(toast._timer){g.clearTimeout(toast._timer);toast._timer=null;}
 toast.classList.remove('visible');
 g.setTimeout(()=>toast.remove(),220);
}
function arm(toast,kind,options){
 if(toast._timer){g.clearTimeout(toast._timer);toast._timer=null;}
 if(options.sticky)return;
 toast._timer=g.setTimeout(()=>close(toast),durationFor(kind,options.duration));
}
function show(message,options={}){
 const text=String(message??'').trim();
 if(!text||options.toast===false||!g.document?.body)return null;
 const kind=kindOf(options.kind||classify(text));
 const title=options.title||titles[kind];
 const host=ensureStack();
 // The same notice again is the same notice: refresh its time instead of
 // stacking copies (e.g. a repeated single-item check error).
 for(const existing of host.children){
  if(!existing.dataset.closing&&existing.dataset.kind===kind&&existing.dataset.message===text){
   existing.querySelector('.frb-message-toast-title').textContent=title;
   arm(existing,kind,options);
   return existing;
  }
 }
 // Keep the stack readable: oldest flowing notices leave first.
 while(host.children.length>=5){
  const oldest=[...host.children].find(t=>!t.dataset.sticky)||host.firstElementChild;
  if(!oldest)break;
  close(oldest);oldest.remove();
 }
 const d=g.document,toast=d.createElement('div');
 toast.className='frb-message-toast '+kind;
 toast.dataset.kind=kind;toast.dataset.message=text;
 if(options.sticky)toast.dataset.sticky='1';
 toast.setAttribute('role',kind==='error'||kind==='warn'?'alert':'status');
 const head=d.createElement('div');head.className='frb-message-toast-title';head.textContent=title;
 const body=d.createElement('div');body.className='frb-message-toast-body';body.textContent=text;
 const button=d.createElement('button');button.type='button';button.className='frb-message-toast-close';
 button.textContent='×';button.setAttribute('aria-label','通知を閉じる');button.title='閉じる';
 toast.append(head,body,button);
 toast.addEventListener('click',()=>close(toast));
 host.append(toast);
 g.requestAnimationFrame(()=>toast.classList.add('visible'));
 arm(toast,kind,options);
 return toast;
}
function closeAll(){if(stack)for(const toast of [...stack.children])close(toast);}
g.FRBMessageToast=Object.freeze({show,close,closeAll,classify,durationFor,kinds:Object.freeze([...kinds])});
})(typeof window!=='undefined'?window:globalThis);
