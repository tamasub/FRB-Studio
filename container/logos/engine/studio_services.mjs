// Thin transport to existing Studio services. No independent validation/search implementation.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const studio = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const context = vm.createContext({});
function load(relative) {vm.runInContext(fs.readFileSync(path.join(studio,relative),'utf8'),context,{filename:relative,timeout:3000});}
const request=JSON.parse(fs.readFileSync(0,'utf8'));
if(request.operation==='validate') {
  for(const name of ['definition_verification_common.js','field_contract_resolver.js','definition_value_validator.js']) load('wwwroot/js/services/definition/'+name);
  const registry=JSON.parse(fs.readFileSync(path.join(studio,'data/json/config/validation_type_registry_v0_1.json'),'utf8'));
  const resolver=new context.FieldContractResolver(registry), validator=new context.DefinitionValueValidator();
  const results=request.checks.map(({definition,value,state})=>{
    if(!registry.validation_type_definitions.some(d=>d.id===definition.validation_type&&d.status==='active')) throw Error('Validation Type is not active: '+definition.validation_type);
    return validator.validate(resolver.resolve(definition),{state,value});
  });
  process.stdout.write(JSON.stringify(results));
} else if(request.operation==='filter') {
  load('wwwroot/js/responsibilities/smart_search_engine.js');
  const where=request.where;
  if(where.operator!=='equals') throw Error('Unsupported WhereDef operator');
  // The existing evaluator owns case-insensitive exact matching.
  const ast=context.StudioSmartSearch.parse(`${where.field}==${JSON.stringify(where.value)}`,[{field:where.field,type:'text'}]);
  process.stdout.write(JSON.stringify(request.rows.flatMap((row,index)=>context.StudioSmartSearch.evaluate(row,ast)?[index]:[])));
} else throw Error('Unknown Studio service');
