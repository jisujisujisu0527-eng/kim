# ⚔️ 무협 문파 오토배틀러

세로 9:16 전용 **무협 문파 시너지 오토배틀러**. 10라운드 완결형 MVP를 목표로 하는 1인 인디 게임입니다.

- 저장소: <https://github.com/jisujisujisu0527-eng/kim>
- 플레이(배포): <https://jisujisujisu0527-eng.github.io/kim/>
- 기술: TypeScript(strict) + Vite + Canvas/DOM, 서버 없음(로컬 저장)

한 판 흐름은 **정비(영입·합성·배치) → 자동 비무 → 보상**이고, 5라운드 중보스와 10라운드 최종보스를 넘으면 1차 완결입니다. 자세한 규칙은 [`docs/GDD.md`](docs/GDD.md), 개발 규칙은 [`CLAUDE.md`](CLAUDE.md)를 봐 주세요.

## 현재 상태 — 2단계 완료

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 1 | 기획서(GDD)·완결 기준 확정 | ✅ |
| 2 | 저장소 뼈대 · 데이터(JSON) · 세로 화면 레이아웃 · Pages 배포 | ✅ |
| 3 | Greybox 전투 루프 (배치·자동 전투·라운드 진행) | ⏭ 다음 |
| 4 | 아트·사운드 톤 통일 (2등신 치비 도트) | 예정 |
| 5 | 콘텐츠 확장 · 세이브 · 폴리싱 | 예정 |
| 6 | 테스트 배포 · 피드백 | 예정 |

2단계 산출물은 **화면 뼈대**입니다. 상단 라운드/골드/생명 바, 적·아군 4×4 진형, 시너지 뱃지, 하단 대기석 4칸·상점 4칸이 실제 데이터로 그려지고, 3단계에서 여기에 조작과 전투 로직만 얹으면 됩니다. (상점 리롤·배치는 아직 비활성)

기획에는 3대 특수 시스템도 확정돼 있습니다 — **비급서**(3·6·9R 3택1), **진법**(일자진·삼재진 등 배치 보너스), **화경**(3성 각성 오라·강화 무공). 아트는 **2등신 치비 도트 무협**이며 확정 시트는 [`docs/assets/concept-sects.png`](docs/assets/concept-sects.png)입니다.

- 기본 화면(1라운드): <https://jisujisujisu0527-eng.github.io/kim/>
- 예시 진형 미리보기(5라운드 중보스전): <https://jisujisujisu0527-eng.github.io/kim/?demo=1>

## 로컬 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입 검사 + dist/ 빌드
npm run preview  # 빌드 결과 미리보기
```

Node.js 20 이상을 권장합니다. `npm run build`는 `tsc --noEmit`을 먼저 돌리므로 타입 오류가 있으면 배포되지 않습니다.

## 프로젝트 구조

```
.
├─ index.html                 세로 앱 viewport 설정
├─ src/
│  ├─ main.ts                 진입점 (데이터 로드 → 상태 생성 → 렌더)
│  ├─ style.css               세로 9:16 프레임·보드·상점 스타일
│  ├─ types/game.ts           유닛·시너지·보드·상태 타입
│  ├─ data/
│  │  ├─ units.json           유닛 12종 (스탯·무공)
│  │  ├─ synergies.json       문파 5종·병종 4종 시너지
│  │  ├─ stages.json          10라운드 적 편성 + 보스 2종
│  │  ├─ balance.json         경제·전투 상수, 성급 배율, 상점 확률
│  │  └─ index.ts             JSON 로더 (타입 캐스팅은 여기서만)
│  ├─ engine/                 순수 게임 로직 (DOM 접근 금지)
│  │  ├─ board.ts             4×4 보드 인덱스·전열 판정
│  │  ├─ synergy.ts           진형 → 발동 시너지 계산
│  │  ├─ shop.ts              라운드별 확률표·상점 리롤
│  │  └─ state.ts             초기 상태·라운드 적 배치·데모 상태
│  └─ render/screen.ts        상태 → 화면 (HTML 템플릿)
└─ docs/ci/deploy-pages.yml   (선택) main 푸시 시 Pages 자동 배포 워크플로 원본
```

## 데이터를 고칠 때

밸런스는 코드가 아니라 `src/data/*.json`에서 고칩니다. 유닛을 추가하면 `units.json`에만 넣으면 상점·시너지 계산·화면에 자동으로 반영됩니다. 타입은 `src/types/game.ts`가 기준입니다.

## 배포

현재 사이트는 **`gh-pages` 브랜치 배포**로 살아 있습니다. `main`을 고친 뒤 아래처럼 빌드 결과를 `gh-pages`에 밀면 반영됩니다.

```bash
npm run build
touch dist/.nojekyll
cd dist && git init -q -b gh-pages && git add -A \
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
