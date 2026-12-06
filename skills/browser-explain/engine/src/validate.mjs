import {loopsWithoutWayBack} from './flowchart-order.mjs';
import {markChecks} from './marks.mjs';
const problem = (code, target, message) => {
  throw Object.assign(
      new Error(message), {code, stage: 'input', target, unchecked: ['측정', '배치', '최종 SVG', '저장']});
};
export function validate(d) {
  const bad = (t, m) => problem('INVALID_INPUT', t, m),
        unsupported = (t, m) => problem('UNSUPPORTED_LAYOUT', t, m);
  const str = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 4000;
  const text = (value, target) => {
    if (typeof value === 'string' && value.length > 4000)
      problem('LIMIT_EXCEEDED', target, `문구 한도 4000자 초과: 실제 ${value.length}자입니다.`);
    if (!str(value)) bad(target, '비어 있거나 올바르지 않은 문구입니다.');
  };
  const marks = markChecks({bad, text});
  if (d?.diagram === 'flowchart') return validateFlowchart(d, {bad, unsupported, text, marks});
  if (d?.diagram === 'state-machine') return validateStateMachine(d, {bad, text, marks});
  if (d?.diagram === 'erd') return validateErd(d, {bad, text, marks});
  if (d?.diagram === 'sequence') return validateSequence(d, {bad, text, marks});
  if (d?.diagram === 'data-flow') return validateDataFlow(d, {bad, text, marks});
  if (d?.diagram === 'system-context' || d?.diagram === 'container') return validateC4(d, {bad, text, marks});
  if (!d || d.diagram !== 'component') bad('diagram', '그림 종류가 올바르지 않습니다.');
  if (d.layout !== 'coordinator') unsupported('layout', `지원하지 않는 배치 방식입니다: ${d.layout}`);
  text(d.title, 'title');
  if (!d.boundary) bad('boundary', '경계가 올바르지 않습니다.');
  text(d.boundary.id, 'boundary.id'); text(d.boundary.name, 'boundary.name');
  if (!Array.isArray(d.nodes) || !d.nodes.length) bad('nodes', '구성요소 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.edges)) bad('edges', '관계 목록이 올바르지 않습니다.');
  if (d.nodes.length > 100) problem('LIMIT_EXCEEDED', 'nodes', `구성요소 한도 100개 초과: 실제 ${d.nodes.length}개입니다.`);
  if (d.edges.length > 200) problem('LIMIT_EXCEEDED', 'edges', `관계 한도 200개 초과: 실제 ${d.edges.length}개입니다.`);
  const map = new Map();
  for (const [i, n] of d.nodes.entries()) {
    if (!n || typeof n !== 'object') bad(`nodes[${i}]`, '구성요소가 올바르지 않습니다.');
    for (const field of ['id', 'name', 'kind']) text(n[field], `nodes[${i}].${field}`);
    if (map.has(n.id)) bad(`nodes[${i}].id`, `중복된 ID입니다: ${n.id}`);
    if (Object.hasOwn(n, 'responsibility')) bad(`nodes[${i}].responsibility`, 'responsibility는 받지 않습니다. description을 쓰세요.');
    marks.description(n.description, `nodes[${i}].description`);
    if (n.implementation !== undefined) {
      const implementation = n.implementation;
      if (!Array.isArray(implementation) || !implementation.length || implementation.length > 100)
        bad(`nodes[${i}].implementation`, '문구 목록이 올바르지 않습니다.');
      implementation.forEach((value, j) => text(value, `nodes[${i}].implementation[${j}]`));
    }
    if (n.undecided !== undefined) marks.undecided(n.undecided, `nodes[${i}].undecided`);
    marks.change(n.change, `nodes[${i}].change`);
    if (n.inside !== null && n.inside !== d.boundary.id)
      bad(`nodes[${i}].inside`, '존재하지 않는 소속입니다.');
    if (n.inside === null ? n.role !== undefined :
                            !['interface', 'coordinator', 'executor'].includes(n.role))
      bad(`nodes[${i}].role`, '역할과 소속이 맞지 않습니다.');
    map.set(n.id, n);
  }
  const one = role => d.nodes.filter(n => n.role === role).length;
  if (one('interface') !== 1 || one('coordinator') !== 1 || one('executor') < 1)
    unsupported('nodes', '조율부 방식에 필요한 역할 구성이 아닙니다.');
  const pairs = new Map(), extPartners = new Map();
  for (const [i, e] of d.edges.entries()) {
    if (!e || typeof e !== 'object') bad(`edges[${i}]`, '관계가 올바르지 않습니다.');
    for (const field of ['from', 'to'])
      if (!map.has(e[field])) bad(`edges[${i}].${field}`, `존재하지 않는 대상입니다: ${e[field]}`);
    if (!['forward', 'both'].includes(e.direction)) bad(`edges[${i}].direction`, '관계 방향이 올바르지 않습니다.');
    text(e.label, `edges[${i}].label`);
    if (e.undecided !== undefined) marks.undecided(e.undecided, `edges[${i}].undecided`);
    marks.change(e.change, `edges[${i}].change`);
    const a = map.get(e.from), b = map.get(e.to), roles = [a.role, b.role];
    // an outside target may attach to any inside component, but to only one of them (a shared target has no one side to sit on)
    const outsideEnds = [a, b].filter(x => x.inside === null).length;
    const allowed = (roles.includes('interface') && roles.includes('coordinator')) ||
        (roles.includes('coordinator') && roles.includes('executor')) || outsideEnds === 1;
    if (!allowed) unsupported(`edges[${i}]`, `이 배치 방식에서 지원하지 않는 관계입니다: ${e.from} → ${e.to}`);
    const key = [e.from, e.to].sort().join('\0'), old = pairs.get(key) || [];
    if (old.length &&
        (old.length >= 2 || e.direction === 'both' || old[0].direction === 'both' ||
         old[0].from === e.from || !roles.includes('interface') || outsideEnds))
      unsupported(`edges[${i}]`, outsideEnds ? `외부 대상과 구성요소 사이에는 관계선을 하나만 그립니다. 요청과 결과를 함께 나타내려면 direction을 both로 쓰세요: ${e.from} → ${e.to}` : '겹치는 관계를 이 배치에서 표현할 수 없습니다.');
    old.push(e);
    pairs.set(key, old);
    if (outsideEnds) {
      const ext = a.inside === null ? a : b, inner = a.inside === null ? b : a;
      if (extPartners.has(ext.id) && extPartners.get(ext.id) !== inner.id)
        unsupported(`edges[${i}]`, `외부 대상 ${ext.id}은 경계 안 구성요소 하나와만 연결할 수 있습니다(이미 ${extPartners.get(ext.id)}와 연결됨, ${e.from} → ${e.to}는 ${inner.id}와도 연결). 여러 구성요소가 함께 쓰는 외부 대상은 놓을 자리가 하나로 정해지지 않아 배치할 수 없습니다.`);
      extPartners.set(ext.id, inner.id);
    }
  }
  for (const n of d.nodes.filter(n => n.inside === null))
    if (!extPartners.has(n.id)) unsupported(n.id, '연결되지 않은 외부 대상입니다.');
  return d;
}

// Anything the engine would not draw is refused by path instead of silently dropped.
const fieldsOf = bad => (value, allowed, target) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad(target, '객체가 올바르지 않습니다.');
  for (const key of Object.keys(value)) if (!allowed.includes(key)) bad(`${target}.${key}`, '지원하지 않는 입력 항목입니다.');
};

function validateStateMachine(d, {bad, text, marks}) {
  const fields = fieldsOf(bad);
  const change = marks.change;
  fields(d, ['diagram', 'title', 'initial', 'states', 'transitions'], 'input');
  // The size limits come right after the unknown top-level fields are refused, before every other check (a refused
  // size says nothing about the rest of the input).
  if (Array.isArray(d.states) && d.states.length > 30) problem('LIMIT_EXCEEDED', 'states', `상태 한도 30개 초과: 실제 ${d.states.length}개입니다.`);
  if (Array.isArray(d.transitions) && d.transitions.length > 60) problem('LIMIT_EXCEEDED', 'transitions', `전이 한도 60개 초과: 실제 ${d.transitions.length}개입니다.`);
  text(d.title, 'title');
  if (!Array.isArray(d.states) || !d.states.length) bad('states', '상태 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.transitions)) bad('transitions', '전이 목록이 올바르지 않습니다.');
  const ids = new Set();
  for (const [i, state] of d.states.entries()) {
    const at = `states[${i}]`;
    fields(state, ['id', 'name', 'value', 'description', 'undecided', 'change'], at);
    change(state.change, `${at}.change`);
    text(state.id, `${at}.id`); text(state.name, `${at}.name`);
    if (state.value !== undefined) text(state.value, `${at}.value`);
    if (state.description !== undefined) marks.description(state.description, `${at}.description`);
    if (state.undecided !== undefined) marks.undecided(state.undecided, `${at}.undecided`);
    if (ids.has(state.id)) bad(`${at}.id`, '중복된 ID입니다.');
    ids.add(state.id);
  }
  text(d.initial, 'initial');
  if (!ids.has(d.initial)) bad('initial', '존재하지 않는 상태입니다.');
  const seen = new Set();
  for (const [i, transition] of d.transitions.entries()) {
    const at = `transitions[${i}]`;
    fields(transition, ['from', 'to', 'final', 'event', 'guard', 'action', 'sender', 'undecided', 'change'], at);
    change(transition.change, `${at}.change`);
    // A transition ends in a state (`to`) or in a final bullseye (`final: true`), never both and never neither.
    if (transition.final !== undefined) {
      if (transition.final !== true) bad(`${at}.final`, 'final은 true만 쓸 수 있습니다.');
      if (transition.to !== undefined) bad(`${at}.final`, 'to와 final은 함께 쓸 수 없습니다.');
    }
    for (const field of transition.final === undefined ? ['from', 'to'] : ['from']) {
      text(transition[field], `${at}.${field}`);
      if (!ids.has(transition[field])) bad(`${at}.${field}`, '존재하지 않는 상태입니다.');
    }
    for (const field of ['event', 'guard', 'action', 'sender'])
      if (transition[field] !== undefined) text(transition[field], `${at}.${field}`);
    if (transition.sender !== undefined && transition.event === undefined) bad(`${at}.sender`, '보낸 쪽에는 사건이 필요합니다.');
    if (transition.undecided !== undefined) {
      marks.undecided(transition.undecided, `${at}.undecided`);
      if (!['event', 'guard', 'action', 'sender'].some(field => transition[field] !== undefined)) bad(`${at}.undecided`, 'undecided를 쓰는 전이에는 사건·가드·동작·보낸 쪽 중 하나가 필요합니다(미정 표시는 라벨 앞에 붙습니다).');
    }
    // Words are compared the way they are drawn (split on spaces, empty pieces dropped, joined with one space), so two
    // transitions that differ only in spaces are the same line.
    const words = value => value === undefined ? null : String(value).split(/\s+/).filter(Boolean).join(' ');
    const key = JSON.stringify(['from', 'to', 'event', 'guard', 'action', 'sender'].map(field => words(transition[field])));
    if (seen.has(key)) bad(at, '중복된 전이입니다.');
    seen.add(key);
  }
  return d;
}

function validateFlowchart(d, {bad, unsupported, text, marks, unnamed}) {
  const fields = fieldsOf(bad);
  // lanes left out: one lane without a name; the steps then need no lane either.
  if (d?.lanes === undefined && !Array.isArray(d?.steps)) bad('steps', '목록이 올바르지 않습니다.');
  if (d?.lanes === undefined) {
    d.steps.forEach((step, i) => { if (step?.lane !== undefined) bad(`steps[${i}].lane`, 'lanes를 생략하면 단계에 lane을 쓸 수 없습니다.'); });
    return validateFlowchart({...d, lanes: [{id: 'lane', name: ''}], steps: d.steps.map(step => step && typeof step === 'object' && !Array.isArray(step) ? {...step, lane: 'lane'} : step)}, {bad, unsupported, text, marks, unnamed: true});
  }
  const change = marks.change;
  fields(d, ['diagram', 'title', 'lanes', 'steps', 'edges'], 'input');
  text(d.title, 'title');
  for (const [key, max] of [['lanes', 8], ['steps', 60], ['edges', 120]]) {
    if (!Array.isArray(d[key]) || (key === 'lanes' && !d[key].length)) bad(key, '목록이 올바르지 않습니다.');
    if (d[key].length > max) problem('LIMIT_EXCEEDED', key, `목록 한도 ${max}개 초과: 실제 ${d[key].length}개입니다.`);
  }
  const lanes = new Set();
  d.lanes.forEach((lane, i) => {
    const at = `lanes[${i}]`; fields(lane, ['id', 'name'], at);
    text(lane.id, `${at}.id`); if (!unnamed) text(lane.name, `${at}.name`);
    if (lanes.has(lane.id)) bad(`${at}.id`, '중복된 ID입니다.');
    lanes.add(lane.id);
  });
  const steps = new Map();
  d.steps.forEach((step, i) => {
    const at = `steps[${i}]`; fields(step, ['id', 'kind', 'lane', 'name', 'number', 'note', 'description', 'undecided', 'change'], at);
    text(step.id, `${at}.id`);
    if (steps.has(step.id)) bad(`${at}.id`, '중복된 ID입니다.');
    if (!['start', 'end', 'task', 'decision', 'parallel'].includes(step.kind)) bad(`${at}.kind`, '지원하지 않는 단계 종류입니다.');
    if (!lanes.has(step.lane)) bad(`${at}.lane`, '존재하지 않는 레인입니다.');
    if (step.kind === 'parallel' && step.name !== undefined) bad(`${at}.name`, '병렬 단계에는 이름을 지정할 수 없습니다.');
    else if (step.name !== undefined || ['task', 'decision'].includes(step.kind)) text(step.name, `${at}.name`);
    if (step.number !== undefined) {
      if (!['task', 'decision'].includes(step.kind)) bad(`${at}.number`, '이 단계에는 번호를 지정할 수 없습니다.');
      text(step.number, `${at}.number`);
    }
    if (step.note !== undefined) {
      if (step.kind !== 'task') bad(`${at}.note`, '이 단계에는 메모를 지정할 수 없습니다.');
      text(step.note, `${at}.note`);
    }
    for (const field of ['description', 'undecided'])
      if (step[field] !== undefined && !['task', 'decision'].includes(step.kind)) bad(`${at}.${field}`, `이 단계에는 ${field}를 지정할 수 없습니다(task와 decision만 받습니다).`);
    if (step.description !== undefined) marks.description(step.description, `${at}.description`);
    if (step.undecided !== undefined) marks.undecided(step.undecided, `${at}.undecided`);
    change(step.change, `${at}.change`);
    steps.set(step.id, {step, i});
  });
  const pairs = new Set(), outgoing = new Map();
  d.edges.forEach((edge, i) => {
    const at = `edges[${i}]`; fields(edge, ['from', 'to', 'label', 'undecided', 'change'], at);
    change(edge.change, `${at}.change`);
    if (edge.undecided !== undefined) {
      marks.undecided(edge.undecided, `${at}.undecided`);
      if (edge.label === undefined) bad(`${at}.label`, 'undecided를 쓰는 연결에는 label이 필요합니다(미정 표시는 라벨 앞에 붙습니다).');
    }
    const from = steps.get(edge.from), to = steps.get(edge.to);
    if (!from) bad(`${at}.from`, '존재하지 않는 단계입니다.');
    if (!to) bad(`${at}.to`, '존재하지 않는 단계입니다.');
    if (edge.label !== undefined) text(edge.label, `${at}.label`);
    if (edge.from === edge.to) unsupported(at, '자기 연결은 지원하지 않습니다.');
    const pair = JSON.stringify([edge.from, edge.to]);
    if (pairs.has(pair)) bad(at, '중복된 연결입니다.');
    pairs.add(pair);
    if (to.step.kind === 'start') bad(`${at}.to`, '시작 단계로 들어갈 수 없습니다.');
    if (from.step.kind === 'end') bad(`${at}.from`, '끝 단계에서 나갈 수 없습니다.');
    if (to.i < from.i && edge.label === undefined) bad(`${at}.label`, '앞 단계로 되돌아가는 연결에는 왜 되돌아가는지 라벨이 필요합니다.');
    const list = outgoing.get(edge.from) || [];
    if (list.length && ['task', 'start'].includes(from.step.kind)) bad(`${at}.from`, '이 단계에서는 연결 하나만 나갈 수 있습니다.');
    list.push(i); outgoing.set(edge.from, list);
  });
  for (const [id, indexes] of outgoing) if (steps.get(id).step.kind === 'decision' && indexes.length > 1)
    for (const i of indexes) if (d.edges[i].label === undefined) bad(`edges[${i}].label`, '판단의 각 갈래에 라벨이 필요합니다.');
  for (const i of loopsWithoutWayBack(d)) bad(`edges[${i}]`, 'steps를 흐름 순서로 놓으세요(위로 가는 연결이지만 되돌아오는 길이 아닙니다). 되돌아가는 연결은 대상에서 앞으로 가는 연결을 따라 출발 단계에 닿아야 합니다.');
  return d;
}

function validateErd(d, {bad, text, marks}) {
  const fields = fieldsOf(bad);
  const change = marks.change;
  fields(d, ['diagram', 'title', 'tables', 'relations'], 'input');
  text(d.title, 'title');
  if (!Array.isArray(d.tables) || !d.tables.length) bad('tables', '테이블 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.relations)) bad('relations', '관계 목록이 올바르지 않습니다.');
  if (d.tables.length > 30) problem('LIMIT_EXCEEDED', 'tables', `테이블 한도 30개 초과: 실제 ${d.tables.length}개입니다.`);
  if (d.relations.length > 60) problem('LIMIT_EXCEEDED', 'relations', `관계 한도 60개 초과: 실제 ${d.relations.length}개입니다.`);
  const ids = new Set();
  for (const [i, table] of d.tables.entries()) {
    const at = `tables[${i}]`;
    fields(table, ['id', 'name', 'description', 'undecided', 'columns', 'change'], at);
    change(table.change, `${at}.change`);
    if (table.description !== undefined) marks.description(table.description, `${at}.description`);
    if (table.undecided !== undefined) marks.undecided(table.undecided, `${at}.undecided`);
    text(table.id, `${at}.id`); text(table.name, `${at}.name`);
    if (ids.has(table.id)) bad(`${at}.id`, '중복된 ID입니다.');
    ids.add(table.id);
    if (table.columns === undefined) continue;
    if (!Array.isArray(table.columns) || !table.columns.length) bad(`${at}.columns`, '컬럼 목록이 올바르지 않습니다.');
    const names = new Set();
    for (const [j, column] of table.columns.entries()) {
      const path = `${at}.columns[${j}]`;
      fields(column, ['name', 'type', 'description', 'keys', 'nullable', 'undecided', 'change'], path);
      if (column.description !== undefined) text(column.description, `${path}.description`);
      change(column.change, `${path}.change`);
      if (column.undecided !== undefined) marks.undecided(column.undecided, `${path}.undecided`);
      text(column.name, `${path}.name`);
      if (names.has(column.name)) bad(`${path}.name`, '중복된 컬럼 이름입니다.');
      names.add(column.name);
      if (column.type !== undefined) text(column.type, `${path}.type`);
      if (column.keys !== undefined) {
        if (!Array.isArray(column.keys)) bad(`${path}.keys`, '키 목록이 올바르지 않습니다.');
        const keys = new Set();
        column.keys.forEach((key, k) => {
          if (!['PK', 'FK'].includes(key) || keys.has(key)) bad(`${path}.keys[${k}]`, '키가 올바르지 않거나 중복되었습니다.');
          keys.add(key);
        });
      }
      if (column.nullable !== undefined && typeof column.nullable !== 'boolean') bad(`${path}.nullable`, 'boolean이어야 합니다.');
      if (column.nullable && column.keys?.includes('PK')) bad(`${path}.nullable`, 'PK는 NULL일 수 없습니다.');
    }
  }
  const tables = new Map(d.tables.map(t => [t.id, t]));
  const relations = new Set();
  for (const [i, relation] of d.relations.entries()) {
    const at = `relations[${i}]`;
    fields(relation, ['from', 'to', 'label', 'undecided', 'change'], at);
    change(relation.change, `${at}.change`);
    if (relation.undecided !== undefined) {
      marks.undecided(relation.undecided, `${at}.undecided`);
      if (relation.label === undefined) bad(`${at}.label`, 'undecided를 쓰는 관계에는 label이 필요합니다(미정 표시는 라벨 앞에 붙습니다).');
    }
    if (relation.label !== undefined) text(relation.label, `${at}.label`);
    for (const side of ['from', 'to']) {
      const path = `${at}.${side}`, end = relation[side];
      fields(end, ['table', 'column', 'count'], path);
      const table = tables.get(end.table);
      if (!table) bad(`${path}.table`, '존재하지 않는 테이블입니다.');
      if (table.columns ? !table.columns.some(c => c.name === end.column) : end.column !== undefined)
        bad(`${path}.column`, '컬럼 참조가 올바르지 않습니다.');
      if (!['0..1', '1', '0..*', '1..*'].includes(end.count)) bad(`${path}.count`, '관계 개수가 올바르지 않습니다.');
    }
    const endpoints = JSON.stringify(relation.from.column !== undefined
      ? [relation.from.table, relation.from.column, relation.to.table, relation.to.column ?? null]
      : [relation.from.table, relation.from.count, relation.to.table, relation.to.count, relation.label ?? null]);
    if (relations.has(endpoints)) bad(at, '중복된 관계입니다.');
    relations.add(endpoints);
    const source = tables.get(relation.from.table).columns?.find(c => c.name === relation.from.column);
    if ((source?.nullable === true && relation.to.count === '1') || (source?.nullable === false && relation.to.count === '0..1') || (source && relation.to.count.endsWith('*')))
      bad(`${at}.to.count`, '컬럼과 관계 개수가 모순됩니다.');
  }
  return d;
}

function validateC4(d, {bad, text, marks}) {
  const fields = fieldsOf(bad);
  fields(d, ['diagram', 'title', 'boundary', 'nodes', 'edges'], 'input');
  text(d.title, 'title');
  fields(d.boundary, ['id', 'name'], 'boundary');
  text(d.boundary.id, 'boundary.id'); text(d.boundary.name, 'boundary.name');
  if (!Array.isArray(d.nodes) || !d.nodes.length) bad('nodes', '대상 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.edges)) bad('edges', '관계 목록이 올바르지 않습니다.');
  if (d.nodes.length > 100) problem('LIMIT_EXCEEDED', 'nodes', `대상 한도 100개 초과: 실제 ${d.nodes.length}개입니다.`);
  if (d.edges.length > 200) problem('LIMIT_EXCEEDED', 'edges', `관계 한도 200개 초과: 실제 ${d.edges.length}개입니다.`);
  const ids = new Set();
  const roles = d.diagram === 'system-context' ? ['person', 'system', 'external'] : ['person', 'app', 'store', 'external'];
  for (const [i, n] of d.nodes.entries()) {
    const at = `nodes[${i}]`;
    if (n && typeof n === 'object' && Object.hasOwn(n, 'responsibility')) bad(`${at}.responsibility`, 'responsibility는 받지 않습니다. description을 쓰세요.');
    fields(n, ['id', 'role', 'name', 'description', 'technology', 'core', 'undecided', 'change'], at);
    text(n.id, `${at}.id`); text(n.name, `${at}.name`);
    if (ids.has(n.id) || n.id === d.boundary.id) bad(`${at}.id`, '중복된 ID입니다.');
    if (!roles.includes(n.role)) bad(`${at}.role`, '그림 종류에 맞지 않는 역할입니다.');
    if (Object.hasOwn(n, 'core') && (d.diagram !== 'container' || !['app', 'store'].includes(n.role) || typeof n.core !== 'boolean')) bad(`${at}.core`, '핵심 표시는 컨테이너의 앱과 저장소에 boolean으로 지정합니다.');
    marks.description(n.description, `${at}.description`);
    if (n.undecided !== undefined) marks.undecided(n.undecided, `${at}.undecided`);
    marks.change(n.change, `${at}.change`);
    if (n.technology !== undefined) text(n.technology, `${at}.technology`);
    ids.add(n.id);
  }
  if (d.diagram === 'system-context' && d.nodes.filter(n => n.role === 'system').length !== 1)
    bad('nodes', '시스템 컨텍스트에는 대상 시스템이 정확히 하나여야 합니다.');
  if (d.diagram === 'container' && !d.nodes.some(n => n.role === 'app' || n.role === 'store'))
    bad('nodes', '컨테이너에는 내부 앱 또는 저장소가 하나 이상 필요합니다.');
  for (const [i, e] of d.edges.entries()) {
    const at = `edges[${i}]`;
    fields(e, ['from', 'to', 'label', 'technology', 'result', 'undecided', 'change'], at);
    if (e.undecided !== undefined) marks.undecided(e.undecided, `${at}.undecided`);
    marks.change(e.change, `${at}.change`);
    for (const key of ['from', 'to']) if (!ids.has(e[key])) bad(`${at}.${key}`, `존재하지 않는 대상입니다: ${e[key]}`);
    text(e.label, `${at}.label`);
    if (e.technology !== undefined) text(e.technology, `${at}.technology`);
    if (e.result !== undefined) {
      fields(e.result, ['label', 'technology', 'undecided', 'change'], `${at}.result`);
      if (e.result.undecided !== undefined) marks.undecided(e.result.undecided, `${at}.result.undecided`);
      marks.change(e.result.change, `${at}.result.change`);
      text(e.result.label, `${at}.result.label`);
      if (e.result.technology !== undefined) text(e.result.technology, `${at}.result.technology`);
    }
    if (e.from === e.to) problem('UNSUPPORTED_LAYOUT', at, '같은 대상에 돌아오는 관계는 지원하지 않습니다.');
  }
  return d;
}

function validateDataFlow(d, {bad, text, marks}) {
  text(d.title, 'title');
  if (d.focus !== undefined) text(d.focus, 'focus');
  if (!Array.isArray(d.nodes) || !d.nodes.length) bad('nodes', '대상 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.edges)) bad('edges', '관계 목록이 올바르지 않습니다.');
  if (d.nodes.length > 100) problem('LIMIT_EXCEEDED', 'nodes', `대상 한도 100개 초과: 실제 ${d.nodes.length}개입니다.`);
  if (d.edges.length > 200) problem('LIMIT_EXCEEDED', 'edges', `관계 한도 200개 초과: 실제 ${d.edges.length}개입니다.`);
  const ids = new Set();
  for (const [i, n] of d.nodes.entries()) {
    if (!n || typeof n !== 'object') bad(`nodes[${i}]`, '대상이 올바르지 않습니다.');
    text(n.id, `nodes[${i}].id`); text(n.name, `nodes[${i}].name`);
    if (ids.has(n.id)) bad(`nodes[${i}].id`, '중복된 ID입니다.');
    if (!['subject', 'process', 'store'].includes(n.role)) bad(`nodes[${i}].role`, '역할이 올바르지 않습니다.');
    if (n.number !== undefined) text(n.number, `nodes[${i}].number`);
    if (n.description !== undefined) marks.description(n.description, `nodes[${i}].description`);
    if (n.undecided !== undefined) marks.undecided(n.undecided, `nodes[${i}].undecided`);
    marks.change(n.change, `nodes[${i}].change`);
    ids.add(n.id);
  }
  for (const [i, e] of d.edges.entries()) {
    if (!e || typeof e !== 'object') bad(`edges[${i}]`, '관계가 올바르지 않습니다.');
    for (const field of ['from', 'to']) if (!ids.has(e[field])) bad(`edges[${i}].${field}`, `존재하지 않는 대상입니다: ${e[field]}`);
    text(e.label, `edges[${i}].label`);
    if (e.undecided !== undefined) marks.undecided(e.undecided, `edges[${i}].undecided`);
    marks.change(e.change, `edges[${i}].change`);
    if (e.from === e.to) problem('UNSUPPORTED_LAYOUT', `edges[${i}]`, '같은 대상에 돌아오는 관계는 배치할 수 없습니다.');
  }
  return d;
}

function validateSequence(d, {bad, text, marks}) {
  const fields = fieldsOf(bad);
  fields(d, ['diagram', 'title', 'participants', 'messages'], 'input');
  text(d.title, 'title');
  if (!Array.isArray(d.participants) || !d.participants.length) bad('participants', '참가자 목록이 올바르지 않습니다.');
  if (!Array.isArray(d.messages)) bad('messages', '메시지 목록이 올바르지 않습니다.');
  if (d.participants.length > 100) problem('LIMIT_EXCEEDED', 'participants', '참가자 한도 100개를 초과했습니다.');
  const ids = new Set();
  d.participants.forEach((p, i) => {
    fields(p, ['id', 'name', 'role', 'description', 'undecided', 'change'], `participants[${i}]`);
    marks.change(p.change, `participants[${i}].change`);
    if (p.description !== undefined) marks.description(p.description, `participants[${i}].description`);
    if (p.undecided !== undefined) marks.undecided(p.undecided, `participants[${i}].undecided`);
    if (p.role !== undefined && !['person', 'app', 'store', 'external'].includes(p.role)) bad(`participants[${i}].role`, '참가자 종류가 올바르지 않습니다.');
    text(p.id, `participants[${i}].id`); text(p.name, `participants[${i}].name`);
    if (ids.has(p.id)) bad(`participants[${i}].id`, '중복된 ID입니다.');
    ids.add(p.id);
  });
  let count = 0;
  const messages = (items, path, depth) => {
    if (!Array.isArray(items)) bad(path, '메시지 목록이 올바르지 않습니다.');
    items.forEach((m, i) => {
      const at = `${path}[${i}]`;
      if (++count > 200) problem('LIMIT_EXCEEDED', at, '메시지 한도 200개를 초과했습니다.');
      if (!m || typeof m !== 'object' || Array.isArray(m)) bad(at, '메시지가 올바르지 않습니다.');
      if (['alt', 'opt', 'loop', 'par', 'break'].includes(m.kind)) {
        fields(m, ['kind', 'branches'], at);
        if (depth >= 3) bad(at, '조각은 세 단계까지 중첩할 수 있습니다.');
        if (!Array.isArray(m.branches) || (['alt', 'par'].includes(m.kind) ? m.branches.length < 2 : m.branches.length !== 1)) bad(`${at}.branches`, '조각의 갈래 수가 올바르지 않습니다.');
        m.branches.forEach((b, j) => {
          const bp = `${at}.branches[${j}]`;
          fields(b, ['condition', 'messages'], bp);
          if (m.kind !== 'par' || b.condition !== undefined) text(b.condition, `${bp}.condition`);
          if (m.kind !== 'alt' && Array.isArray(b.messages) && !b.messages.length) bad(`${bp}.messages`, '갈래에 메시지가 있어야 합니다.');
          messages(b.messages, `${bp}.messages`, depth + 1);
        });
      } else if (['note', 'ref'].includes(m.kind)) {
        fields(m, ['kind', 'over', m.kind === 'note' ? 'text' : 'label'], at);
        if (!Array.isArray(m.over) || !m.over.length) bad(`${at}.over`, '참가자 목록이 올바르지 않습니다.');
        const seen = new Set();
        m.over.forEach((id, j) => {
          if (!ids.has(id) || seen.has(id)) bad(`${at}.over[${j}]`, '존재하지 않거나 중복된 참가자입니다.');
          seen.add(id);
        });
        text(m[m.kind === 'note' ? 'text' : 'label'], `${at}.${m.kind === 'note' ? 'text' : 'label'}`);
      } else {
        if (m.kind !== undefined && !['call', 'return', 'async'].includes(m.kind)) bad(`${at}.kind`, '메시지 종류가 올바르지 않습니다.');
        fields(m, ['kind', 'from', 'to', 'label', 'undecided', 'change'], at);
        marks.change(m.change, `${at}.change`);
        if (m.undecided !== undefined) marks.undecided(m.undecided, `${at}.undecided`);
        for (const field of ['from', 'to']) if (!ids.has(m[field])) bad(`${at}.${field}`, `존재하지 않는 참가자입니다: ${m[field]}`);
        text(m.label, `${at}.label`);
      }
    });
  };
  messages(d.messages, 'messages', 0);
  return d;
}
