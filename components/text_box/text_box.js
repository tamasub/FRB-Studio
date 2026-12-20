(function(g){'use strict';
// TextBox adds only a named strategy. No host, file access, or dispatch branching.
// Native single-line text input is the already-proven shared string field.
// The item definition carries the Validation Type asset id; the check itself
// belongs to the Logos single-item check routine, never to this component.
const R=g.FRBFieldRegistry;
R.register({
 type:'text',fence:'textbox',label:'TextBox',defaultField:'text_value',
 defaults:{caption:'テキスト'},
 defaultValidationType:'studio.string.single_line',
 configKeys:['validation_type','constraint_overrides','item_definition'],
 propertyDefinitions:[{key:'placeholder',label:'プレースホルダー',type:'text',defaultValue:'',validation_type:'studio.string.single_line'},{key:'item_definition',label:'項目定義',type:'text',editor:'combo',allowCustom:true,choices:[],defaultValue:'',validation_type:'studio.string.single_line'}],
 mount:(host,options)=>g.FRBStringField.mount(host,options)
});
})(globalThis);
