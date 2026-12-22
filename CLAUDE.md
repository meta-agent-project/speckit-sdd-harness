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

## 고친 뒤

- CHANGELOG.md 표 맨 위에 한 줄 더한다
