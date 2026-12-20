import {readAssetJsonSync} from '../../../wwwroot/js/components/common_named_asset_resolver/asset_sources.mjs';
// Thin transport to existing Studio services. No independent validation/search implementation.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const studio = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const context = vm.createContext({});
function load(relative) {vm.runInContext(fs.readFileSync(path.join(studio,relative),'utf8'),context,{filename:relative,timeout:3000});}
load('wwwroot/js/components/common_named_asset_resolver/common_named_asset_resolver.js');
const request=JSON.parse(fs.readFileSync(0,'utf8'));
if(request.operation==='validate') {
  for(const name of ['definition_verification_common.js','field_contract_resolver.js','definition_value_validator.js']) load('wwwroot/js/services/definition/'+name);
  const registry=readAssetJsonSync('studio.validation_type.registry',{studioRoot:studio});
  const resolver=new context.FieldContractResolver(registry), validator=new context.DefinitionValueValidator();
  const results=request.checks.map(({definition,value,state})=>{
    if(!registry.validation_type_definitions.some(d=>d.id===definition.validation_type&&d.status==='active')) throw Error('Validation Type is not active: '+definition.validation_type);
    return validator.validate(resolver.resolve(definition),{state,value});
  });
  process.stdout.write(JSON.stringify(results));
} else if(request.operation==='resolve_compare_registration') {
  for(const name of ['definition_verification_common.js','field_contract_resolver.js','definition_value_validator.js',
    'definition_document_validator.js','cross_field_verification_service.js','cross_field_relation_evaluator.js'])
    load('wwwroot/js/services/definition/'+name);
  const registry=readAssetJsonSync('studio.validation_type.registry',{studioRoot:studio});
  const resolver=new context.CrossFieldVerificationService({registry});
  const resolution=resolver.resolve(request.constraint,request.field_definition_document);
  // OPTIONAL date bounds are not authored in the FFT sample. Preserve PARTIAL
  // as resolution evidence; never fabricate a bound or skip an unresolved
  // required/policy constraint. The common evaluator validates actual operands.
  const optionalDateBoundsOnly=contract=>contract?.value_family==='date' &&
    contract.constraint_resolutions.filter(c=>c.status!=='RESOLVED').every(c=>
      c.status==='UNRESOLVED' && c.required_by_validation_type===false &&
      ['minimum_date','maximum_date'].includes(c.constraint));
  const canEvaluate=resolution.status==='READY' ||
    (resolution.status==='PARTIAL' && [resolution.left_contract,resolution.right_contract]
      .every(c=>c?.resolution_status==='READY'||optionalDateBoundsOnly(c)));
  if(!canEvaluate){
    process.stdout.write(JSON.stringify({resolution,actual:{outcome:'UNRESOLVED',reason_code:'CROSS_FIELD_RESOLUTION_NOT_READY'}}));
  } else {
    function input(fieldPath) {
      // Registration v0.1 compares one scalar per operand. Array pairing is not inferred.
      if(fieldPath.includes('[]'))throw Error('配列の比較スコープは未定義です: '+fieldPath);
      const enumerated=context.definitionDocumentEnumerateInputs(request.document,fieldPath);
      if(enumerated.issues.length||enumerated.inputs.length!==1)throw Error('比較項目の実体が一意ではありません: '+fieldPath);
      return enumerated.inputs[0].input;
    }
    const operands={left:input(resolution.left_field_path),right:input(resolution.right_field_path)};
    const actual=new context.CrossFieldRelationEvaluator().evaluate(resolution,{input:operands});
    process.stdout.write(JSON.stringify({resolution,actual,operands}));
  }
} else if(request.operation==='filter') {
  load('wwwroot/js/responsibilities/smart_search_engine.js');
  const where=request.where;
  if(where.operator!=='equals') throw Error('Unsupported WhereDef operator');
  // The existing evaluator owns case-insensitive exact matching.
  const ast=context.StudioSmartSearch.parse(`${where.field}==${JSON.stringify(where.value)}`,[{field:where.field,type:'text'}]);
  process.stdout.write(JSON.stringify(request.rows.flatMap((row,index)=>context.StudioSmartSearch.evaluate(row,ast)?[index]:[])));
} else throw Error('Unknown Studio service');
