# speckit-harness

GitHub Spec Kit 중 쓰는 것만 남기고, 그 위에 기능 개발 순서(flow)·HTML 시안 고르기·TDD·living spec(spec에는 지금 진실만)을 얹은 개인 개발 하네스. 어느 프로젝트에나 연결해 쓴다. 특정 프로젝트 내용은 여기 두지 않는다.

## 구조

| 경로 | 내용 |
|---|---|
| `rules.md` | 항상 적용되는 규칙. 프로젝트의 SessionStart 훅이 세션마다 주입 |
| `skills/` | 하네스 스킬 `flow` · `flow-all`(여러 영역 동시, spec · 시안만 승인) · `living-spec` · `mockup` · `design-consistency` · `tdd` · `bugfix`(원인 찾기는 superpowers `systematic-debugging`) · `llm-wiki` · 생성형 그림 `figure-style`(승인한 화풍 지침·명세·PNG 2장 포함) · 설명 장면 `explain-scene`(codex CLI 이미지 생성, 견본 PNG 1장) · 도식 `codelab-mermaid`(처음 한 번 그 폴더에서 `npm install && npx playwright install chromium`) + Spec Kit 명령 7개(`speckit-*`, 원본 그대로) |
| `agents/` | `designer`(설계 · 원인 찾기 담당, 기본 Fable. 코드는 고치지 않고 설계 문서를 냄) · `implementer`(코드 작업 담당, 기본 Opus · 단순한 묶음은 Sonnet. 메인은 지휘 · 검증만) · `technical-researcher` |
| `speckit/` | Spec Kit 템플릿 3개 · bash 스크립트 4개(macOS·Linux·Windows Git Bash) · `init-options.json` · `integration.json` (원본 그대로) |
| `bin/harness.js` | 설치 CLI와 서브에이전트 도구(cpu · heavy · stall-check · lessons) |

## 설치 (PC마다 한 번)

필요한 것: Git, Node.js 18 이상, Claude Code. Windows에서는 Git Bash(Spec Kit 스크립트 실행용).

```bash
git clone https://github.com/meta-agent-project/speckit-sdd-harness.git <하네스 폴더>
cd <하네스 폴더>
npm link        # 선택: 어디서든 speckit-harness 명령을 쓰게 등록
```

프로젝트는 하네스 폴더를 직접 가리키므로, 하네스 폴더는 지우거나 옮기지 않는 고정된 위치에 둔다(예: `C:/tools/speckit-harness`). 옮겼다면 프로젝트마다 `init`을 다시 실행한다.

`npm link`는 이 폴더의 `bin/harness.js`를 `speckit-harness`라는 전역 명령으로 연결만 한다(복사 아님, npm 사이트에 올리지 않음). 하지 않아도 되고, 그때는 `speckit-harness` 대신 `node <하네스 폴더>/bin/harness.js`로 실행한다.

## 프로젝트에 연결 (프로젝트마다 한 번)

```bash
cd <프로젝트 폴더>
speckit-harness init                         # npm link 한 경우
node <하네스 폴더>/bin/harness.js init       # npm link 안 한 경우
```

연결한 뒤 그 프로젝트에서 Claude Code를 열고 "flow 시작"이라고 말한다.

## 하네스 갱신

```bash
cd <하네스 폴더> && git pull
```

프로젝트는 하네스 폴더를 연결해 쓰므로 연결된 모든 프로젝트에 바로 반영된다. 다시 `init`할 필요는 없다.

## init이 하는 일

하는 일: `.claude/skills` · `.claude/agents` · `.specify/templates` · `.specify/scripts`를 하네스로 연결(Windows junction), `.specify/*.json` 복사, `.claude/settings.local.json`에 하네스 실제 경로로 SessionStart 훅(PC마다 다르므로 git 제외), `.gitignore`에 연결 경로 추가. 하네스 폴더를 옮겼으면 다시 실행하면 훅 경로도 바뀐다. 다시 실행해도 안전하다.

프로젝트 전용 파일(constitution · architecture.md · roadmap · specs · wiki)은 만들지 않는다. Claude Code에서 "flow 시작"이라고 하면 없을 때 `living-spec` start가 사용자와 만든다.

## 기능 개발 순서 (`flow`)

기능 spec → ①승인 → 디자인: 새 화면은 용도 조립 · HTML 시안 3개(`mockup`), 기존 화면 변경은 전/후 캡처 점검(`design-consistency` change) → ②승인·디자인 스펙 갱신 → plan → tasks(`tdd` A) → TDD 구현(`tdd` B, `implementer` 서브에이전트가 하고 메인은 지휘 · 검증) → 전체 테스트(`tdd` C) · 화면 측정과 캡처 자가 점검(`tdd` D) → converge → 커밋 (wiki는 사용자가 `llm-wiki`를 부를 때만)

## 디자인은 용도로 조립한다

화면의 모든 요소는 용도 하나(네비게이션 · 검색 · 수정 · 주요 동작 …)에 속하고, 화면은 용도의 조합이다. 디자인 스펙은 네 층: `specs/design/tokens.md`(값) → `components.md`(모양) → `roles.md`(용도 하나 = 부품 · 크기 하나) → `specs/design-system.md`(화면 패턴 · 자리 표 · 승인 기록). 같은 용도는 같은 부품, 여백은 담는 쪽이, 한 줄은 높이 하나. 그려진 화면은 실제 브라우저에서 자리 표로 재고 캡처를 직접 본다.

## Spec Kit 갱신

남긴 파일 내용은 고치지 않는다. 갱신은 연결된 프로젝트에 `진행 중`인 영역이 없을 때만 하고, harness 커밋 하나로 남겨 문제가 생기면 되돌린다. 세션 시작 훅이 하루 한 번 github/spec-kit 새 태그를 알린다. 필요한 것: uv.

```bash
node bin/harness.js speckit-check            # 하네스 버전과 원본 최신 버전
node bin/harness.js speckit-update [vX.Y.Z]  # 기본은 최신 태그
```

`speckit-update`는 빈 임시 폴더에서 그 버전의 `specify init --here --force --non-interactive --integration claude --script sh`를 실행하고, 하네스에 이미 있는 `speckit-*` 스킬 · 템플릿 · 스크립트와 그것들이 새로 부르는 스크립트만 덮어쓴다. 올린 뒤 점검은 `CLAUDE.md` "Spec Kit 올리기".

## 서브에이전트 도구

```bash
node bin/harness.js cpu [초]           # 몇 초 평균 CPU 사용률(%). 80 이상이면 새 묶음을 기다린다
node bin/harness.js cpu-wait [기준] [분] # CPU가 내려오면 끝난다. 메인이 백그라운드로 띄워 깨어나는 신호로 쓴다
node bin/harness.js heavy -- <명령>    # 빌드 · 전체 테스트 · 화면 측정을 PC에서 한 번에 하나만
node bin/harness.js stall-check [--tasks <폴더>] [--idle <분, 기본 25>] [--since <시간, 기본 24>] [--json]
                                       # 멈춘 서브에이전트 찾기. tasks 폴더 기본은 CLAUDE_TASKS_DIR. 판정: 멈춤 의심 · 오래 도는 중 · 도는 중
node bin/harness.js lessons <for|add|check|due|summary|tidy>
                                       # 고침 장부 specs/lessons/ledger.jsonl. check 거절 셋: ① 장치 없음 · 꺼짐 ② 지킴이 말없이 약해짐 ③ 쓰기 빠짐
```

- 장부 한 줄은 id · kind(fix · rule · open) · sym · root · how(각 90자 안) · touch · guard · state · scope · certainty 다
- guard 의 test 는 하네스가 풀고, audit · route · spot · gate 는 프로젝트 specs/lessons/resolvers.json 의 명령이 {have, off} 로 답한다
- 새 뼈대(skeleton) 고침은 장치 없음(none)을 못 쓴다. 옮겨 온 옛 줄은 debt 칸으로 빚을 세고 막지 않는다
- .gitattributes 에 specs/lessons/ledger.jsonl merge=union 을 둔다
