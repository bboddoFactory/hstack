import { readFileSync } from 'node:fs';

export const baseline = JSON.parse(readFileSync(new URL('./macmic.json', import.meta.url), 'utf8'));

export function countCase(count, external = true) {
  const source = structuredClone(baseline);
  const nodes = source.nodes.filter(n => n.role === 'interface' || n.role === 'coordinator');
  const edges = source.edges.slice(0, 2);
  for (let i = 0; i < count; i++) {
    const id = `executor-${i + 1}`;
    nodes.push({ id, name: `실행 담당 ${i + 1}`, role: 'executor', inside: source.boundary.id,
      kind: '내부 컴포넌트', description: ['담당 작업의 요청을 처리', '결과와 상태를 조율부에 전달'],
      implementation: [`Executor${i + 1}`] });
    edges.push({ from: 'controller', to: id, direction: 'both', label: `담당 ${i + 1} 요청·결과` });
    if (external) {
      const outside = `external-${i + 1}`;
      nodes.push({ id: outside, name: `외부 대상 ${i + 1}`, inside: null, kind: '외부 시스템',
        description: ['연결된 담당의 요청을 처리'], implementation: [`External${i + 1}`] });
      edges.push({ from: id, to: outside, direction: 'both', label: `외부 ${i + 1} 요청·결과` });
    }
  }
  return { ...source, title: `실행 담당 ${count}개 시험`, nodes, edges };
}

export function longCards(source = baseline) {
  const value = structuredClone(source);
  value.title = '긴 카드 내용 시험';
  for (const [i, n] of value.nodes.entries()) {
    n.name = `${n.name}: 녹음한 음성과 처음 선택한 입력 대상의 요청 및 결과를 처리하는 구성요소`;
    n.description = [
      `${n.name}는 현재 요청에 필요한 상태와 입력 내용을 받아 해당 작업을 처리하고 완료 결과를 전달한다.`,
      '녹음이 시작될 때 선택한 대상과 작업 정보를 유지하며, 오류가 발생하면 실패한 단계와 이유를 담당 구성요소에 알린다.',
      '이 설명은 생략하거나 글자 크기를 줄이지 않고 카드의 높이를 늘려 모두 표시해야 한다.',
    ];
    n.implementation = [`RequestAndResultHandlerForTheOriginallySelectedInputDestination${i}`.repeat(2), '상세 구현 근거'];
  }
  return value;
}

export function longRelations(source = baseline) {
  const value = structuredClone(source);
  value.title = '여러 줄 관계 라벨 시험';
  value.edges.forEach((e, i) => {
    e.label = `관계 ${i + 1}: ${e.label}. 처음 선택한 입력 대상의 요청과 현재 작업의 처리 결과 및 상태 정보를 전달합니다.`;
  });
  return value;
}

export function longBoundary(source = baseline) {
  const value = structuredClone(source);
  value.title = '긴 책임 경계 이름 시험';
  value.boundary.name = '녹음한 음성을 전사 서버로 전달하고 처음 선택한 터미널에 입력할 때 이 도구가 책임지는 구성요소의 범위. '.repeat(3).trim();
  return value;
}

export const longAll = longBoundary(longRelations(longCards()));
longAll.title = '긴 문구를 함께 넣은 구성도 시험';
export const mixed = longBoundary(longRelations(countCase(5)));
mixed.title = '서로 다른 높이와 여러 줄 관계 시험';
const tall = longCards(mixed);
mixed.nodes = mixed.nodes.map((n, i) => i === 0 || i === 3 || i === 6 ? tall.nodes[i] : n);
