const node = (id, role, name, number) => ({ id, role, name, ...(number ? { number } : {}) });
const edge = (from, to, label) => ({ from, to, label });
const diagram = (title, nodes, edges, focus) => ({
  diagram: 'data-flow', title, nodes, edges, ...(focus ? { focus } : {}),
});

export const settings = diagram('MacMic 설정 읽기와 쓰기', [
  node('user', 'subject', '사용자'),
  node('settings', 'process', '입력 방식 설정', '4.0'),
  node('store', 'store', '설정 저장소', 'D1'),
], [
  edge('user', 'settings', '선택한 입력 방식'),
  edge('settings', 'user', '화면에 표시할 입력 방식'),
  edge('settings', 'store', '저장할 설정값'),
  edge('store', 'settings', '저장된 설정값'),
]);

export const ui = diagram('MacMic 사용자 인터페이스의 세 반응', [
  node('user', 'subject', '사용자'),
  node('controller', 'subject', '음성 입력 조율부'),
  node('hotkey', 'process', '키 조합을 요청으로 변환', '1.0'),
  node('state', 'process', '상태에 맞는 화면 표시', '2.0'),
  node('wave', 'process', '음량을 파형에 반영', '3.0'),
], [
  edge('user', 'hotkey', '단축키'),
  edge('hotkey', 'controller', '녹음 제어 요청'),
  edge('controller', 'state', '녹음 중 상태'),
  edge('state', 'user', '녹음 중 표시'),
  edge('controller', 'wave', '측정된 입력 음량'),
  edge('wave', 'user', '움직이는 파형'),
], '사용자 인터페이스(UI)');

export const engine = diagram('그림 엔진의 자료 흐름', [
  node('cli', 'subject', '로컬 명령'),
  node('measure', 'process', '글자 실측'),
  node('layout', 'process', '배치 계산'),
  node('draw', 'process', 'SVG 작성'),
], [
  edge('cli', 'measure', '문구'),
  edge('cli', 'layout', '역할·관계'),
  edge('measure', 'layout', '실측 크기'),
  edge('cli', 'draw', '원래 이름·내용'),
  edge('measure', 'draw', '카드·라벨 CSS'),
  edge('layout', 'draw', '좌표·선'),
  edge('draw', 'cli', 'SVG 문자열'),
]);

export const mixed = diagram('처리 순환과 저장소 읽기·쓰기', [
  node('collect', 'process', '자료 수집'),
  node('check', 'process', '자료 검사'),
  node('organize', 'process', '결과 정리'),
  node('archive', 'store', '결과 저장소', 'D1'),
], [
  edge('collect', 'check', '수집 자료'),
  edge('check', 'organize', '검사 결과'),
  edge('organize', 'collect', '다시 수집할 항목'),
  edge('organize', 'archive', '저장할 결과'),
  edge('archive', 'organize', '저장된 결과'),
]);
