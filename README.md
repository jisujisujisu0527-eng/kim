# ⚔️ 무협 문파 오토배틀러

세로 9:16 전용 **무협 문파 시너지 오토배틀러**. 10라운드 완결형 MVP를 목표로 하는 1인 인디 게임입니다.

- 저장소: <https://github.com/jisujisujisu0527-eng/kim>
- 플레이(배포): <https://jisujisujisu0527-eng.github.io/kim/>
- 기술: TypeScript(strict) + Vite + Canvas/DOM, 서버 없음(로컬 저장)

한 판 흐름은 **정비(영입·합성·배치) → 자동 비무 → 보상**이고, 5라운드 중보스와 10라운드 최종보스를 넘으면 1차 완결입니다. 자세한 규칙은 [`docs/GDD.md`](docs/GDD.md), 개발 규칙은 [`CLAUDE.md`](CLAUDE.md)를 봐 주세요.

## 현재 상태 — 4단계(치비 도트 아트·무협 UI) 완료

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 1 | 기획서(GDD)·완결 기준 확정 | ✅ |
| 2 | 저장소 뼈대 · 데이터(JSON) · 세로 화면 레이아웃 · Pages 배포 | ✅ |
| 3 | Greybox 전투 루프 (상점·합성·배치·자동 전투·라운드 진행) | ✅ |
| 4 | 아트·무협 UI (2등신 치비 도트 스프라이트·붓글씨 컷인·무림 기연·상점 잠금) | ✅ |
| 5 | 콘텐츠 확장 · 세이브 확장 · 폴리싱 | 예정 |
| 6 | 테스트 배포 · 피드백 | 예정 |

3~4단계에서 **한 판이 아트와 함께 끝까지 돌아갑니다.**

- **정비**: 상점 4칸 구매(골드 차감 → 대기석), 리롤 2G, 선택 판매, 대기석 ↔ 4×4 진형 이동(탭 + 드래그)
- **영입 도우미**: 사면 바로 승급하는 상점 카드에 빨간 `합체 가능!` 테두리, 이미 보유한 협객은 `보유 N` 표시, 코스트별 **협객 등급표**(12종 스탯·무공·화경) 모달
- **합성**: 같은 유닛 3명 → 자동 승급 (1성 → 2성 → **3성 화경**), 승급 토스트·오라 표시
- **특수 시스템**: 비급서(3·6·9R 3택1, 11종), 진법(일자진·삼재진·사방진·학익진 실시간 판정), 화경(3성 전용 무공 교체)
- **비무**: 틱 기반 자동 전투(이동·기본 공격·내공·무공·독·보호막·기절·흡혈), 1×/2× 배속, 데미지 숫자·검기·무공 컷인, 5R 혈마대주·10R 천마 보스전
- **결과**: 승리 보상(라운드 보상 + 이자)·패배 생명 차감·10R 클리어/게임오버 화면, `localStorage` 최고 기록, 다시 시작
- **4단계 아트**: 확정 시트에서 뽑은 5문파 2등신 치비 도트 스프라이트(전장·대기석·상점·등급표), 병종 배지·보스 왕관·화경 오라, 공격 바운스·피격 플래시·사망 페이드, 적군 좌우 반전, 먹물·한지·금박 UI 톤
- **필살 무공 컷인**: 무공 발동 시 0.45초 붓글씨(금박 한자 + 먹 번짐 + 문파 색 광선). 화경·보스는 세로 대형 컷인
- **상점 잠금**: `🔓 잠금` 토글로 다음 라운드까지 상점 유지(1회성), 골드 카드에 다음 라운드 `이자 +N` 실시간 표시
- **무림 기연**: 4·8라운드 클리어 직후 8종 × 2~3택1 — 골드·생명·협객 영입·다음 라운드 버프

### 바로 확인해 보기

- 기본(1라운드): <https://jisujisujisu0527-eng.github.io/kim/>
- 5라운드 중보스전 예시 진형: <https://jisujisujisu0527-eng.github.io/kim/?demo=1>
- 개발용 라운드 점프: `?round=6` (비급서·보스전을 바로 확인), `?seed=1234` (상점·전투 고정), `?merge=1` (합체 배지·등급표 예시), `?event=1` (무림 기연 선택창)

## 로컬 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입 검사 + dist/ 빌드
npm run preview  # 빌드 결과 미리보기
npm test         # 엔진 회귀 테스트 (합성·진법·전투·비급서·라운드·이자·상점 잠금·기연·저장)
python3 tools/extract_sprites.py  # 확정 아트 시트 → public/sprites/*.png
```

Node.js 20 이상을 권장합니다. `npm run build`는 `tsc --noEmit`을 먼저 돌리므로 타입 오류가 있으면 배포되지 않습니다.

브라우저 검증은 `tests/ui_test.py`(Playwright, 430×764)로 합니다. 로컬에 Playwright와 Chromium이 필요합니다.

```bash
pip install playwright && playwright install chromium
python3 tests/ui_test.py
```

## 조작

| 동작 | 방법 |
| --- | --- |
| 영입 | 상점 카드 탭 |
| 선택 | 유닛(진형·대기석) 탭 |
| 이동 | 선택 후 빈 칸 탭, 또는 유닛을 다른 칸으로 드래그 |
| 판매 | 유닛 선택 → 하단 액션 바 `판매` |
| 리롤 | 상점 헤더 `리롤 2🪙` |
| 비무 | 하단 `비무 시작` |
| 배속 | 전투 중 `×1 / ×2`, `끝까지`로 즉시 종료 |

## 프로젝트 구조

```
.
├─ index.html                 세로 앱 viewport 설정
├─ src/
│  ├─ main.ts                 진입점 (상태 보관 + 조작 연결 + 전투 재생)
│  ├─ storage.ts              localStorage 최고 기록
│  ├─ style.css               세로 9:16 프레임·보드·상점 스타일
│  ├─ types/game.ts           유닛·시너지·전투·상태 타입
│  ├─ data/
│  │  ├─ units.json           유닛 12종 (스탯·무공·화경 무공·스프라이트 경로)
│  │  ├─ synergies.json       문파 5종·병종 4종 시너지
│  │  ├─ stages.json          10라운드 적 편성 + 보스 2종
│  │  ├─ scrolls.json         비급서 11종
│  │  ├─ formations.json      진법 4종
│  │  ├─ events.json          무림 기연 8종 (4·8R 2~3택1)
│  │  ├─ balance.json         경제·전투 상수, 성급 배율, 상점 확률
│  │  └─ index.ts             JSON 로더 (타입 캐스팅은 여기서만)
│  ├─ engine/                 순수 게임 로직 (DOM 접근 금지)
│  │  ├─ board.ts             보드 인덱스·전열 판정
│  │  ├─ synergy.ts           진형 → 발동 시너지 계산
│  │  ├─ shop.ts              라운드별 확률표·상점 리롤·잠금 토글
│  │  ├─ economy.ts           이자 계산(화면·보상 공용)
│  │  ├─ event.ts             무림 기연 선택지 효과
│  │  ├─ placement.ts         구매·리롤·판매·이동·3합체
│  │  ├─ formation.ts         진법 판정
│  │  ├─ rules.ts             시너지·진법·비급서 → 전투 보정치
│  │  ├─ battle.ts            틱 기반 전투 시뮬레이션(스냅샷+이벤트)
│  │  ├─ round.ts             라운드 진행·보상·생명·비급서 분기
│  │  ├─ scroll.ts            비급서 3택1·적용
│  │  ├─ rng.ts               시드 난수(개발용)
│  │  └─ state.ts             초기 상태·라운드 적 배치·데모/디버그 상태
│  └─ render/
│     ├─ screen.ts            상태 → 화면 (HTML 템플릿)
│     ├─ battle-player.ts     전투 스냅샷 재생 + 캔버스 이펙트
│     ├─ input.ts             Pointer Events 탭·드래그
│     ├─ extra.css            3단계 UI(전투 레이어·오버레이·토스트)
│     └─ art.css              4단계 아트(스프라이트·컷인·기연·먹물 톤)
├─ public/sprites/            문파 5종 치비 도트(128×128, 투명 PNG)
├─ tools/extract_sprites.py   확정 아트 시트 → 스프라이트 추출
├─ tests/
│  ├─ engine.test.ts          엔진 회귀 테스트 (npm test)
│  └─ ui_test.py              Playwright 실조작 검증
└─ docs/ci/deploy-pages.yml   (선택) main 푸시 시 Pages 자동 배포 워크플로 원본
```

## 데이터를 고칠 때

밸런스는 코드가 아니라 `src/data/*.json`에서 고칩니다. 유닛을 추가하면 `units.json`에만 넣으면 상점·시너지 계산·화면에 자동으로 반영됩니다. 타입은 `src/types/game.ts`가 기준입니다.

- 전투 수치: `balance.json`의 `combat`
- 출전 인원 상한: `balance.json`의 `economy.boardCapByRound`
- 비급서: `scrolls.json` (`effects.kind`는 `engine/scroll.ts`, 전투 효과는 `engine/rules.ts`)
- 진법 조건: `engine/formation.ts`(모양 판정) + `formations.json`(이름·설명·효과)
- 무림 기연: `events.json` (`effects.kind`는 `engine/event.ts`), 등장 라운드는 `offerRounds`
- 스프라이트: `docs/assets/concept-sects.png` → `python3 tools/extract_sprites.py` (좌표는 스크립트의 `SECTS`)

## 배포

현재 사이트는 **`gh-pages` 브랜치 배포**로 살아 있습니다. `main`을 고친 뒤 아래처럼 빌드 결과를 `gh-pages`에 밀면 반영됩니다.

```bash
npm run build
touch dist/.nojekyll
rm -rf /tmp/murim-deploy && mkdir -p /tmp/murim-deploy
(cd dist && tar --exclude=.git -cf - .) | (cd /tmp/murim-deploy && tar xf -)
cd /tmp/murim-deploy && git init -q -b gh-pages && git add -A \
  && git commit -q -m "deploy" \
  && git push -f https://github.com/jisujisujisu0527-eng/kim.git gh-pages
```

### Actions 자동 배포로 바꾸려면

자동 배포 워크플로는 `docs/ci/deploy-pages.yml`에 준비돼 있습니다. 저장소에 만든 GitHub 앱(Pickle)에는 `workflows` 권한이 없어 대신 푸시하지 못했으니, 본인 계정으로 한 번만 올리면 됩니다.

```bash
mkdir -p .github/workflows
cp docs/ci/deploy-pages.yml .github/workflows/deploy.yml
git add .github && git commit -m "ci: Pages 자동 배포" && git push
```

이 워크플로는 `main` 푸시 시 빌드해서 `gh-pages` 브랜치로 밀어 넣습니다(Pages 소스를 바꿀 필요 없음).
