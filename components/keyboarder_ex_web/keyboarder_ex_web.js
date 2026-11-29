(function(g){'use strict';
// Browser navigation adapter: same arrow-key intent as Launch's Qt Keyboarder Ex.
function bindList(el,{next,back,toggle}={}){el.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;const items=[...el.querySelectorAll('[data-kex-item]:not(:disabled)')],i=items.indexOf(document.activeElement);if(i<0)return;if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();items[Math.max(0,Math.min(items.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();}else if(e.key==='ArrowRight'&&next){e.preventDefault();next(items[i]);}else if(e.key==='ArrowLeft'&&back){e.preventDefault();back();}else if(e.key===' '&&toggle){e.preventDefault();toggle(items[i]);}});}
g.FRBKeyboarderExWeb={bindList};
})(window);
