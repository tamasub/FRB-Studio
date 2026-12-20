(function(g){'use strict';
// TextBox adds only a named strategy. No host, file access, or dispatch branching.
// Native single-line text input is the already-proven shared string field.
const R=g.FRBFieldRegistry;
R.register({
 type:'text',fence:'textbox',label:'TextBox',defaultField:'text_value',
 defaults:{caption:'テキスト'},
 propertyDefinitions:[{key:'placeholder',label:'プレースホルダー',type:'text',defaultValue:'',validate:R.validateString}],
 validateValue:R.validateSingleLineString,
 mount:(host,options)=>g.FRBStringField.mount(host,options)
});
})(globalThis);
