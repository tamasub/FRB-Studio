// studio_work_0268 / Step 1: Search expression parser and evaluator for JSON rows.
// UI/DOM independent. Existing individual SearchFilter criteria remain unchanged.
// Contract: whitespace AND, OR, parentheses, Field=Value and typed operators.
var StudioSmartSearch = (function () {
  'use strict';

  const OPERATOR = Object.freeze({
    '=': 'default', '==': 'exact', '!=': 'not_default', '=!': 'not_default',
    '>': 'gt', '<': 'lt', '>=': 'gte', '=>': 'gte', '<=': 'lte', '=<': 'lte'
  });
  const COMPARATORS = ['==', '!=', '=!', '>=', '=>', '<=', '=<', '=', '>', '<'];
  const ORDERED_FAMILIES = new Set(['number', 'date', 'datetime', 'instant']);
  const PERIOD_FAMILIES = new Set(['date', 'datetime']);

  function error(code, message, offset=0) {
    const err = new Error(message);
    err.name = 'StudioSmartSearchError';
    err.code = code;
    err.offset = offset;
    return err;
  }

  // Quotes delimit whitespace/brackets ONLY at a value or token boundary.
  // An apostrophe inside O'Reilly is literal, not the start of a quoted string.
  function tokenize(source, fieldSyntax=true, draft=false) {
    const tokens = [];
    let i = 0;
    while (i < source.length) {
      if (/\s/u.test(source[i])) { i++; continue; }
      const start = i;
      if (source[i] === '(' || source[i] === ')') {
        tokens.push({type: source[i], value: source[i], offset:start}); i++; continue;
      }
      if (fieldSyntax) {
        const fieldToken = readFieldToken(source, i, draft);
        if (fieldToken) { tokens.push(fieldToken); i=fieldToken.end; continue; }
      }
      let value = '', quoted = false, operatorOutsideQuote = false, atSegmentStart = true;
      while (i < source.length && !/\s/u.test(source[i]) && source[i] !== '(' && source[i] !== ')') {
        const c = source[i];
        if ((c === '"' || c === "'") && atSegmentStart) {
          const quote = c;
          quoted = true;
          i++;
          let closed = false;
          while (i < source.length) {
            if (source[i] === '\\' && (source[i+1] === quote || source[i+1] === '\\')) {
              value += source[i+1]; i += 2;
            } else if (source[i] === quote) { i++; closed = true; break; }
            else value += source[i++];
          }
          if (!closed) throw error('UNCLOSED_QUOTE', '引用符が閉じられていません', start);
          atSegmentStart = false;
        } else {
          value += c;
          if ('=!<>'.includes(c)) operatorOutsideQuote = true;
          i++;
          atSegmentStart = c === '=' || c === '!' || c === '<' || c === '>';
        }
      }
      if (!value && !quoted) throw error('EMPTY_TOKEN', '空の検索語です', start);
      const type = !quoted && /^or$/i.test(value) ? 'OR'
        : !quoted && /^and$/i.test(value) ? 'AND' : 'TERM';
      tokens.push({type, value, offset:start, literalQuoted:quoted && !operatorOutsideQuote, raw:source.slice(start,i)});
    }
    return tokens;
  }

  // Field-scoped comma lists are syntax sugar for the existing scalar OR.
  // Keep quotes/escapes and the original value offsets for the shared editor.
  function readFieldToken(source, start, draft=false) {
    const head=/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s()"'!=<>]+)\s*(===|!==|==|!=|=!|>=|=>|<=|=<|=|>|<)\s*/u.exec(source.slice(start));
    if (!head) return null;
    const [,name,op]=head;
    const valueStart=start+head[0].length;
    const multi=op==='='||op==='==';
    let i=valueStart;
    const atoms=[];
    while (true) {
      const atomStart=i;
      let value='', quote=null, closed=true;
      if (source[i]==='"'||source[i]==="'") {quote=source[i++];closed=false;}
      while(i<source.length) {
        const c=source[i];
        if(quote&&!closed){
          if(c==='\\'&&(source[i+1]===quote||source[i+1]==='\\')){value+=source[i+1];i+=2;continue;}
          if(c===quote){i++;closed=true;continue;}
          value+=c;i++;continue;
        }
        if(/\s/u.test(c)||c==='('||c===')'||(multi&&c===','))break;
        value+=c;i++;
      }
      if(!closed&&!draft)throw error('UNCLOSED_QUOTE','引用符が閉じられていません',atomStart);
      const raw=source.slice(atomStart,i);
      atoms.push({raw,value,start:atomStart,end:i,quoted:!!quote,closed});
      let j=i;while(j<source.length&&/\s/u.test(source[j]))j++;
      if(!multi||source[j]!==',')break;
      i=j+1;while(i<source.length&&/\s/u.test(source[i]))i++;
    }
    const hasList=atoms.length>1;
    if(!draft&&hasList&&atoms.some(a=>!a.raw))throw error('MISSING_VALUE','カンマの前後に検索値を指定してください',start);
    // Preserve the existing scalar parser, including strict JSON literals,
    // date periods, empty-string and typed comparisons.
    const scalar=atom=>{
      const token=tokenize(name+op+atom.raw,false)[0];
      return {...token,offset:start};
    };
    const first=(!draft||atoms[0].closed)?scalar(atoms[0]):{type:'TERM',value:name+op+atoms[0].value,raw:name+op+atoms[0].raw,offset:start};
    // "field= OR ..." must not silently consume a Boolean operator as a value.
    if(!draft&&!hasList&&!atoms[0].quoted&&/^(or|and)$/i.test(atoms[0].raw)&&/\s/u.test(head[0].at(-1)))
      throw error('MISSING_VALUE',`検索値を指定してください: ${name}`,start);
    return {...first,end:i,fieldSyntax:{name,op,valueStart,atoms,multi},
      ...(hasList&&!draft?{alternatives:atoms.map(scalar)}:{})};
  }

  function completionContext(source) {
    try {
      const last=tokenize(String(source),true,true).at(-1);
      if(last?.fieldSyntax&&last.end===source.length)return {...last.fieldSyntax, start:last.offset,end:last.end};
    } catch { /* unfinished free-text quote: no field completion */ }
    return null;
  }

  function familyFor(field) {
    const explicit = String(field?.value_family ?? field?.valueFamily ?? field?.resolved_value_family ?? '').toLowerCase();
    const type = String(field?.type ?? '').toLowerCase();
    const validation = String(field?.validation_type ?? '').toLowerCase();
    const family = explicit || (
      /^(studio\.)?(number|integer|float|decimal)(\.|$)/.test(validation) ? 'number' :
      /^(studio\.)?datetime(\.|$)/.test(validation) ? 'datetime' :
      /^(studio\.)?instant(\.|$)/.test(validation) ? 'instant' :
      /^(studio\.)?date(\.|$)/.test(validation) ? 'date' :
      /^(studio\.)?boolean(\.|$)/.test(validation) ? 'boolean' : type
    );
    if (['number', 'integer', 'float', 'decimal'].includes(family)) return 'number';
    if (['date','datetime','instant','boolean','select'].includes(family)) return family;
    return 'string';
  }

  function fieldIndex(fields) {
    const map = new Map();
    for (const field of (Array.isArray(fields) ? fields : [])) {
      if (!field?.field) continue;
      const names = [field.field, field.caption, field.label].filter(Boolean);
      for (const name of new Set(names.map(x=>String(x).trim().toLowerCase()))) {
        const arr = map.get(name) ?? [];
        if (!arr.includes(field)) arr.push(field);
        map.set(name, arr);
      }
    }
    return map;
  }

  function resolveField(name, index, offset) {
    const found = index.get(String(name).trim().toLowerCase()) ?? [];
    if (!found.length) throw error('UNKNOWN_FIELD', `検索項目が見つかりません: ${name}`, offset);
    const distinct = new Set(found.map(x=>String(x.field)));
    if (distinct.size > 1) throw error('AMBIGUOUS_FIELD', `検索項目名が重複しています: ${name}（項目IDを指定してください）`, offset);
    return found[0];
  }

  function parseTerm(token, index, parseValue, dateOptions) {
    const text = token.value;
    if (token.literalQuoted) return {kind:'text', value:text.toLowerCase()};
    // Typed scalar equality for lossless drill-down. Unlike ==, this compares
    // the stored value (case/type sensitive), and groups null/missing together.
    // Read the original token: the usual lexer intentionally strips quotes.
    const strict = /^("(?:[^"\\]|\\.)*"|[^\s()"'!=<>]+)===(.*)$/u.exec(token.raw ?? '');
    if (strict) {
      const [, rawName, rawValue] = strict;
      let name, value;
      try { name=rawName.startsWith('"')?JSON.parse(rawName):rawName; }
      catch { throw error('INVALID_VALUE','厳密一致の項目名が不正です',token.offset); }
      if (!rawValue) throw error('MISSING_VALUE', `検索値を指定してください: ${name}`,token.offset);
      try { value=JSON.parse(rawValue); }
      catch { throw error('INVALID_VALUE','厳密一致（===）にはJSONのスカラー値を指定してください',token.offset); }
      if (value!==null && !['string','boolean','number'].includes(typeof value) || typeof value==='number' && !Number.isFinite(value))
        throw error('INVALID_VALUE','厳密一致（===）には有限のスカラー値を指定してください',token.offset);
      const exactId=(index.get(String(name).trim().toLowerCase())??[]).find(f=>f.field===name);
      const field=exactId??resolveField(name,index,token.offset);
      return {kind:'scalar_exact',field:field.field,value};
    }
    // Quoted empty strings are intentional values, not unfinished input.
    // Preserve this distinction before the ordinary lexer loses the quotes.
    const empty = /^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s()"'!=<>]+)(==|!=|=!|=)(["'])\3$/u.exec(token.raw ?? '');
    if (empty) {
      const name=token.value.slice(0,-empty[2].length);
      const field=resolveField(name,index,token.offset);
      return {kind:'empty_value',field:field.field,negated:empty[2]==='!='||empty[2]==='=!'};
    }
    const notNull = /^("(?:[^"\\]|\\.)*"|[^\s()"'!=<>]+)!==null$/u.exec(token.raw ?? '');
    if (notNull) {
      const name=notNull[1].startsWith('"')?JSON.parse(notNull[1]):notNull[1];
      const field=resolveField(name,index,token.offset);
      return {kind:'not_null',field:field.field};
    }
    // Comparator belongs to a field-specific search. No comparator = cross-field search.
    const match = /^(.+?)(==|!=|=!|>=|=>|<=|=<|=|>|<)(.*)$/u.exec(text);
    if (!match) return {kind:'text', value:text.toLowerCase()};
    const [, name, spelling, rest] = match;
    const field = resolveField(name, index, token.offset);
    const family = familyFor(field);
    const operator = OPERATOR[spelling];
    let value = rest;
    if (!value) {
      const next = parseValue();
      if (!next) throw error('MISSING_VALUE', `検索値を指定してください: ${name}`, token.offset);
      if (next.literalQuoted && next.value==='' && ['default','exact','not_default'].includes(operator))
        return {kind:'empty_value',field:field.field,negated:operator==='not_default'};
      if (!next.value) throw error('MISSING_VALUE', `検索値を指定してください: ${name}`, token.offset);
      value = next.value;
    }
    const node = {kind:'field', field:field.field, family, operator, value, fieldDef:field};
    const asPeriod = text => PERIOD_FAMILIES.has(family) ? parseDatePeriod(text, family, dateOptions) : null;
    if (value.includes('..') && (operator === 'default' || operator === 'exact') && ORDERED_FAMILIES.has(family)) {
      if (value.indexOf('..') !== value.lastIndexOf('..')) throw error('INVALID_RANGE', `範囲指定が不正です: ${text}`, token.offset);
      const [from, to] = value.split('..');
      if (!from && !to) throw error('INVALID_RANGE', '範囲の開始値または終了値を指定してください', token.offset);
      const fromPeriod = from ? asPeriod(from) : null;
      const toPeriod = to ? asPeriod(to) : null;
      const fromValue = from ? (PERIOD_FAMILIES.has(family) ? fromPeriod?.start : comparable(from,family)) : null;
      const toValue = to ? (PERIOD_FAMILIES.has(family) ? toPeriod?.endExclusive : comparable(to,family)) : null;
      if ((from && fromValue == null) || (to && toValue == null)) {
        throw error('INVALID_RANGE', `範囲指定の値が不正です: ${text}`, token.offset);
      }
      if (from && to && (PERIOD_FAMILIES.has(family) ? fromValue >= toValue : fromValue > toValue)) {
        throw error('REVERSED_RANGE', `開始値が終了値を超えています: ${text}`, token.offset);
      }
      node.kind = 'range'; node.from = from; node.to = to;
      if (PERIOD_FAMILIES.has(family)) {
        node.lower = fromValue; node.upperExclusive = toValue;
      }
    } else if (PERIOD_FAMILIES.has(family)) {
      node.period = asPeriod(value);
      if (!node.period) throw error('INVALID_VALUE', `日付・日時の検索値が不正です: ${name}=${value}`, token.offset);
    } else if (ORDERED_FAMILIES.has(family) && comparable(value,family) == null) {
      throw error('INVALID_VALUE', `数値・日付の検索値が不正です: ${name}=${value}`,token.offset);
    } else if (family === 'boolean' && boolValue(value) == null) {
      throw error('INVALID_VALUE', `Boolean検索値が不正です: ${name}=${value}`,token.offset);
    }
    if (['gt','gte','lt','lte'].includes(operator) && !ORDERED_FAMILIES.has(family)) {
      throw error('INCOMPATIBLE_OPERATOR', `この項目型では大小比較できません: ${name}`,token.offset);
    }
    return node;
  }

  function parse(query, fields=[], options={}) {
    const tokens = tokenize(String(query ?? ''));
    const index = fieldIndex(fields);
    let pos = 0;
    if (!tokens.length) return {kind:'all'};
    function primary() {
      const t = tokens[pos];
      if (!t || t.type === 'OR' || t.type === 'AND' || t.type === ')') {
        throw error('MISSING_OPERAND', '検索条件が不足しています', t?.offset ?? String(query).length);
      }
      if (t.type === '(') {
        pos++;
        const expression = orExpression();
        if (tokens[pos]?.type !== ')') throw error('UNCLOSED_PAREN', '閉じ括弧 ) がありません',t.offset);
        pos++;
        return expression;
      }
      pos++;
      if(t.alternatives) {
        const nodes=t.alternatives.map(atom=>parseTerm(atom,index,()=>null,options.date_search ?? options.dateSearch ?? options));
        return nodes.reduce((left,right)=>({kind:'or',left,right}));
      }
      return parseTerm(t, index, () => {
        const next = tokens[pos];
        if (!next || next.type !== 'TERM') return null;
        pos++;
        return next;
      }, options.date_search ?? options.dateSearch ?? options);
    }
    function andExpression() {
      let left = primary();
      while (pos < tokens.length && tokens[pos].type !== ')' && tokens[pos].type !== 'OR') {
        if (tokens[pos].type === 'AND') {
          const current = tokens[pos++];
          if (!tokens[pos] || ['AND','OR',')'].includes(tokens[pos].type)) {
            throw error('MISSING_OPERAND','ANDの右側に検索条件がありません',current.offset);
          }
        }
        left = {kind:'and', left, right:primary()};
      }
      return left;
    }
    function orExpression() {
      let left = andExpression();
      while (tokens[pos]?.type === 'OR') {
        const current = tokens[pos++];
        if (!tokens[pos] || ['OR','AND',')'].includes(tokens[pos].type)) {
          throw error('MISSING_OPERAND','ORの右側に検索条件がありません',current.offset);
        }
        left = {kind:'or', left, right:andExpression()};
      }
      return left;
    }
    const ast = orExpression();
    if (pos !== tokens.length) throw error('UNEXPECTED_TOKEN', `予期しない構文です: ${tokens[pos].value}`,tokens[pos].offset);
    return ast;
  }

  function validParts(y,m,d,h=0,min=0,s=0,ms=0) {
    const date = new Date(Date.UTC(y,m-1,d,h,min,s,ms));
    return date.getUTCFullYear()===y && date.getUTCMonth()===m-1 && date.getUTCDate()===d && date.getUTCHours()===h && date.getUTCMinutes()===min && date.getUTCSeconds()===s && date.getUTCMilliseconds()===ms;
  }
  // Type-aware precision periods. Search tokens are local wall-clock values (UTC
  // arithmetic is used ONLY to avoid host timezone/DST dependence); the data is
  // never mutated. "instant" remains a distinct timezone-aware exact value type.
  function parseDatePeriod(raw, family, settings={}) {
    let text = String(raw ?? '').trim();
    // Completion can return an ISO datetime directly from the row. Use the
    // same wall-clock semantics as comparable(datetime), not UTC conversion.
    if (family === 'datetime' && /[T_ ]\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) {
      if (comparable(text, family) == null) return null;
      text = text.replace(/(?:Z|[+-]\d{2}:\d{2})$/i, '');
    }
    const config = settings && typeof settings === 'object' ? settings : {};
    const mode = config.year_mode ?? config.yearMode ?? 'fiscal';
    const fiscalMonth = config.fiscal_year_start_month ?? config.fiscalYearStartMonth ?? 4;
    if (!['fiscal','calendar'].includes(mode) || !Number.isInteger(fiscalMonth) || fiscalMonth < 1 || fiscalMonth > 12) return null;
    const compact = /^(\d{4})(?:(\d{2})(?:(\d{2})(?:_(\d{2})(?:(\d{2})(\d{2})?|))?)?)?$/.exec(text);
    // Above optional hour/minute/second: no one-digit fragments.
    const delimited = /^(\d{4})[-\/.](\d{2})[-\/.](\d{2})(?:[T_ ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(text);
    const m = compact || delimited;
    if (!m) return null;
    const [year, monthToken, dayToken, hourToken, minuteToken, secondToken, milliToken] = [Number(m[1]), m[2], m[3], m[4], m[5], m[6], m[7]];
    if (year < 1000 || year > 9998) return null;
    if (family==='date' && hourToken != null) return null;
    if (hourToken != null && dayToken == null) return null;
    if (minuteToken != null && hourToken == null) return null;
    if (secondToken != null && minuteToken == null) return null;
    const month = monthToken == null ? (mode === 'fiscal' ? fiscalMonth : 1) : Number(monthToken);
    const day = dayToken == null ? 1 : Number(dayToken);
    const hour = Number(hourToken ?? 0), minute = Number(minuteToken ?? 0), second = Number(secondToken ?? 0);
    const millisecond = Number((milliToken ?? '0').padEnd(3,'0'));
    if (!validParts(year,month,day,hour,minute,second,millisecond)) return null;
    const start = Date.UTC(year,month-1,day,hour,minute,second,millisecond);
    let endExclusive;
    if (milliToken != null) endExclusive = start + (10**(3-milliToken.length));
    else if (secondToken != null) endExclusive = start + 1000;
    else if (minuteToken != null) endExclusive = start + 60000;
    else if (hourToken != null) endExclusive = start + 3600000;
    else if (dayToken != null) endExclusive = Date.UTC(year,month-1,day+1);
    else if (monthToken != null) endExclusive = Date.UTC(year,month,1);
    else endExclusive = Date.UTC(year+1,month-1,1);
    return {start, endExclusive};
  }

  function comparable(raw,family) {
    if (raw == null || raw === '') return null;
    if (family === 'number') {
      const text = String(raw).trim();
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
      const n = Number(text); return Number.isFinite(n) ? n : null;
    }
    const text = String(raw).trim();
    if (family === 'date') {
      const m = /^(\d{4})[-\/.](\d{2})[-\/.](\d{2})$/.exec(text) || /^(\d{4})(\d{2})(\d{2})$/.exec(text);
      if (!m) return null;
      const parts=m.slice(1).map(Number);
      return validParts(...parts) ? Date.UTC(parts[0],parts[1]-1,parts[2]) : null;
    }
    if (family === 'datetime') {
      // Existing Studio JSON contains a mixture of date-only, local datetime and
      // ISO datetimes with offsets, even under the same ViewDef datetime field.
      // Search periods are *wall-clock* periods. Preserve the calendar/time as
      // written in the JSON instead of converting +09:00 values into UTC.
      // The instant family above/below remains responsible for absolute instants.
      const m = /^(\d{4})[-\/.](\d{2})[-\/.](\d{2})(?:[T_ ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/i.exec(text)
        || /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})?$/.exec(text);
      if (!m) return null;
      const [y,mo,d,h,mi,s,ms] = [Number(m[1]),Number(m[2]),Number(m[3]),Number(m[4]??0),Number(m[5]??0),Number(m[6]??0),Number((m[7]??'0').padEnd(3,'0'))];
      const zone = m[8];
      if (zone && zone.toUpperCase() !== 'Z') {
        const hours = Number(zone.slice(1,3)), minutes = Number(zone.slice(4,6));
        if (hours > 14 || minutes > 59 || (hours === 14 && minutes !== 0)) return null;
      }
      return validParts(y,mo,d,h,mi,s,ms) ? Date.UTC(y,mo-1,d,h,mi,s,ms) : null;
    }
    if (family === 'instant') {
      if (!/(Z|[+-]\d{2}:\d{2})$/i.test(text)) return null;
      const millis = Date.parse(text); return Number.isFinite(millis) ? millis : null;
    }
    return null;
  }

  // Undeclared source fields: infer only homogeneous, unambiguous values.
  // Compact numeric-looking strings are not inferred as dates (IDs stay text).
  function inferFieldType(values) {
    const present=values.filter(v=>v!=null&&v!=='');
    if(!present.length)return 'text';
    if(present.every(v=>typeof v==='number'))return 'number';
    if(present.every(v=>typeof v==='boolean'))return 'boolean';
    if(present.every(v=>typeof v==='string'&&/^\d{4}[-/.]\d{2}[-/.]\d{2}(?:$|[T_ ])/.test(v)&&comparable(v,'datetime')!=null)){
      return present.every(v=>comparable(v,'date')!=null)?'date':'datetime';
    }
    return 'text';
  }

  function boolValue(raw) {
    if (raw === true || raw === 1) return true;
    if (raw === false || raw === 0) return false;
    const text = String(raw ?? '').toLowerCase();
    if (['true','1','はい'].includes(text)) return true;
    if (['false','0','いいえ'].includes(text)) return false;
    return null;
  }

  function getByField(row,path) {
    const text=String(path ?? '').replace(/^\$\.?/,'');
    if (row && Object.prototype.hasOwnProperty.call(row,text)) return row[text];
    return text.split('.').reduce((obj,segment)=>obj == null ? undefined : obj[segment],row);
  }

  function optionValues(field, input) {
    const needle=String(input).toLowerCase();
    const matches=[];
    for (const option of Array.isArray(field.options) ? field.options : []) {
      const valueKey=field.valueField ?? field.value_field ?? field.optionValueField ?? field.option_value_field ?? 'cd';
      const labelKey=field.labelField ?? field.label_field ?? field.optionLabelField ?? field.option_label_field ?? 'name';
      const value = option && typeof option === 'object' ? option[valueKey] ?? option.cd ?? option.value ?? option.id ?? option.key : option;
      const label = option && typeof option === 'object' ? option[labelKey] ?? option.name ?? option.label ?? option.caption ?? option.text ?? value : option;
      if (String(label ?? '').toLowerCase()===needle || String(value ?? '').toLowerCase()===needle) matches.push(String(value));
    }
    return matches.length ? matches : [String(input)];
  }

  function matchesValue(row, node) {
    const actual = getByField(row,node.field);
    // Missing values are not treated as ordinary values, even for !=.
    if (actual == null || actual === '') return false;
    const family=node.family;
    const values = Array.isArray(actual) ? actual : [actual];
    if (node.kind === 'range') return values.some(value => {
      const n = comparable(value,family);
      if (n == null) return false;
      if (PERIOD_FAMILIES.has(family)) return (node.lower == null || n >= node.lower) && (node.upperExclusive == null || n < node.upperExclusive);
      return (!node.from || n>=comparable(node.from,family)) && (!node.to || n<=comparable(node.to,family));
    });
    const expected = family==='select' ? optionValues(node.fieldDef,node.value) : [node.value];
    const positive = values.some(value => expected.some(candidate => {
      if (ORDERED_FAMILIES.has(family)) {
        const a=comparable(value,family), b=comparable(candidate,family);
        if (a==null) return false;
        if (node.period) {
          if (node.operator==='gt') return a>=node.period.endExclusive;
          if (node.operator==='gte') return a>=node.period.start;
          if (node.operator==='lt') return a<node.period.start;
          if (node.operator==='lte') return a<node.period.endExclusive;
          return a>=node.period.start && a<node.period.endExclusive;
        }
        if (b==null) return false;
        if (node.operator==='gt') return a>b;
        if (node.operator==='gte') return a>=b;
        if (node.operator==='lt') return a<b;
        if (node.operator==='lte') return a<=b;
        return a===b;
      }
      if (family==='boolean') return boolValue(value)!=null && boolValue(value)===boolValue(candidate);
      const a=String(value).toLowerCase(), b=String(candidate).toLowerCase();
      if (family==='string' && ['default','not_default'].includes(node.operator)) return a.includes(b);
      return a===b;
    }));
    return node.operator==='not_default' ? !positive : positive;
  }

  function collectStrings(value,out=[],seen=new Set()) {
    if (typeof value==='string') {out.push(value);return out;}
    if (value==null || typeof value!=='object' || seen.has(value)) return out;
    seen.add(value);
    for (const child of Object.values(value)) collectStrings(child,out,seen);
    return out;
  }
  function evaluate(row,ast,cache={}) {
    if (ast.kind==='all') return true;
    if (ast.kind==='and') return evaluate(row,ast.left,cache) && evaluate(row,ast.right,cache);
    if (ast.kind==='or') return evaluate(row,ast.left,cache) || evaluate(row,ast.right,cache);
    if (ast.kind==='text') {
      if (!cache.textValues) cache.textValues = collectStrings(row).map(v=>v.toLowerCase());
      return cache.textValues.some(value=>value.includes(ast.value));
    }
    if (ast.kind==='empty_value') {const value=getByField(row,ast.field);return ast.negated?value!=null&&value!=='':value==='';}
    if (ast.kind==='not_null') return (Object.hasOwn(row,ast.field)?row[ast.field]??null:null)!==null;
    if (ast.kind==='scalar_exact') return (Object.hasOwn(row,ast.field)?row[ast.field]??null:null)===ast.value;
    if (ast.kind==='field' || ast.kind==='range') return matchesValue(row,ast);
    throw error('INVALID_AST','未対応の検索構文です');
  }

  return Object.freeze({parse, evaluate, tokenize, familyFor, parseDatePeriod, inferFieldType, completionContext, error});
})();
