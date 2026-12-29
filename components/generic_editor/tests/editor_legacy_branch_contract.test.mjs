import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// editor.js is a browser module (imports + DOM at load), so this
// contract is asserted on its source plus an extracted gather() run.
// The contract (2026-12-29, tamasub): no legacy type branch in
// buildField, unknown types fail loudly, gather() does no host-side
// type conversion. objectArray stays in editor.js for now.
const here=path.dirname(fileURLToPath(import.meta.url));
const source=fs.readFileSync(path.join(here,'..','editor.js'),'utf8');

test('buildField has no legacy boolean/select/stringArray/text branch',()=>{
  for(const pattern of [
    /field\.type==='boolean'/,
    /field\.type==='select'/,
    /field\.type==='stringArray'/,
    /field\.type==='number'\?'number':'text'/,
    /createElement\('select'\)/,
    /querySelector\('select'\)/,
  ]) assert.doesNotMatch(source,pattern,String(pattern));
});

test('unknown type / refused field is a loud error, not a text input',()=>{
  assert.match(source,/未対応のField Type/);
  assert.match(source,/field\.control\?` \(control: \$\{field\.control\}\)`/);
  // The throw sits after the registry strategy and objectArray paths.
  const strategyAt=source.indexOf('FRBFieldRegistry?.get(field.type)');
  const objectArrayAt=source.indexOf("field.type==='objectArray'");
  const throwAt=source.indexOf('未対応のField Type');
  assert.ok(strategyAt>=0&&objectArrayAt>strategyAt&&throwAt>objectArrayAt);
});

test('objectArray remains hosted by editor.js (left as-is)',()=>{
  assert.match(source,/mountObjectArray\(field,wrap,value,changed\)/);
});

test('gather() performs no boolean/number/stringArray conversion',()=>{
  const gather=source.slice(source.indexOf('  gather() {'),source.indexOf('  gatherLayout()'));
  assert.doesNotMatch(gather,/field\.type===/);
  assert.doesNotMatch(gather,/Number\(value\)/);
  assert.doesNotMatch(gather,/value\.split/);
  // Required-string and validity gates stay.
  assert.match(gather,/必須入力です/);
  assert.match(gather,/checkValidity\(\)/);
});

test('extracted gather() passes typed component values through unchanged',()=>{
  const start=source.indexOf('  gather() {');
  const end=source.indexOf('  gatherLayout()');
  const body=source.slice(start,end).trim()
    .replace(/^gather\(\) \{/,'').replace(/\}$/,'');
  const setPath=(obj,key,value)=>{obj[key]=value;};
  const atPath=(obj,key)=>obj[key];
  const run=new Function('setPath','atPath',`return function(){${body}}`)(setPath,atPath);
  const editor={
    legacyTitleField:null,original:{},
    inputs:new Map([
      ['flag',{field:{field:'flag',type:'boolean'},getValue:()=>false,checkValidity:()=>true}],
      ['count',{field:{field:'count',type:'number'},getValue:()=>-1,checkValidity:()=>true}],
      ['exts',{field:{field:'exts',type:'stringArray'},getValue:()=>['.md','.txt'],checkValidity:()=>true}],
      ['mode',{field:{field:'mode',type:'combobox'},getValue:()=>'registered',checkValidity:()=>true}],
    ]),
  };
  assert.deepEqual(run.call(editor),{
    flag:false,count:-1,exts:['.md','.txt'],mode:'registered',
  });
});

test('extracted gather() still rejects invalid / empty required input',()=>{
  const start=source.indexOf('  gather() {');
  const end=source.indexOf('  gatherLayout()');
  const body=source.slice(start,end).trim()
    .replace(/^gather\(\) \{/,'').replace(/\}$/,'');
  const setPath=(obj,key,value)=>{obj[key]=value;};
  const run=new Function('setPath','atPath',`return function(){${body}}`)(setPath,(o,k)=>o[k]);
  const invalid={legacyTitleField:null,original:{},inputs:new Map([
    ['count',{field:{field:'count',type:'number',caption:'数'},getValue:()=>null,checkValidity:()=>false}],
  ])};
  assert.throws(()=>run.call(invalid),/入力値を確認してください/);
  const empty={legacyTitleField:null,original:{},inputs:new Map([
    ['name',{field:{field:'name',type:'text',caption:'名前',edit:{required:true}},getValue:()=>'  ',checkValidity:()=>true}],
  ])};
  assert.throws(()=>run.call(empty),/必須入力です/);
});
