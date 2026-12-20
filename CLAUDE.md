# 하네스 유지보수

이 저장소는 연결된 프로젝트가 함께 사용하는 하네스 원본이다. 스킬별 확정 지침과 견본은 각 스킬 안에 보관하고, 앱에도 내장한 지침을 바꿀 때는 양쪽을 함께 맞춘다. 공통 개발 규칙은 `rules.md`에 있다.

## 고치기 전에

- 먼저 git pull로 GitHub 원격(origin/master)을 받고 그 위에서 고친다.
- 로컬에만 있는 커밋이 있으면 원격과 비교해 보이고, 합칠지 사용자에게 묻는다.

## Spec Kit 올리기

speckit-* 스킬 7개와 speckit/ 은 github/spec-kit 의 specify init 생성 결과 그대로다. 손으로 고치지 않는다. 하네스만의 방식은 flow · living-spec 등 하네스 스킬과 rules.md 에 둔다.

- 세션 시작 훅이 하루 한 번 새 버전을 알린다. 직접 보려면 node bin/harness.js speckit-check
- 연결된 프로젝트에 진행 중인 영역이 없을 때만 올린다
- node bin/harness.js speckit-update [vX.Y.Z] 로 올린다. uv 가 있어야 한다
- 이미 하네스에 있는 스킬 · 템플릿 · 스크립트만 바꾸고, 그것들이 새로 부르는 스크립트는 따라 넣는다
- 올린 뒤 git diff 로 바뀐 절을 본다
- 하네스 스킬이 가리키는 곳이 그대로인지 본다. flow 5단계의 speckit-implement 1~9 단계, SPECIFY_FEATURE_DIRECTORY, 템플릿 절 이름이다
- 달라졌으면 하네스 스킬 쪽을 고친다
- 연결된 프로젝트에서 .specify/scripts/bash/check-prerequisites.sh --json --paths-only 가 도는지 보고 커밋한다

## 변경 이력

| 날짜 | 변경 내용 | 대상 | 사유 |
|---|---|---|---|
| 2026-12-20 | 명령 막는 guard 훅(PreToolUse · PostToolUse · Stop · SubagentStop, 프로젝트 규칙 .claude/guard-rules.json)을 init 이 단다. rules 끝에 하네스 지도(스킬 · 에이전트 · 명령)를 원천에서 만들어 붙인다. rules.md 를 135줄 · 24,910바이트에서 70줄 · 12,000바이트 안으로 줄이고 구현 모델 · 지시문은 flow, CPU · worktree 합치기는 flow-all, 문서 언어는 living-spec, 디자인 조립은 design-consistency, 효과표는 retro 로 옮김. wiki 조각 지움 | `bin/guard.js`, `bin/map.js`, `bin/harness.js`, `rules.md`, `skills/flow`, `skills/flow-all`, `skills/living-spec`, `skills/design-consistency`, `skills/retro`, `test/` | 글 규칙이 지켜지지 않아 명령으로 드러나는 것은 장치로 막고, 늘 읽는 글을 줄임(사용자) |
| 2026-12-20 | llm-wiki 스킬을 지움. rules · README · flow · living-spec 의 wiki 줄도 뺌 | `skills/llm-wiki`, `rules.md`, `README.md`, `skills/flow`, `skills/living-spec` | 거의 쓰지 않음(사용자) |
| 2026-12-19 | 떨어짐 가르기: 작은 실수는 두 번, 설계 틀림은 한 번에 끝까지 도는 외부 담당 | rules.md, implementer, designer, bugfix | 사용자 |
| 2026-12-19 | 시도에서 배운다(시도 기록 · 가정 의심), 안 풀릴 때 차례에 끝까지 도는 외부 담당 | rules.md, implementer, designer | 사용자, codex persistent 방식 따름 |
| 2026-12-19 | 마감 줄에 판정 항목은 헌법이 정함 · 마감엔 새 기능만 자름, 근거 차례 줄에 프로젝트 목록 · 숫자는 헌법, 세는 점검에 앞 판으로도 잼 · 0 이어도 사진 판정 유지, 기억이 프로젝트 git 안일 수 있음 | `rules.md` | 규칙 자리 정리. 개발 방식은 rules, 제품 숫자는 헌법, 프로젝트 CLAUDE.md 는 자리 · 도구만(사용자) |
| 2026-12-19 | ~/.claude/skills 의 meta-plan-eng-review 를 skills/eng-plan-review 로 들여옴. gstack plan-eng-review 와 이름이 부딪히지 않게 앞뒤를 바꿈 | `skills/eng-plan-review`, `skills/flow`, `rules.md`, `README.md` | 개발 전용 스킬은 하네스로(사용자) |
| 2026-12-19 | 하네스와 gstack 에 같은 일 스킬이 있으면 하네스 먼저, gstack 은 이름으로 부를 때만 | `rules.md` | 계획 검토 · 코드 리뷰 · QA · 배포가 겹쳐 고르는 기준을 정함(사용자) |
| 2026-12-19 | 개발 스킬 meta-retro · meta-root-cause-capa 를 skills/retro · skills/root-cause-capa 로 들여옴. 그림 · 설명 스킬 explain-scene · codelab-mermaid 는 meta-skill 저장소의 meta-explain-scene · meta-mermaid 로 내보내고 figure-style 은 meta-image 에 합침 | `skills`, `rules.md`, `README.md`, `agents/designer.md`, `skills/bugfix`, `.gitignore` | 개발 전용은 하네스, 개발 밖에도 쓰는 그림 스킬은 meta 로(사용자). meta-plan-eng-review 는 gstack plan-eng-review 와 이름이 부딪혀 남김 |
| 2026-12-19 | rules.md 에 남은 모델 이름(Opus · Sonnet)을 지우고 에이전트 파일 · 프로젝트 역할 표를 가리키게 함. 스킬 목록에 codelab-mermaid 를 넣음 | `rules.md` | 모델 이름 한 곳 원칙과 어긋난 두 곳, 목록에서 빠진 스킬 하나를 맞춤(사용자) |
| 2026-12-19 | AI 결과물은 규칙 말고 도구 · 선호로 줄을 rules.md 에서 빼고 전역 ~/.claude/CLAUDE.md 로 옮김 | `rules.md` | 하네스를 안 쓰는 책 · 강의 그림 프로젝트에도 들어가게. 두 곳에 같은 글이 있던 중복을 한 곳으로(사용자) |
| 2026-12-19 | 끝까지 도는 모드(코드 담당은 관문에서 떨어져도 원인 → 고치기 → 작은 확인 → 관문을 되풀이), 같은 점검에서 세 번 떨어지면 멈추고 근거 사진을 붙여 designer 로. 판 끝 meta-retro 돌아보기, 자료별 효과표, 도구가 막는 규칙은 글을 줄임. 모델 이름은 에이전트 파일과 프로젝트 역할 표에만. 프로젝트가 게이트를 끄면 메인이 정함. 생성형 그림 줄은 figure-style 로 | `rules.md`, `agents/implementer.md`, `agents/designer.md`, `skills/bugfix`, `skills/flow`, `skills/flow-all` | 지시문 정리 인터뷰(사용자). 한 번 고쳐 멈춤이 관문 되풀이를 막았고 같은 규칙이 여러 곳에 흩어졌다 |
| 2026-12-19 | lessons check --diff 는 작업 폴더 장부가 아니라 갈래(head) 쪽 장부로 ① 을 본다 | `bin/lessons.js`, `test/lessons.test.js` | safe-merge 가 master 폴더에서 돌아, 갈래가 시험 이름과 장부 지킴을 함께 바꿔도 옛 장부로 막았다(F12 밤 고침) |
| 2026-12-17 | lessons 에 cover 줄(그럴듯하게 고친 곳): 뿌리 후보 · 기한 · 사용자 확인 · size(높이 0.3m · 폭 1m 밑) · skeleton:false 필수. allow 가 있는 open 줄은 "근거 자료 더 구하기" 필수. count 명령(cover · 짐작 · 장치 없음 · 기한 지난 수), due 가 cover 도 셈 | `bin/lessons.js`, `test/lessons.test.js` | 가린 것을 적을 곳 · 셀 장치가 없어 회수되지 않았다. 사용자 인터뷰 |
| 2026-12-17 | 안 풀릴 때의 차례 표를 rules.md 한 곳에(한 번 고침 → 설계 → 한 번 더 → 근거 자료 → 사용자에게 그림으로). 그럴듯하게는 정말 안 되는 곳만, 마감은 덮을 까닭 아님. 횟수를 따로 정하던 곳은 표를 가리킴. 프로젝트 자원 규칙 우선 | `rules.md`, `skills/bugfix`, `skills/flow-all`, `agents/implementer.md`, `agents/designer.md` | 문턱이 한 번 · 두 번 · 세 번으로 갈리고 마감 처리가 네 곳에서 달랐다. 사용자 인터뷰 |
| 2026-12-17 | lessons add · check --diff 가 새로 더한 test 지킴이 파일 통째(::함수 없음)면 거절한다. 옛 줄은 check 가 경고만 낸다 | `bin/lessons.js`, `test/lessons.test.js` | 지킴 183개 중 113개가 파일 통째라 안 시험 하나가 약해져도 못 잡았다 |
| 2026-12-17 | lessons 명령 추가(for · add · check · due · summary · tidy). 고침 장부 한 파일에 줄을 쌓고 check 가 거절 셋(장치 없음 · 꺼짐, 지킴 시험이 줄 변경 없이 약해짐, fix 커밋 · 남은 일에 줄 없음)을 본다. 장치 풀이는 프로젝트 resolvers.json 꽂개. 시험은 npm test | `bin/lessons.js`, `bin/harness.js`, `test/lessons.test.js`, `README.md` | 교훈과 버그 원인을 쌓아 개발에 쓰자는 사용자 요청. 옛 길 고침 5줄이 지킴 시험이 지워지거나 뒤집혀 말없이 사라진 일 |
| 2026-12-13 | 기술 스택을 constitution 에서 빼서 저장소 맨 위 architecture.md 로. constitution 은 제품 원칙만. 원칙이 바뀌면 그 턴에 constitution 판 번호를 올리고, 스택 · 구조가 바뀌면 plan 과 같은 커밋에서 architecture.md 를 고침 | `rules.md`, `skills/living-spec`, `skills/flow`, `skills/flow-all`, `skills/llm-wiki`, `agents/technical-researcher.md`, `README.md` | 사용자가 rules · CLAUDE.md · 헌법의 구분이 흐리다고 해, 기술 스택을 영어 이름 파일 하나로 두고 헌법은 계속 갱신하는 원칙 문서로 정함 |
| 2026-12-05 | stall-check 명령 추가. tasks 폴더의 서브에이전트 대화 끝부분을 읽어 멈춤 의심 · 오래 도는 중을 가른다. 메인은 서브에이전트가 도는 동안 20분마다 돌리고, 서브에이전트는 기다림 명령 없이 "기다릴게요"로 턴을 끝내지 않는다. 시험은 npm test | `bin/stall-check.js`, `bin/harness.js`, `test/`, `package.json`, `rules.md`, `agents/implementer.md`, `agents/designer.md`, `README.md` | 서브에이전트가 백그라운드 일의 끝 알림을 놓쳐 1시간 반 동안 멈췄는데 메인이 몰랐던 일 |
| 2026-12-05 | designer 에이전트 추가. 일을 설계 · 원인 찾기(designer) · 정해진 구현(implementer) · 단순한 일(Sonnet)로 나누고, 설계와 구현을 한 묶음에 섞지 않는다. 한 번 고쳐 안 된 버그는 designer 가 원인을 찾는다. spec · tasks 는 메인, 어려운 영역의 plan 은 designer 가 쓴다. 모델 이름은 에이전트 파일에만 둔다 | `agents/designer.md`, `agents/implementer.md`, `rules.md`, `skills/bugfix`, `skills/flow`, `README.md` | 설계가 정해진 구현까지 설계 담당 모델에 맡겨, 다른 앱에서도 나눠 쓰도록 하네스에 넣어 달라는 사용자 요청 |
| 2026-12-05 | explain-scene 스킬 추가. 개념 · 설계 · 원인 질문에 codex 이미지 생성으로 "지금 / 바뀐 뒤" 좌우 3D 장면을 그려 보이고 짧은 표로 설명한다 | `skills/explain-scene`, `rules.md`, `README.md` | 길 바탕 선을 장면 그림으로 설명하자 이해가 아주 잘 된다며 질문 답을 이렇게 해 달라는 사용자 요청 |
| 2026-11-27 | 서브에이전트는 보고 전에 자기 기다림 · 서버를 끄고 기다림에 시간 제한을 둔다. 메인은 묶음 끝마다 남은 기다림을 치운다 | `rules.md` | 끝난 에이전트의 기다림 83개가 며칠 남아 실행 중 39개로 보인 일 |
| 2026-11-15 | 구현은 implementer 서브에이전트(복잡 Opus · 단순 Sonnet)가 하고 메인은 지휘 · 검증만 한다. 동시 실행은 의존 · CPU 80 · heavy 잠금 · worktree로 정한다. 요구사항 변경은 living-spec, bugfix는 실제 버그만으로 입구를 나눴다. Spec Kit을 원본 생성 결과로 따라가는 speckit-check · speckit-update를 넣고 v1.4.0으로 올렸다. 고치기 전 원격을 먼저 받는다 | `agents/implementer.md`, `bin/harness.js`, `rules.md`, `skills/flow`, `skills/flow-all`, `skills/bugfix`, `skills/living-spec`, `skills/speckit-*`, `speckit/`, `README.md`, `CLAUDE.md` | 구현을 메인이 할 때와 서브에이전트가 할 때가 섞이고, 병렬 실행이 PC를 다 쓰고, spec 변경 때 쓸 스킬이 분명하지 않고, Spec Kit 업데이트를 따라가고 싶다는 사용자 요청 |
| 2026-11-16 | 기다리는 명령은 일 하나에 하나만, 다시 걸 때 옛 것을 끄고 다 쓴 서버도 끈다 | `rules.md` | 에이전트들이 끝났나 확인하는 반복을 겹겹이 남겨 실행 중 작업이 38개로 보이고 하루 넘은 서버가 남은 일 |
| 2026-11-15 | 큰 묶음이 끝나면 에이전트가 tasks.md 에 넘김 메모를 쓰고 새 에이전트가 잇는다 | `rules.md` | 한 서브에이전트를 오래 이어 써서 대화가 30만 넘게 쌓이자 실수와 사용량이 늘어 새 에이전트로 바꿔 달라는 사용자 요청 |
| 2026-11-14 | flow-all 스킬 추가. 여러 영역을 동시에 돌리고 spec · 화면 시안만 승인받으며 승인된 영역은 plan부터 합치기까지 묻지 않는다 | `skills/flow-all`, `rules.md`, `README.md` | spec은 대화로 승인하되 그 뒤 plan · tasks · 구현은 승인 없이 한 번에 끝까지 해 달라는 사용자 요청 |
| 2026-11-14 | wiki는 사용자가 llm-wiki를 직접 부를 때만 만든다. flow 마무리 · living-spec start · update · bugfix에서 저절로 부르던 것을 빼고 항상 먼저 읽기에서 wiki/overview.md를 뺐다 | `skills/llm-wiki`, `skills/flow`, `skills/living-spec`, `skills/bugfix`, `rules.md`, `README.md` | 개발이 끝날 때마다 wiki가 돌아서, 명시적으로 부를 때만 돌게 해 달라는 사용자 요청 |
| 2026-10-27 | 구조·포함 관계 그림만 색 테두리·이름표, 장면·비유·과정 그림은 둘째 견본처럼 흑백. 도구 화면도 생성형으로 그리고 표시를 남김 | `skills/figure-style`, 강의프로그램 앱의 `skill.figure-style` | 색이 필요 없는 그림에도 테두리 색이 들어가서, 견본 두 장(색 있음·없음)의 쓰임대로 나눠 달라는 사용자 요청 |
| 2026-10-26 | 전역 스타일의 적용 범위·선택자 충돌 추적과 실행 환경별 배치 검증 추가. 코드 블록의 줄 번호·본문 정렬을 측정 예시로 명시 | `skills/design-consistency`, `skills/tdd` | 책과 슬라이드의 같은 클래스 이름으로 세로 배치가 섞인 문제를 분석해, 독립 문서 검사와 앱 내 화면 검증의 차이를 반영함 |
| 2026-10-25 | 실제 PNG 2장을 첨부하는 생성형 그림 화풍과 명세 등록. 흑백 그림에 구조 구분용 여러 강조색을 사용 | `skills/figure-style`, 강의프로그램 앱의 `skill.figure-style` | 자유로운 다색 채움이 눈에 부담스러워, 사용자가 두 견본과 실제 샘플 3종을 확인하고 기본 화풍으로 확정함 |
