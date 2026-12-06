export const context = () => ({
  diagram: 'system-context', title: 'X피드 수집 시스템의 주변 관계',
  boundary: {id: 'feed-boundary', name: 'X피드 수집 시스템'},
  nodes: [
    {id: 'user', role: 'person', name: '사용자', description: ['수집 실행·결과 확인']},
    {id: 'feed', role: 'system', name: 'X피드 수집 시스템', description: ['피드 수집 실행', '수집 결과와 확정한 글 보관']},
    {id: 'codex', role: 'external', name: 'Codex', description: ['에이전트 실행', '저장 도구 호출']},
    {id: 'ego', role: 'external', name: 'Ego Lite', description: ['로그인된 브라우저 제공']},
    {id: 'x', role: 'external', name: 'X', description: ['추천 피드 제공']},
  ],
  edges: [
    {from: 'user', to: 'feed', label: '수집 실행'},
    {from: 'feed', to: 'codex', label: '지시문·도구 설정', technology: 'SDK/CLI'},
    {from: 'codex', to: 'feed', label: '최종 응답', technology: 'SDK/CLI'},
    {from: 'codex', to: 'ego', label: '브라우저 조작'},
    {from: 'ego', to: 'x', label: '피드 조회'},
  ],
});

export const container = () => ({
  diagram: 'container', title: 'X피드 수집 시스템 내부',
  boundary: {id: 'feed-boundary', name: 'X피드 수집 시스템'},
  nodes: [
    {id: 'user', role: 'person', name: '사용자', description: ['수집 실행·결과 확인']},
    {id: 'collect', role: 'app', name: 'collect 명령', technology: 'Node.js', description: ['수집 실행·시간 제한', '성공 판정·저장 확정']},
    {id: 'store', role: 'store', name: '글 저장소', technology: 'SQLite', description: ['대기 글과 확정된 글 보관']},
    {id: 'mcp', role: 'app', name: 'MCP 저장 서버', technology: 'Node.js', description: ['입력 검사', '대기 글 저장']},
    {id: 'codex', role: 'external', name: 'Codex', description: ['에이전트 실행', '저장 도구 호출']},
    {id: 'ego', role: 'external', name: 'Ego Lite', description: ['로그인된 브라우저 제공']},
    {id: 'x', role: 'external', name: 'X', description: ['추천 피드 제공']},
  ],
  edges: [
    {from: 'user', to: 'collect', label: '수집 실행'},
    {from: 'collect', to: 'codex', label: '지시문·도구 설정', technology: 'SDK/CLI'},
    {from: 'codex', to: 'collect', label: '최종 응답', technology: 'SDK/CLI'},
    {from: 'collect', to: 'store', label: '확정·읽기', technology: 'SQLite'},
    {from: 'codex', to: 'mcp', label: '글 저장 요청', technology: 'MCP stdio'},
    {from: 'mcp', to: 'store', label: '대기 글 쓰기', technology: 'SQLite'},
    {from: 'codex', to: 'ego', label: '브라우저 조작'},
    {from: 'ego', to: 'x', label: '피드 조회'},
  ],
});

export const macmic = () => ({
  diagram: 'container', title: '음성 입력 앱의 연결',
  boundary: {id: 'mic-boundary', name: 'MacMic'},
  nodes: [
    {id: 'speaker', role: 'person', name: '사용자', description: ['말하기·녹음 종료']},
    {id: 'mic', role: 'app', name: 'MacMic', technology: 'Swift', description: ['음성 녹음', '처음 선택한 입력 대상 기억']},
    {id: 'audio', role: 'store', name: '임시 음성 파일', description: ['전사할 녹음 보관']},
    {id: 'asr', role: 'external', name: '전사 서버', description: ['음성을 글로 변환']},
    {id: 'terminal', role: 'external', name: 'Ghostty', description: ['기억한 세션에 글 입력']},
  ],
  edges: [
    {from: 'speaker', to: 'mic', label: '녹음 종료 요청'},
    {from: 'mic', to: 'audio', label: '음성 저장'},
    {from: 'audio', to: 'mic', label: '음성 읽기'},
    {from: 'mic', to: 'asr', label: '전사 요청'},
    {from: 'asr', to: 'mic', label: '전사문 반환'},
    {from: 'mic', to: 'terminal', label: '전사문 입력'},
  ],
});
