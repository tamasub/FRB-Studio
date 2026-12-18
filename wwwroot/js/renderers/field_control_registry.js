// v0.5-registry: Field control renderer registry.
// Field type/control selection is centralized here instead of growing createInput branches forever.

const FieldControlRegistry = createNamedRegistry('FieldControlRegistry');

function registerFieldControl(name, factory, aliases=[]) {
  return FieldControlRegistry.register(name, factory, { aliases });
}

function explicitFieldEditorKey(field) {
  const editor = String(field?.editor ?? field?.edit?.editor ?? '').trim();
  if (editor) return editor;

  const control = String(field?.control ?? field?.edit?.control ?? '').trim();
  if (control && !['radio', 'listbox'].includes(control)) return control;
  return '';
}

function fieldControlRegistryKey(field) {
  if (wantsRadioControl(field)) return 'radio';

  // v0.17.6-pluginhost-mvp:
  // type は値の形、editor は触り方。
  // Plugin FieldEditor は type ではなく editor/control の明示指定を優先する。
  const explicitEditor = explicitFieldEditorKey(field);
  if (explicitEditor) return explicitEditor;

  return String(field?.type ?? 'text').trim() || 'text';
}

function createFieldControlElement(context) {
  const field = context.field ?? {};
  const key = fieldControlRegistryKey(field);
  const factory = FieldControlRegistry.get(key) ?? FieldControlRegistry.get('text');
  if (!factory) throw new Error(`FieldControlRegistry: 未登録のfield controlです: ${key}`);
  return factory(context);
}

// Composite field editors retain one native value control; the decorated element is
// only the presentation container. Unmodified native factories still return an element.
async function prepareFieldControlsForViewDef(def, data) {
  const required = new Map();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (typeof node.field === 'string') {
      const factory = FieldControlRegistry.get(fieldControlRegistryKey(node));
      if (typeof factory?.prepare === 'function') {
        if (!required.has(factory)) required.set(factory, []);
        required.get(factory).push(node);
      }
    }
    Object.values(node).forEach(visit);
  }
  visit(def);
  for (const [factory, fields] of required) await factory.prepare({def, data, fields});
}

function disposeFieldControlEditors(root) {
  root?.querySelectorAll('[data-field]').forEach(control => {
    const adapter = control._studioFieldEditor;
    if (adapter) {
      delete control._studioFieldEditor;
      adapter.destroy?.();
    }
  });
}

function fieldControlOwnsEnter(target) {
  if (target?.closest?.('[data-frb-editor-enter]')) return true;
  const popup = target?.closest?.('[role="listbox"]');
  if (!popup?.id) return false;
  return [...target.ownerDocument.querySelectorAll('[data-frb-editor-enter] [aria-controls]')]
    .some(control => control.getAttribute('aria-controls') === popup.id);
}
