// Adapter only: the common FRBLogosEditor owns the UI, completion, and keyboard behavior.
(function () {
  'use strict';
  let prepared;
  const loadedAssets = new Set();
  let catalogSources = new Map(), catalogDocuments = new Map();
  const assets = [
    ['keyboarder','keyboarder_ex_web.css'], ['logos','logos_editor.css'],
    ['keyboarder','keyboarder_ex_web.js'], ['logos','completion.js'],
    ['logos','command_tools.js'], ['logos','logos_editor.js']
  ];
  function assetUrl(group, file) {
    // NativeShell maps just these two component directories. Browser hosts can
    // serve the same canonical files from components/; do not read executable
    // source from the editable Data/workspace or introduce a duplicate copy.
    const native = window.FRBStudioNativeHost?.isAvailable?.() === true;
    const base = native
      ? (group === 'logos' ? 'https://frb-studio-logos-editor.local/' : 'https://frb-studio-keyboarder.local/')
      : (group === 'logos' ? 'components/logos_editor/' : 'components/keyboarder_ex_web/');
    return base + file + '?v=20261217-cross-field-names-v01';
  }
  function loadAsset(group, file) {
    return new Promise((resolve, reject) => {
      const css=file.endsWith('.css');
      const el=document.createElement(css?'link':'script');
      const url=assetUrl(group,file);
      if (css) { el.rel='stylesheet'; el.href=url; }
      else { el.src=url; el.async=false; }
      el.onload=resolve;
      el.onerror=()=>{el.remove();reject(new Error('Logos Editor 資材読込失敗: '+url));};
      document.head.appendChild(el);
    });
  }
  async function prepareAssets() {
    if (!prepared) prepared=(async()=>{
      for(const [group,file] of assets) {
        const key = group + '/' + file;
        if (loadedAssets.has(key)) continue;
        await loadAsset(group,file);
        loadedAssets.add(key);
      }
      if (!window.FRBLogosEditor || !window.FRBKeyboarderExWeb || !window.FRBChoiceCombo) {
        throw new Error('Logos Editor の共有コンポーネントが初期化されていません。');
      }
    })().catch(error=>{prepared=null;throw error;});
    return prepared;
  }
  // Read-only projection of the referenced single-field definition and catalog.
  // Neither the ViewDef nor Data is modified by the generated choices.
  async function prepare({data,fields}={}) {
    await prepareAssets();
    const next = new Map(), documents = new Map(), catalogs = new Map();
    async function readRef(raw) {
      const ref = normalizeRuntimeFieldDefinitionRef(raw);
      if (!ref) throw new Error('Logos候補: JSON参照が未設定です');
      if (!documents.has(ref)) documents.set(ref, await fetchJson(runtimeFieldDefinitionApiPath(ref)));
      return documents.get(ref);
    }
    for (const field of fields??[]) {
      const config = field.edit?.logosCatalogFieldSource;
      const catalogRef = field.edit?.logosCatalogRef;
      if (catalogRef) {
        if (field.edit?.logosCatalog) throw new Error('Logos候補: inlineと参照を同時指定できません');
        const catalog = await readRef(catalogRef);
        if (!Array.isArray(catalog?.qiita?.roots) || !Array.isArray(catalog?.qiita?.definitions) ||
            !catalog?.work?.roots || !catalog?.work?.members) throw new Error('Logos候補Catalog不正: '+catalogRef);
        catalogs.set(catalogRef,catalog);
      }
      if (!config) continue;
      const {refPath,choiceSet} = config;
      if (!refPath || !choiceSet || !(field.edit?.logosCatalog || catalogRef)) throw new Error('Logos候補参照設定が不正です');
      const ref = getByPath(data,refPath);
      const document = await readRef(ref);
      if (document?.document_type !== 'field_definition' || !Array.isArray(document.field_definitions)) {
        throw new Error('Logos候補: 項目定義JSONが不正です: '+ref);
      }
      const options = [], seen = new Set();
      for (const definition of document.field_definitions) {
        const path = definition?.field_path;
        if (typeof path !== 'string' || !/^\$\.[A-Za-z_][A-Za-z0-9_]*(?:\[\])?(?:\.[A-Za-z_][A-Za-z0-9_]*(?:\[\])?)*$/.test(path) || seen.has(path))
          throw new Error('Logos候補: 不正または重複したfield_path: '+path);
        seen.add(path);
        const name = path.slice(2); // Context-relative name, not a JSONPath literal.
        options.push({value:name,label:name,field_path:path,detail:definition.validation_type??''});
      }
      next.set(JSON.stringify(config), options);
    }
    catalogSources = next;
    catalogDocuments = catalogs;
  }
  function catalogFor(field) {
    const ref=field.edit?.logosCatalogRef;
    const catalog=ref?catalogDocuments.get(ref):field.edit?.logosCatalog;
    if(ref&&!catalog)throw new Error('Logos候補Catalog未読込: '+ref);
    const config=field.edit?.logosCatalogFieldSource;
    if(!config)return catalog;
    const options=catalogSources.get(JSON.stringify(config));
    if(!options)throw new Error('Logos候補資材が未読込です');
    return {...catalog,context:{...catalog.context,
      choice_sets:{...catalog.context?.choice_sets,[config.choiceSet]:options}}};
  }
  function factory({field,value,prefix,readonly}) {
    // Search uses a text control, not definition authoring.
    if (prefix === 'search') return createTextLikeControlElement({field,value});
    if (!window.FRBLogosEditor) throw new Error('Logos Editor 資材が未読込です。');
    const element=document.createElement('div');
    element.className='studio-logos-field';
    let control;
    const editor=window.FRBLogosEditor.mount(element,{
      initialValue:value??'',disabled:!!readonly,label:field.caption??field.field,
      placeholder:field.edit?.placeholder??'Logos記述...',
      // A caller supplies the existing catalog or a reference. No execution
      // service or persistence store is introduced.
      catalog:catalogFor(field),
      onChange(_value, origin) {
        // The normal native input event already reaches the Studio form. Other
        // editor operations insert a value programmatically and must announce it.
        if (origin==='input'||!control) return;
        control.dispatchEvent(new Event('input',{bubbles:true}));
        if (origin==='selection'||origin==='programmatic') {
          control.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
    });
    control=editor.getControlElement();
    return {element,control,setValue:v=>editor.setValue(v),destroy:()=>editor.destroy()};
  }
  factory.prepare=prepare;
  registerFieldControl('logos-editor',factory);
})();
