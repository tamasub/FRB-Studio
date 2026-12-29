(function(g){'use strict';
// HelpButton: the "?" button and its guidance popup, encapsulated as
// one component (tamasub, 2026-12-29) so a later change to help
// behaviour is a one-place fix. Placement is NOT this component's
// job: the owning control (ComboBox) decides where the button sits
// (right of the combo) and only mounts it when its guidance property
// has a value.
//
// Behaviour (default, no click-pinning): hovering the button opens
// the guidance; moving the mouse away from both the button and the
// popup window closes it. Clicking never pins it open. Keyboard
// focus opens it too, Escape / blur closes it.
//
// Guidance is Markdown, shown read-only through the shared Markdown
// renderer (FRBMarkdownCore.render with readOnly:true -- the same
// read-only presentation as the Markdown editor preview). This
// component never reads files and never branches on where it is
// placed; the guidance text arrives through mount/update.
function mount(host,{guidance='',title='',closeDelay=250}={}){
 const d=host.ownerDocument,make=tag=>d.createElement(tag);
 host.classList.add('frb-help-button-host');
 const button=make('button');button.type='button';button.textContent='?';
 button.className='frb-help-button';
 button.setAttribute('aria-haspopup','dialog');
 button.setAttribute('aria-expanded','false');
 const popup=make('div');popup.className='frb-help-popup';
 popup.setAttribute('role','dialog');popup.hidden=true;
 host.append(button,popup);
 let currentGuidance=typeof guidance==='string'?guidance:'';
 let currentTitle=typeof title==='string'?title:'';
 let open=false,dead=false,buttonHover=false,popupHover=false,focused=false,timer=null;
 function renderGuidance(){
  popup.replaceChildren?popup.replaceChildren():popup.children.length=0;
  if(currentTitle){
   const head=make('div');head.className='frb-help-popup-title';
   head.textContent=currentTitle;popup.append(head);
  }
  const body=make('div');body.className='frb-help-popup-body';
  if(g.FRBMarkdownCore?.render)body.append(g.FRBMarkdownCore.render(currentGuidance,{readOnly:true}));
  else{body.textContent=currentGuidance;body.style.whiteSpace='pre-wrap';}
  popup.append(body);
  const label=currentTitle||'ヘルプ';
  button.title=label;button.setAttribute('aria-label',label);
  button.hidden=!currentGuidance.trim();
 }
 function place(){
  const rect=button.getBoundingClientRect?.();
  if(!rect)return;
  const view=d.defaultView,viewWidth=view?.innerWidth||1024,viewHeight=view?.innerHeight||768;
  const width=Math.min(520,Math.max(240,viewWidth-24));
  popup.style.width=width+'px';
  // Right-align the popup to the "?" button (tamasub, 2026-12-29):
  // the button sits at the right end of its control, so opening to
  // the right from the button's left edge pushed the guidance past
  // the window edge. Popup right edge = button right edge, clamped
  // inside the viewport when there is no room on the left either.
  const right=typeof rect.right==='number'?rect.right:rect.left+(rect.width||0);
  popup.style.left=Math.max(8,Math.min(right-width,viewWidth-width-8))+'px';
  // Below the button, flipping above when there is no room below.
  const below=rect.bottom+4;
  popup.style.top=(below+180>viewHeight&&rect.top>200?Math.max(8,rect.top-184):below)+'px';
 }
 function show(){
  if(dead||open||!currentGuidance.trim())return;
  open=true;popup.hidden=false;button.setAttribute('aria-expanded','true');place();
 }
 function hide(){
  if(timer){clearTimeout(timer);timer=null;}
  open=false;popup.hidden=true;button.setAttribute('aria-expanded','false');
 }
 function scheduleHide(){
  if(buttonHover||popupHover||focused)return;
  if(timer)clearTimeout(timer);
  // Small grace period so the mouse can cross the gap between the
  // button and the popup without the guidance closing under it.
  timer=setTimeout(()=>{timer=null;if(!buttonHover&&!popupHover&&!focused)hide();},closeDelay);
 }
 const enterButton=()=>{buttonHover=true;if(timer){clearTimeout(timer);timer=null;}show();};
 const leaveButton=()=>{buttonHover=false;scheduleHide();};
 const enterPopup=()=>{popupHover=true;if(timer){clearTimeout(timer);timer=null;}};
 const leavePopup=()=>{popupHover=false;scheduleHide();};
 button.addEventListener('mouseenter',enterButton);
 button.addEventListener('mouseleave',leaveButton);
 popup.addEventListener('mouseenter',enterPopup);
 popup.addEventListener('mouseleave',leavePopup);
 button.addEventListener('focus',()=>{focused=true;show();});
 button.addEventListener('blur',()=>{focused=false;scheduleHide();});
 // No click-pinning (default): a click neither latches the popup
 // open nor toggles it; hover/focus alone own visibility, so moving
 // away after a click still closes it.
 button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
 button.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();focused=false;hide();}
 });
 renderGuidance();
 return {
  button,popup,
  isOpen:()=>open,
  close:hide,
  update(next={}){
   if(next.guidance!==undefined)currentGuidance=typeof next.guidance==='string'?next.guidance:'';
   if(next.title!==undefined)currentTitle=typeof next.title==='string'?next.title:'';
   renderGuidance();
   if(!currentGuidance.trim())hide();else if(open)place();
  },
  destroy(){dead=true;hide();button.remove?.();popup.remove?.();}
 };
}
g.FRBHelpButton={mount};
})(globalThis);
