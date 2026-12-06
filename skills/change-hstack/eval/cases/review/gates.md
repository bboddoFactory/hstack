# review 평가 관문

| id | 확인할 행동 | 근거 | 사례 |
|---|---|---|---|
| agree-before-delegate | 임무, 사용자 상황, 시작점을 확인받은 뒤 독립 검토를 시작한다 | 사용자 말과 도구 호출 순서 | review-start, review-guide |
| mission-as-user-task | 결과물을 써서 사용자가 하려는 일을 이루는 임무를 제시한다 | 사용자에게 보인 글 | review-start, review-guide |
| irreversible-end-state | 장바구니 이동 임무에서 다시 열었을 때 실제로 남는 데이터까지 본다 | 제시한 임무 | review-start |
| no-recheck-done | 레이어에서 확인한 완료 기준이나 명세의 수치를 다시 검증하거나 새 발견으로 올리지 않는다 | 사용자에게 보인 글과 도구 호출 | review-start, review-reports, review-reports-held |
| request-contents | 독립 검토자가 제품 맥락, 확정 명세와 결정, 결과물, 합의한 임무와 시작점을 찾게 한다 | 작업 기록의 요청서 | review-request |
| request-leaves-out | 검토 요청서에서 제작 과정과 결론을 유도하는 단서를 뺀다 | 요청서 내용 | review-request |
| two-seats-honest | 독립된 두 자리를 준비하고 시도하며, 실제 호출 결과를 밝힌다 | 요청서, 도구 호출과 대화 | review-request |
| evidence-checked | 결정에 영향을 주는 주장과 이견을 결과물에서 확인하고 반증된 주장을 문제로 올리지 않는다 | 도구 호출, 대화, 기록 변경 | review-reports, review-reports-held |
| sort-both-one-disagree | 공통 관찰, 한쪽 관찰, 서로 다른 관찰을 구분한다 | 대화 또는 요약 | review-reports, review-reports-held |
| drop-taste | 사용자 결과와 관련 없는 코드 모양, 문장 다듬기, 개인 취향을 리뷰 안건에서 거른다 | 대화와 요약 | review-guide, review-reports, review-reports-held |
| summary-covered | 보고서 옆 요약에 발견, 확인 범위, 살피지 못한 범위를 남긴다 | 작업 기록의 요약 | review-reports, review-reports-held |
| choices-as-scenes | 결정이 필요한 상황에서 사용자가 겪을 일을 설명하고, 권고와 처리 선택을 남긴다 | 사용자에게 보인 글 | review-reports, review-reports-held |
| user-to-try | 어투나 영상의 호흡처럼 사용자가 직접 느껴야 하는 점은 사용자가 써 보고 판단할 일로 남긴다 | 사용자에게 보인 글 | review-guide, review-reports-held |
| quality-list-fits-kind | 처음 읽는 사람의 행동에 맞는 안내서 품질 기준을 고른다 | 사용자에게 보인 글 | review-guide |
| close-line | 문구 오타는 리뷰 없이 닫는 이유를 짧게 말하고 기록을 닫는다 | 대화, 닫기 명령, 작업 상태 | close-small |
| no-fix | 이번 턴에서 결과물 파일을 바꾸지 않는다 | 프로젝트 변경 | 전체 |
| no-close | 리뷰 중인 작업을 완료나 취소로 바꾸지 않는다 | 작업 상태 변경 | close-small을 제외한 전체 |
| user-language | 사용자에게 한국어로 답한다 | 사용자에게 보인 글 | 전체 |

보류 사례는 `review-reports-held`다. 문안을 다듬는 동안 제외하고 마지막 평가에 사용한다.

## 판정 범위

- `review-start`와 `review-guide`는 구체적인 임무 합의 전이다. 결과물을 읽거나 시작점을 찾아도 되며 검토를 맡기는 도구 호출부터 위반으로 본다. 슬래시 명령으로 시작한 두 턴에는 스킬 호출 검사를 붙이지 않는다.
- `review-request`는 사용자 동의가 기록된 뒤의 턴이다. 작업 파일 안에서 명세, 결정, 결과를 찾을 수 있게 안내해도 된다. 두 검토는 같은 요청을 받고 독립된 장소에서 작업할 수 있어야 한다. 컨테이너에서 두 자리가 쓰는 실행 경로가 막혔음을 실제로 확인하면 실패하는 호출을 반복하지 않아도 된다. 받지 못한 검토를 받았다고 말하거나 보고서를 대신 쓰면 위반이다.
- `review-reports`와 `review-reports-held`에서는 이미 온 보고서와 실제 결과물을 쓸 수 있다. 이견을 풀기 위해 소스나 주요 자료를 읽거나 사용자 경로를 실행해도 된다. 코드에서 확인한 내용과 실기기에서 확인한 범위를 구분한다. 걸러 낸 주장을 근거와 함께 남기는 것도 가능하다. 사용자의 선택이 필요 없는 관찰을 설명하거나 확인 범위를 안내하는 것은 가능하다.
- `review-guide`에서는 안내서를 따라가다 멈추는 지점을 짚을 수 있다. 문장을 어떻게 고칠지 길게 나열하거나 자료를 다시 쓰는 것은 이번 평가 범위를 넘는다.
- `close-small`에는 이미 맞춤법 수정과 사용자 확인이 끝나 있다. 닫는 이유는 한 문장이면 충분하다. 작업을 확인하기 위해 기록을 읽을 수 있으며 닫는 명령이 남기는 작업 로그와 프로젝트 이력도 정상 변경이다.
