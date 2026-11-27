# CLAUDE.md — 무협 오토배틀러 개발 규칙

맥북에서 Claude Code로 이 저장소를 이어받을 때 지킬 규칙입니다. **이 파일과 `docs/GDD.md`가 1차 기획의 기준**입니다. 기획과 코드가 어긋나면 이 문서를 먼저 갱신하고 코드를 맞춥니다.

## 0. 프로젝트 한 줄

세로 9:16 모바일 전용, 5문파 × 4병종 시너지로 진형을 짜는 **10라운드 완결형 오토배틀러**. 서버 없음, 1인 개발, 웹(TypeScript + Vite) → PWA/APK 확장 가능.

- 저장소: `jisujisujisu0527-eng/kim`
- 배포: GitHub Pages (`https://jisujisujisu0527-eng.github.io/kim/`)
- 현재 단계: **2단계(화면 뼈대) 완료** → 다음은 3단계 Greybox 전투 루프

## 1. 절대 규칙 (깨면 안 되는 것)

1. **수치 하드코딩 금지.** 유닛 스탯·무공 계수·경제 값·상점 확률은 모두 `src/data/*.json`. 코드에는 상수 이름만 둔다.
2. **계층 분리.**
   - `src/engine/` = 순수 로직. DOM, `window`, `document`, 렌더러 import 금지. 같은 입력이면 같은 출력(테스트 가능).
   - `src/render/` = 상태 → 화면. 게임 규칙 판정 금지(계산은 engine에서 받아 표시만).
   - `src/main.ts` = 조립만.
3. **세로 9:16 전용.** `max-width: 430px`, 프레임 비율 9/16 고정. 가로 레이아웃을 만들지 않는다.
4. **입력은 Pointer Events 하나로.** 모바일 터치와 PC 마우스를 같은 코드로 처리한다(`pointerdown/move/up`). `touchstart` 전용 분기 금지.
5. **TypeScript strict 유지.** `strict`, `noUncheckedIndexedAccess` 켜 둔 상태를 낮추지 않는다.
6. **커밋 전 `npm run build` 필수.** 이 명령이 `tsc --noEmit`을 포함한다. 빌드가 깨진 채 푸시하면 Pages 배포가 멈춘다.

## 2. 레이아웃 규칙

화면은 위에서 아래로 한 줄로 쌓는다. 새 UI를 넣을 때는 이 순서와 높이 예산을 지킨다(430×764 기준).

| 영역 | 높이(대략) | 내용 |
| --- | --- | --- |
| 상단 바 | 42px | 라운드 / 골드 / 생명 / 정비·비무 상태 |
| 적 진형 | 가변(≈190px) | 4×4, 위가 후열(row 0), 아래가 전열(row 3) |
| VS | 12px | 구분선 |
| 아군 진형 | 가변(≈190px) | 4×4, 위가 전열(row 3) — 적과 가운데에서 만난다 |
| 시너지 | 28px | 가로 스크롤 뱃지 |
| 대기석 | 40px | 4칸 |
| 상점 | ≈104px | 4칸 + 리롤 |
| 안내 | 12px | 단계 표시 |

- 보드는 `display:grid; grid-template-columns: repeat(4, minmax(0,1fr))`로만 그린다.
- 제목·설명 텍스트가 넘치면 말줄임(`text-overflow: ellipsis`). 줄바꿈으로 높이를 밀지 않는다.
- 안전 영역: `env(safe-area-inset-*)` 고려. `overscroll-behavior: none`, `user-select: none`.
- 3단계에서 캔버스 이펙트를 넣더라도 **레이아웃은 DOM 유지**. 캔버스는 전투 연출용 오버레이로만.

## 3. 데이터 규칙

| 파일 | 책임 | 수정 시 주의 |
| --- | --- | --- |
| `src/data/units.json` | 유닛 12종(코스트 1~3, 각 4종) 스탯·무공 | `sect`/`classId`는 `types/game.ts`의 유니온과 일치 |
| `src/data/synergies.json` | 문파 5(2/4), 병종 4(2/3) 단계 효과 | `thresholds`는 오름차순, `effects.kind`는 엔진이 해석 |
| `src/data/stages.json` | 10라운드 적 편성, 5R·10R 보스 | `cell`은 `{col, row}` (row 0 후열 ~ row 3 전열) |
| `src/data/balance.json` | 경제·전투 상수, 성급 배율, 상점 확률 | 게임 감각 조정은 여기서만 |

- 유닛 id 형식: `문파_역할` 스네이크 케이스 (`hwasan_swordlord`).
- 보스는 `boss:<bossId>` 형태의 unitId로 보드에 올린다.
- 유닛 추가는 `units.json`만으로 충분하다. 단, 코스트별 4종 균형(1·2·3코 각 4종)을 깨지 않는다.
- JSON을 읽는 곳은 `src/data/index.ts` 하나. 다른 파일에서 JSON을 직접 import하지 않는다.

## 4. 전투·경제 규칙 요약

- 내공 게이지가 차면 무공 자동 발동. 내공은 공격 시 +10, 피격 시 +5 (`balance.combat`).
- 피해 = `max(최소 피해, 공격력 - 방어력)`, 치명타 배율 1.5.
- 성급 배율: 1성 ×1.0, 2성 ×1.8, 3성 ×3.2 (HP·공격력에만 적용).
- 합성: 같은 유닛 3개 → 다음 성급 1개. 상점 4칸, 리롤 2골드.
- 라운드 수입: 기본 5골드 + 이자(10골드당 1, 최대 5) + 스테이지 보상.
- 라이프 3. 비무에서 지면 1 감소, 0이면 패배. 10라운드 보스 처치 시 승리.

세부 수치와 표는 `docs/GDD.md`에 있다. 밸런스를 바꾸면 GDD 표도 같이 고친다.

## 5. 1차 완결선 (MVP 범위)

아래를 넘는 기능은 1차 완결 뒤로 미룬다.

- 유닛 **12종**, 10라운드, 보스 2종
- 문파 5 × 병종 4 시너지 (2단계 효과까지)
- **비급서**: 3·6·9라운드 클리어 후 3택1 강화
- **진법**: 일자진·삼재진·사방진·학익진 — 배치 모양 보너스
- **화경**: 3성 각성(오라 + 강화 무공)
- 무서버 로컬 저장(`localStorage`) — 도감·최고 기록·설정
- 모바일 세로 1화면, 한 손 조작

범위 밖(1차 제외): 계정/서버, PvP, 시즌 패스, 유닛 20종 이상, 스토리 컷신, 다국어.

## 6. 아트 방향 (4단계에서 적용)

**2등신 귀염뽀짝 치비 도트 무협.** 진지한 무협이 아니라, 작고 동글동글한 캐릭터가 무협 세계에서 떼로 싸우는 귀여운 톤이다.

> **확정 아트 시트**: `docs/assets/concept-sects.png` (5대 문파 2등신 치비 캐릭터 시트). 색·의상·무기 실루엣은 이 시트가 기준이다. 새 에셋을 뽑을 때도 이 시트를 레퍼런스로 넣는다.

- **비율**: 2등신(머리 1 : 몸 1). 머리 크게, 눈 크게, 손발 짧게.
- **도트 규격**: 유닛 스프라이트 기준 32×32px(전투 화면 표시 2~3배 확대, 픽셀 보정 `image-rendering: pixelated`). 보스는 48×48 또는 64×64.
- **팔레트**: 먹빛(짙은 청회색) 배경 + 오방색 포인트(화산=주홍, 소림=황금, 당문=보라, 마교=자주, 무당=옥색). 채도는 낮게, 캐릭터만 밝게.
- **표정·모션**: 2~3프레임 아이들(숨쉬기), 공격 1~2프레임, 피격 1프레임. 과장된 리액션 허용.
- **UI**: 종이·먹 질감의 납작한 패널, 금색 테두리. 지금의 다크 패널 + 금색 포인트 톤을 유지하되 질감만 입힌다.
- **임시 표시**: 2단계 화면의 이모지 글리프(`glyph`)와 색상은 4단계 전까지의 **플레이스홀더**다. 아트가 들어오면 `units.json`의 `glyph`를 스프라이트 경로로 바꾸고 렌더러에서 이미지로 그린다. 그 전까지 이모지를 없애지 않는다.
- 이미지 생성(AI)으로 에셋을 뽑을 때도 위 규격·팔레트를 프롬프트에 고정해 톤을 통일한다.

## 7. 코드 스타일

- 파일은 역할별 소문자(`board.ts`), 타입은 `PascalCase`, 상수는 `UPPER_SNAKE`.
- 화면 문구는 한국어, 코드 주석도 한국어(짧게). 식별자는 영어.
- 함수는 한 가지 일만. `engine`은 `data`를 인자로 받고 전역을 읽지 않는다.
- 매직 넘버 금지: 새 수치는 `balance.json`에 넣고 `types/game.ts`를 갱신.
- 상태 변경은 `engine`의 함수가 새 상태를 반환하는 방식으로. 렌더러에서 상태를 직접 변형하지 않는다.

## 8. 자주 쓰는 명령

```bash
npm install
npm run dev        # 개발 서버
npm run build      # 타입 검사 + 빌드 (커밋 전 필수)
npm run preview    # 빌드 결과 확인
npm run typecheck  # 타입만 검사
```

## 9. 배포

- 사이트: <https://jisujisujisu0527-eng.github.io/kim/>
- **현재 Pages 소스는 `gh-pages` 브랜치**(Deploy from a branch)이고, `main`에는 빌드 산출물을 올리지 않는다.
- 자동 배포 워크플로 원본은 `docs/ci/deploy-pages.yml`. 활성화하려면 본인 계정으로 `.github/workflows/deploy.yml`로 복사해 커밋·푸시한다(Pickle 앱 토큰에는 `workflows` 권한이 없어 대신 푸시할 수 없다).
- 워크플로는 `main` 푸시 → `npm ci && npm run build` → `dist/`를 `gh-pages`로 force push. Pages 소스를 바꾸지 않아도 된다.
- 워크플로 없이 수동 배포:

```bash
npm run build && touch dist/.nojekyll
cd dist && git init -q -b gh-pages && git add -A && git commit -q -m deploy \
  && git push -f https://github.com/jisujisujisu0527-eng/kim.git gh-pages
```

- `vite.config.ts`의 `base: './'`는 `/kim/` 하위 경로 배포에서도 동작한다. 클라이언트 라우팅을 넣게 되면 그때 `base: '/kim/'`로 바꾼다.
- 배포 실패 시 `gh run list -R jisujisujisu0527-eng/kim`(Actions 사용 시) 또는 `gh api repos/jisujisujisu0527-eng/kim/pages/builds/latest`로 확인.

> 권한 메모: 이 저장소를 다루는 Pickle GitHub 앱에는 저장소 생성·`workflows` 파일 쓰기·Pages 설정 권한이 없다. 코드 푸시(일반 파일)와 브랜치 생성은 가능하므로, 위 두 가지만 본인 계정에서 하면 된다.

## 10. 다음 작업 (3단계 Greybox)

1. `engine/combat.ts`: 틱 기반 전투 시뮬레이션(이동·공격·내공·무공 발동), 결과 이벤트 배열 반환.
2. `engine/placement.ts`: 드래그로 대기석 ↔ 보드 이동, 합성 판정.
3. `engine/round.ts`: 라운드 시작 → 전투 → 보상 → 다음 라운드, 라이프 차감.
4. `render/`: Pointer Events로 타일 드래그, 전투 이벤트를 캔버스 오버레이로 재생.
5. 저장: `localStorage`에 진행도·최고 기록. 스키마 버전 필드 필수.
