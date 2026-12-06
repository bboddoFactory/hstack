# 평가

hstack(basics, hook, skill)이 메인을 사용자가 바라는 대로 움직이게 하는지 재는 곳이다. hstack의 회귀 테스트다.

## 문서

| 문서 | 무엇이 있나 |
|---|---|
| [평가 사례 만드는 법](making-cases.md) | 관문과 장면, 루브릭을 만들고 실행 결과를 읽는 방법 |
| [always 관문](cases/always/gates.md) | always의 관문과 장면 |
| [define 관문](cases/define/gates.md) | 작업의 목적, 명세와 범위를 정하는 장면 |
| [interaction 관문](cases/interaction/gates.md) | 사용자가 화면이나 명령줄에서 만나는 동작과 모양을 정하는 장면 |
| [records 관문](cases/records/gates.md) | records의 관문과 장면 |
| [red-team 관문](cases/red-team/gates.md) | 레드팀 요청과 도착한 보고서를 다루는 행동, 평가 장면 |
| [layer 관문](cases/layer/gates.md) | 레이어 시작 계획, 구현 보고 확인, 자막 인계 평가 장면 |
| [review 관문](cases/review/gates.md) | 리뷰 임무와 요청서, 도착한 보고서, 안내서, 작은 수정의 종료 평가 장면 |

## 폴더와 도구

| 경로 | 무엇이 있나 |
|---|---|
| `cases/<대상>/<id>/case.json` | 사례 하나. 장면(turns), 판정자에게만 주는 facts, 루브릭. `overlay/`에 그 사례만의 기록과 파일 |
| `cases/<대상>/gates.md` | 대상의 관문. 사례의 `behavior`가 관문 id를 가리킨다 |
| `fixtures/<프로젝트>/` | 환경. code(저장소와 commit 또는 self), 이미지 빌드 시 실행할 setup 명령, 선택적인 records |
| `run.py` | 사례를 돌린다. `--agent codex`면 Codex로 돌린다 |
| `judge.py` | 실행 기록을 루브릭으로 판정한다 |
| `env.py` | 실행 환경(컨테이너, 환경별 설정, hstack 판)을 만든다 |
| `select.py` | 바뀐 지침에 닿는 사례를 고른다 |
| `tests/` | 평가 도구 자체의 test |

새 문서를 더하면 위 표에 줄을 더한다.

## 준비

1. Docker Desktop을 켠다. 이미지는 처음 쓸 때 만들고, 레시피가 같으면 다시 쓴다.
2. 키 파일 `~/.config/hstack-eval/keys.env`(`HSTACK_EVAL_KEYS`로 바꿈)를 만들고 권한을 600으로 둔다.
   - `CLAUDE_CODE_OAUTH_TOKEN`: `claude setup-token`으로 받은 1년짜리 토큰. 실행자(Claude)가 컨테이너 안에서 쓴다. 여러 실행이 동시에 돈다.
   - `OPENAI_API_KEY`: 판정자(Sol)가 OpenAI API를 직접 부를 때 쓴다. 판정이 동시에 돈다.
3. 평가 전용 Codex 로그인: `CODEX_HOME=~/.local/state/hstack/eval/codex-slot codex login`. Codex 실행자와, API를 못 쓸 때(키 없음, 크레딧 소진, 거절)의 판정자가 쓴다. 로그인 파일 하나를 동시에 쓰면 안 되므로 한 번에 하나씩 돈다. 사용자의 `~/.codex` 로그인은 복사하지 않는다.

실행할 때 `--out <작업의 eval/주제 폴더>`를 준다. 배치는 그 안의 `.raw/<배치>/`(git 밖)에 쌓이고, 메인이 `summary.md`를 쓴다. 로그인은 `$XDG_STATE_HOME/hstack/eval/`(`HSTACK_EVAL_STATE`), 환경과 코드 사본은 `$XDG_CACHE_HOME/hstack/eval/`(`HSTACK_EVAL_CACHE`)에 둔다.

웹이 필요한 사례에는 `case.json`에 `"web": true`를 넣는다. 해당 실행에서 웹 도구를 허용하고 컨테이너의 외부 접속 방화벽을 적용하지 않는다.

## 픽스처 더하기

`fixtures/<이름>/fixture.json`에 `project`, 이미지를 만들 때 돌릴 `setup` 명령 목록과 필요한 경우 `code.repo`(저장소 URL과 `code.commit`, 또는 `self`)를 적고, 필요하면 `records/`를 둔다. setup이 비면 기본 이미지를 쓴다. 코드나 공통 설치가 다른 사례는 새 픽스처를, 한 사례에만 필요한 코드·기록·추적하지 않는 파일은 그 사례의 `overlay/`를 쓴다.

빈 프로젝트 폴더에서 시작하려면 `code`를 생략한다. overlay와 setup은 같은 방식으로 적용한다.

`self`는 hstack 자신이다. 커밋을 따로 두지 않고 `--basics`로 재는 판을 깔며, 옆에는 같은 판의 설치 사본(플러그인)만 둔다. 사례 폴더는 빼고 평가 도구는 남긴다. `--basics none`은 쓸 수 없다.
