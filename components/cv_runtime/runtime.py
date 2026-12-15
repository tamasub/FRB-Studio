"""Resolve registered references and execute Condition then Value. No business branching in CV."""
from copy import deepcopy


def ref(definition):
    return {key: definition[key] for key in ('def_type','id')}


class CVRuntime:
    def __init__(self, catalog, executors):
        self.catalog = catalog
        self.executors = executors
        self.defs = {}
        for definition in catalog['defs']:
            key = definition['id']
            if key in self.defs:
                raise ValueError('重複Def: '+key)
            self.defs[key] = definition
        self.resolve(catalog['cv_default_condition'])

    def resolve(self, reference):
        if not isinstance(reference, dict) or set(reference) != {'def_type','id'}:
            raise ValueError('Def参照が不正です')
        definition = self.defs.get(reference['id'])
        if definition is None or ref(definition) != reference:
            raise ValueError('未登録Def: '+str(reference))
        return definition

    def initial(self):
        return {'condition': deepcopy(self.catalog['cv_default_condition']), 'value': None}

    def check_condition(self, condition, value):
        selected = self.resolve(condition)
        definition = self.resolve(value)
        explicit = (definition.get('condition_ref') == condition and
                    selected.get('result') is not None and selected.get('result') == definition.get('input_kind'))
        if (selected['def_type'] not in ('WhereDef','SearchDef') and not explicit) or definition['def_type'] not in ('ActionDef','ExpressionDef'):
            raise ValueError('CVの配置契約違反')
        if 'condition_ref' in definition and definition['condition_ref'] != condition:
            raise ValueError('Action入力契約: 許容されないCondition')

    def executeDef(self, input, reference):
        definition = self.resolve(reference)
        executor = self.executors.get(definition.get('executor'))
        if executor is None:
            raise ValueError('未登録Executor: '+str(reference))
        return executor(input, definition)

    def CV(self, input, condition, value):
        selected = self.executeDef(input, condition)
        return self.executeDef(selected, value)
