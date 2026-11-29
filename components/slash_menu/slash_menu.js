(function(g){'use strict';
class SlashMenu{
 constructor(commands){this.commands=commands;this.menu=document.createElement('div');this.menu.className='frb-slash-menu';this.menu.hidden=true;this.menu.setAttribute('role','listbox');document.body.append(this.menu);this.index=0;this.outside=e=>{if(!this.menu.contains(e.target))this.close();};document.addEventListener('pointerdown',this.outside);}
 open(rect,callback){this.close();this.callback=callback;this.menu.hidden=false;this.index=0;this.menu.replaceChildren();for(const c of this.commands){const b=document.createElement('button');b.type='button';b.dataset.kexItem='1';b.className='frb-slash-item';const n=document.createElement('strong'),d=document.createElement('span');n.textContent=c.id;d.textContent=c.label;b.append(n,d);b.onclick=()=>{const cb=this.callback;this.close();cb(c.id);};this.menu.append(b);}this.menu.style.left=Math.max(8,Math.min(rect.left,innerWidth-this.menu.offsetWidth-8))+'px';this.menu.style.top=Math.max(8,Math.min(rect.bottom+5,innerHeight-this.menu.offsetHeight-8))+'px';this.menu.firstElementChild?.focus();}
 close(){this.menu.hidden=true;this.callback=null;}
 bind(){g.FRBKeyboarderExWeb.bindList(this.menu,{next:b=>b.click()});}
}
g.FRBSlashMenu=SlashMenu;
})(window);
