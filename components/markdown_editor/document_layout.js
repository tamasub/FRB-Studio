/* JSON document layout: data-only ranges + reusable editing dialog.
 * Positions are UTF-16 offsets in LF-normalized Markdown. Fingerprints guard
 * against binding layout to an unrelated occurrence after external edits. */
(function(g){
'use strict';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k));
const align=v=>['left','center','right'].includes(v);
const vertical=v=>['top','middle','bottom'].includes(v);
const width=v=>typeof v==='string'&&(/^(?:[1-9]|[1-9]\d|100)%$/.test(v)||/^[1-9]\d{0,4}px$/.test(v)&&Number.parseInt(v)<=10000);
const pixels=v=>v===null||Number.isFinite(v)&&v>0&&v<=100000; // accept existing rich-table sizes
const style=v=>keys(v,['align','verticalAlign','bold','italic','strike','color','background'])&&Object.entries(v).every(([k,x])=>k==='align'?align(x):k==='verticalAlign'?vertical(x):['bold','italic','strike'].includes(k)?typeof x==='boolean':typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x));
const tableFormat=v=>keys(v,['width','align','sizes','styles'])&&(!Object.hasOwn(v,'width')||width(v.width))&&(!Object.hasOwn(v,'align')||align(v.align))&&(!Object.hasOwn(v,'sizes')||v.sizes===null||keys(v.sizes,['rows','cols'])&&Array.isArray(v.sizes.rows)&&Array.isArray(v.sizes.cols)&&v.sizes.rows.every(pixels)&&v.sizes.cols.every(pixels))&&(!Object.hasOwn(v,'styles')||v.styles===null||keys(v.styles,['table','rows','cells'])&&style(v.styles.table)&&Array.isArray(v.styles.rows)&&v.styles.rows.every(style)&&Array.isArray(v.styles.cells)&&v.styles.cells.every(r=>Array.isArray(r)&&r.every(style)));
const imageFormat=v=>keys(v,['width','align'])&&(!Object.hasOwn(v,'width')||width(v.width))&&(!Object.hasOwn(v,'align')||align(v.align));
const componentFormat=v=>keys(v,['width','height','align'])&&(!Object.hasOwn(v,'width')||width(v.width))&&(!Object.hasOwn(v,'height')||typeof v.height==='string'&&/^[1-9]\d{0,4}px$/.test(v.height)&&Number.parseInt(v.height)<=10000)&&(!Object.hasOwn(v,'align')||align(v.align));
const lf=s=>s.replace(/\r\n?|\n/g,'\n');
const fingerprint=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16).padStart(8,'0');};
const empty=()=>({version:1,entries:[]});
function validate(value,body,{allowStale=false}={}){
 if(!keys(value,['version','entries'])||value.version!==1||!Array.isArray(value.entries)||value.entries.length>10000)throw Error('文書書式の定義が不正です');
 const text=lf(body),entries=[];let end=-1;
 for(const e of value.entries){
  if(!keys(e,['kind','start','end','fingerprint','format'])||!['image','table','component'].includes(e.kind)||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end<=e.start||e.start<end||typeof e.fingerprint!=='string'||!(/^[0-9a-f]{8}$/).test(e.fingerprint)||!(e.kind==='image'?imageFormat(e.format):e.kind==='table'?tableFormat(e.format):componentFormat(e.format)))throw Error('文書書式の範囲または設定値が不正です');
  end=e.end;
  if(e.end>text.length||fingerprint(text.slice(e.start,e.end))!==e.fingerprint){if(allowStale)continue;throw Error('文書書式の対象が変更されています');}
  if(Object.keys(e.format).length)entries.push(structuredClone(e));
 }
 return {version:1,entries};
}
class Store{
 constructor(value,body){this.data=validate(value||empty(),body,{allowStale:true});}
 get(kind,start,end,raw){const e=this.data.entries.find(e=>e.kind===kind&&e.start===start&&e.end===end&&e.fingerprint===fingerprint(raw));return e?structuredClone(e.format):null;}
 set(kind,start,end,raw,format){
  const entries=this.data.entries.filter(e=>e.end<=start||e.start>=end);
  if(format&&Object.keys(format).length)entries.push({kind,start,end,fingerprint:fingerprint(raw),format:structuredClone(format)});
  entries.sort((a,b)=>a.start-b.start);this.data={version:1,entries};
 }
 // A structured widget replacement supplies its new format and source.
 // Other edits retain only unchanged, non-overlapping ranges.
 change(start,end,replacement,pending=null,before=''){
  const delta=replacement.length-(end-start),entries=[];
  const old=before.slice(start,end),oldLines=old.split('\n'),newLines=replacement.split('\n');
  const prefix=s=>/^\s*/.exec(s)[0].length;
  const indentationOnly=before&&oldLines.length===newLines.length&&oldLines.every((x,i)=>x.slice(prefix(x))===newLines[i].slice(prefix(newLines[i])));
  const map=(offset,isStart,kind)=>{
    let oldPos=start,newPos=start;
    for(let i=0;i<oldLines.length;i++){
      const length=oldLines[i].length;
      if(offset<=oldPos+length){const ch=offset-oldPos,p=prefix(oldLines[i]),q=prefix(newLines[i]);return newPos+(isStart&&kind==='table'&&ch===0?0:ch>=p?q+ch-p:Math.min(ch,q));}
      oldPos+=length+1;newPos+=newLines[i].length+1;
    }
    return start+replacement.length;
  };
  for(const e of this.data.entries){
   if(e.end<=start)entries.push(e);
   else if(!pending&&e.kind==='table'&&e.start<=start&&end<=e.end&&before&&(start===0||before[start-1]==='\n')&&/^[ \t]*$/.test(old)&&/^[ \t]*$/.test(replacement)){
    const raw=before.slice(e.start,start)+replacement+before.slice(end,e.end);entries.push({...e,end:e.end+delta,fingerprint:fingerprint(raw)});
   }
   else if(e.start>=end)entries.push({...e,start:e.start+delta,end:e.end+delta});
   else if(indentationOnly&&e.start>=start&&e.end<=end&&!pending){
    const a=map(e.start,true,e.kind),b=map(e.end,false,e.kind);
    if(b>a)entries.push({...e,start:a,end:b,fingerprint:fingerprint(replacement.slice(a-start,b-start))});
   }
  }
  this.data={version:1,entries};
  if(pending&&replacement.length)this.set(pending.kind,start,start+replacement.length,replacement,pending.format);
 }
 snapshot(){return structuredClone(this.data);}
}
// Legacy layout dialog contract (string-valued fields) delegates all UI to
// the common Property Grid. Formatting validation and persistence stay here.
function dialog(title,fields,apply){
 return g.FRBPropertyGrid.dialog(title,fields.map(f=>({
  ...f,type:f.type||'text',value:f.value??'',valueType:'string',placeholder:f.placeholder??'自動',
  ...(f.type==='number'?{inputType:'number',min:1,max:10000,step:1}:{})
 })),apply,{className:'frb-layout-settings',canAdd:false});
}
const alignmentOptions=[['','標準'],['left','左寄せ'],['center','中央寄せ'],['right','右寄せ']];
const verticalOptions=[['','標準'],['top','上揃え'],['middle','中央揃え'],['bottom','下揃え']];
g.FRBDocumentLayout={Store,validate,empty,width,pixels,dialog,alignmentOptions,verticalOptions};
})(globalThis);
