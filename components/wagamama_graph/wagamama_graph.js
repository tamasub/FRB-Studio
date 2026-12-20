(function(g){'use strict';
// Standalone renderer. No SQL, search, aggregation, Grid or host dependencies.
const palette=['#3277b3','#bd6c32','#41865b','#9560aa','#b44765','#278b90'];
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const create=(d,t,text)=>{const n=d.createElement(t);if(text!==undefined)n.textContent=text;return n;};
function render(host,{rows,fields,graph,formats}){
 const d=host.ownerDocument;host.replaceChildren();host.classList.add('frb-wagamama-graph');
 const names=new Map(fields.map(f=>[f.field,f.caption||f.field]));
 // Optional presentation catalog and field metadata, same display contract as the table.
 // Axis domains and point positions always use the original values.
 const byField=new Map(fields.map(f=>[f.field,f]));
 const label=(field,value,fallback)=>formats?g.FRBExplorerViewDef.display(value,byField.get(field),formats):fallback(value);
 if(!['line','bar'].includes(graph.type)||!names.has(graph.x)||!Array.isArray(graph.y)||!graph.y.length||new Set(graph.y).size!==graph.y.length||graph.y.some(y=>!names.has(y)||y===graph.x))throw Error('グラフの軸指定が不正です');
 for(const row of rows)for(const y of graph.y)if(row[y]!=null&&!finite(row[y]))throw Error('Y軸は数値項目を指定してください: '+names.get(y));
 if(graph.title){const title=create(d,'strong',graph.title);title.className='frb-graph-title';host.append(title);}
 if(!rows.length){host.append(create(d,'p','表示対象のデータがありません。'));return;}
 const xs=rows.map(r=>r[graph.x]),dates=xs.every(v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(v)&&Number.isFinite(Date.parse(v))),numbers=xs.every(finite);
 const xValue=v=>dates?Date.parse(v):v;
 const data=(dates||numbers)&&graph.type==='line'?[...rows].sort((a,b)=>xValue(a[graph.x])-xValue(b[graph.x])):[...rows];
 const svg=d.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('role','img');svg.setAttribute('aria-label',graph.title||'グラフ');
 const add=(tag,attrs={},text,parent=svg)=>{const n=d.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;parent.append(n);return n;};
 const axes=graph.y.length, width=Math.max(720,500+axes*74),height=330,L=80,R=width-20-Math.max(0,axes-1)*78,T=30,B=height-60;
 svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.style.width='100%';svg.style.height='auto';svg.style.minWidth='min(100%, 520px)';
 const continuous=graph.type==='line'&&(dates||numbers),xlo=continuous?xValue(data[0][graph.x]):0,xhi=continuous?xValue(data.at(-1)[graph.x]):0;
 const x=(row,i)=>graph.type==='bar'?L+(i+.5)*(R-L)/data.length:continuous?(xhi===xlo?(L+R)/2:L+(xValue(row[graph.x])-xlo)/(xhi-xlo)*(R-L)):data.length===1?(L+R)/2:L+i*(R-L)/(data.length-1);
 const fmt=n=>Number(n.toPrecision(4)).toLocaleString('ja-JP',{maximumFractionDigits:6});
 const text=(x,y,value,extra={})=>add('text',{x,y,fill:'currentColor','font-size':11,...extra},value);
 for(let i=0;i<=4;i++){const py=T+i*(B-T)/4;add('line',{x1:L,x2:R,y1:py,y2:py,stroke:'currentColor','stroke-opacity':.12});}
 add('line',{x1:L,x2:R,y1:B,y2:B,stroke:'currentColor','stroke-opacity':.4});
 const labelIndexes=new Set(Array.from({length:Math.min(7,data.length)},(_,i)=>Math.round(i*(data.length-1)/Math.max(1,Math.min(7,data.length)-1))));
 for(const i of labelIndexes){const px=x(data[i],i);text(px,B+17,data[i][graph.x]==null?'NULL':label(graph.x,data[i][graph.x],String),{'text-anchor':'middle'});}
 text((L+R)/2,height-12,names.get(graph.x),{'text-anchor':'middle'});
 graph.y.forEach((field,j)=>{const color=palette[j%palette.length],values=data.map(r=>r[field]).filter(finite);let lo=0,hi=0;for(const v of values){lo=Math.min(lo,v);hi=Math.max(hi,v);}if(lo===hi)hi=lo+1;const py=v=>B-(v-lo)/(hi-lo)*(B-T);const ax=j===0?L:R+(j-1)*78,side=j===0?-1:1;
  add('line',{x1:ax,x2:ax,y1:T,y2:B,stroke:color});text(ax+(j===0?-8:8),T-10,names.get(field),{'text-anchor':j===0?'end':'start',fill:color});
  for(let k=0;k<=4;k++){const yy=T+k*(B-T)/4;text(ax+side*6,yy+4,label(field,hi-(hi-lo)*k/4,fmt),{'text-anchor':j===0?'end':'start',fill:color});}
  let last=null;data.forEach((row,i)=>{const val=row[field];if(!finite(val)){last=null;return;}const xx=x(row,i),yy=py(val);let mark;if(graph.type==='bar'){const bw=(R-L)/data.length*.8/axes;mark=add('rect',{x:xx-bw*axes/2+j*bw,y:Math.min(yy,py(0)),width:Math.max(.5,bw-1),height:Math.max(.5,Math.abs(py(0)-yy)),fill:color});}else{if(last)add('line',{x1:last[0],y1:last[1],x2:xx,y2:yy,stroke:color,'stroke-width':2});mark=add('circle',{cx:xx,cy:yy,r:3,fill:color});last=[xx,yy];}add('title',{},`${label(graph.x,row[graph.x],String)} / ${names.get(field)}: ${label(field,val,String)}`,mark);});
 });
 const scroller=create(d,'div');scroller.className='frb-graph-scroll';scroller.append(svg);host.append(scroller);const legend=create(d,'div');legend.className='frb-graph-legend';graph.y.forEach((y,j)=>{const item=create(d,'span',names.get(y));item.style.borderLeft=`12px solid ${palette[j%palette.length]}`;legend.append(item);});host.append(legend);if(axes>1)host.append(create(d,'small','系列ごとに独立したY軸（0を含む）'));
}
g.FRBWagamamaGraph={render};
})(window);
