/**
 * 엔진 회귀 테스트 (그레이박스 검증용).
 * 실행: npm run test:engine
 */
import { loadGameData } from '../src/data';
import { createInitialState, createHintDebugState, enemiesForRound, refresh } from '../src/engine/state';
import { buyUnit, moveUnit, resolveMerges, sellUnit, reroll, cloneState } from '../src/engine/placement';
import { detectFormations } from '../src/engine/formation';
import { simulateBattle } from '../src/engine/battle';
import { applyScroll, offerScrolls } from '../src/engine/scroll';
import { continueAfterResult, pickScroll, resolveBattle, startBattle } from '../src/engine/round';
import { createRng } from '../src/engine/rng';
import { buildUnitRules, boardCapForRound } from '../src/engine/rules';
import { countOwned, mergeReadyOnBuy, shopHints } from '../src/engine/hints';
import { buildCodex, CODEX_MERGE_RULE } from '../src/engine/codex';
import { renderScreen } from '../src/render/screen';
import { loadSave, recordProgress } from '../src/storage';
import type { GameState, PlacedUnit } from '../src/types/game';

const data = loadGameData();
let failures = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

function put(state: GameState, unitId: string, star: 1 | 2 | 3, col: number, row: number): PlacedUnit {
  const placed: PlacedUnit = {
    instanceId: `t-${unitId}-${col}-${row}-${Math.random().toString(36).slice(2, 7)}`,
    unitId,
    star,
    cell: { col, row },
  };
  state.ally[row * 4 + col] = placed;
  return placed;
}

// ── 1. 합성 ─────────────────────────────────────────────
{
  console.log('\n[합성] 3명 합체 → 2성 → 화경');
  const state = createInitialState(data, createRng(7));
  state.ally = Array.from({ length: 16 }, () => null);
  state.bench = Array.from({ length: 4 }, () => null);

  state.bench[0] = { instanceId: 'b1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  state.bench[1] = { instanceId: 'b2', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  put(state, 'hwasan_swordsman', 1, 0, 3);
  const merges = resolveMerges(state, data);
  check('1성 3명 → 2성 1명', merges.length === 1 && merges[0]?.star === 2);
  const count =
    state.ally.filter((u) => u?.unitId === 'hwasan_swordsman').length +
    state.bench.filter((u) => u?.unitId === 'hwasan_swordsman').length;
  check('합성 후 1명만 남음', count === 1, `남은 수 ${count}`);
  check('진형 자리를 유지', state.ally[12]?.star === 2, `row3col0=${state.ally[12]?.star}`);

  state.bench[0] = { instanceId: 'c1', unitId: 'hwasan_swordsman', star: 2, cell: { col: 0, row: 0 } };
  state.bench[1] = { instanceId: 'c2', unitId: 'hwasan_swordsman', star: 2, cell: { col: 0, row: 0 } };
  const merges2 = resolveMerges(state, data);
  check('2성 3명 → 3성 화경', merges2.some((m) => m.star === 3 && m.awaken));
  check('화경 유닛 1개', state.ally[12]?.star === 3);
}

// ── 2. 상점·구매·판매·이동 ─────────────────────────────
{
  console.log('\n[정비] 구매 · 리롤 · 판매 · 이동');
  const rng = createRng(11);
  let state = createInitialState(data, rng);
  const goldBefore = state.gold;
  const slot = state.shop[0];
  const bought = buyUnit(state, data, 0);
  check('구매 성공', bought.ok);
  state = bought.state;
  const unit = slot?.unitId ? data.unitById.get(slot.unitId) : null;
  check('골드 차감', state.gold === goldBefore - (unit?.cost ?? 0), `${state.gold}`);
  check('대기석으로 이동', state.bench.filter(Boolean).length === 1);
  check('상점 자리 sold 처리', state.shop[0]?.sold === true);

  const beforeReroll = state.gold;
  const rolled = reroll(state, data, rng);
  state = rolled.state;
  check('리롤 2골드', state.gold === beforeReroll - 2);
  check('리롤 후 4칸', state.shop.filter((s) => s.unitId && !s.sold).length === 4);

  state.gold = 0;
  const poor = buyUnit(state, data, 0);
  check('골드 부족 시 구매 거부', !poor.ok);

  state.gold = 10;
  const benchUnit = state.bench.find(Boolean);
  const moved = moveUnit(state, data, { zone: 'bench', index: 0 }, { zone: 'board', index: 13 });
  state = moved.state;
  check('대기석 → 진형 이동', state.ally[13]?.instanceId === benchUnit?.instanceId);

  const sold = sellUnit(state, data, { zone: 'board', index: 13 });
  check('판매 골드 지급', sold.state.gold === 11, `${sold.state.gold}`);
  check('판매 후 빈 칸', sold.state.ally[13] === null);

  // 출전 상한
  const cap = boardCapForRound(data.balance.economy.boardCapByRound, 1);
  check('1라운드 출전 상한 3', cap === 3);
  let crowded = cloneState(state);
  crowded.ally = Array.from({ length: 16 }, () => null);
  crowded.bench = Array.from({ length: 4 }, () => null);
  put(crowded, 'sorim_monk', 1, 0, 3);
  put(crowded, 'sorim_monk', 1, 1, 3);
  put(crowded, 'mudang_taoist', 1, 2, 3);
  crowded.bench[0] = { instanceId: 'x1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  const blocked = moveUnit(crowded, data, { zone: 'bench', index: 0 }, { zone: 'board', index: 3 });
  check('상한 초과 배치 거부', !blocked.ok);
}

// ── 3. 진법 ─────────────────────────────────────────────
{
  console.log('\n[진법] 일자진 · 삼재진 · 사방진 · 학익진');
  const state = createInitialState(data, createRng(3));
  state.ally = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordsman', 1, 0, 3);
  put(state, 'hwasan_swordsman', 1, 1, 3);
  put(state, 'sorim_monk', 1, 2, 3);
  let formations = detectFormations(state.ally, data);
  check('일자진 (한 줄 3명)', formations.some((f) => f.id === 'ilja'), formations.map((f) => f.id).join(','));

  const tri = createInitialState(data, createRng(4));
  tri.ally = Array.from({ length: 16 }, () => null);
  put(tri, 'hwasan_swordsman', 1, 0, 3);
  put(tri, 'hwasan_swordsman', 1, 1, 3);
  put(tri, 'sorim_monk', 1, 0, 2);
  const triFormations = detectFormations(tri.ally, data);
  check('삼재진 (전열 삼각형)', triFormations.some((f) => f.id === 'samjae'), triFormations.map((f) => f.id).join(','));
  check('일자진 대상 3명', formations.find((f) => f.id === 'ilja')?.unitIds.length === 3);

  state.ally = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordsman', 1, 0, 0);
  put(state, 'hwasan_swordsman', 1, 3, 0);
  put(state, 'hwasan_swordsman', 1, 0, 3);
  put(state, 'hwasan_swordsman', 1, 3, 3);
  formations = detectFormations(state.ally, data);
  check('사방진 (네 모서리)', formations.some((f) => f.id === 'sabang'));

  state.ally = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordsman', 1, 0, 3);
  put(state, 'hwasan_swordsman', 1, 1, 3);
  put(state, 'sorim_monk', 1, 2, 2);
  put(state, 'sorim_monk', 1, 3, 2);
  formations = detectFormations(state.ally, data);
  check('학익진 (좌우 2:2)', formations.some((f) => f.id === 'hakik'));

  // 진법 버프가 규칙에 반영되는지
  const rules = buildUnitRules(refresh(state, data), data);
  const rule = rules.get(state.ally[12]?.instanceId ?? '');
  check('학익진 치명타 +10% 규칙 반영', (rule?.critChance ?? 0) >= 0.1, `${rule?.critChance}`);
}

// ── 4. 시너지 → 전투 스탯 ────────────────────────────────
{
  console.log('\n[시너지] 규칙 합산');
  const state = createInitialState(data, createRng(5));
  state.ally = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordsman', 1, 0, 3);
  put(state, 'hwasan_blade', 1, 1, 3);
  put(state, 'hwasan_swordlord', 1, 2, 3);
  refresh(state, data);
  const synergies = state.synergies.map((s) => `${s.id}:${s.level}`);
  check('화산 2단계 활성', state.synergies.some((s) => s.id === 'hwasan' && s.level === 1), synergies.join(','));
  const rules = buildUnitRules(state, data);
  const rule = rules.get(state.ally[12]?.instanceId ?? '');
  check('화산 치명타 +15%', Math.abs((rule?.critChance ?? 0) - 0.15) < 1e-6, `${rule?.critChance}`);
}

// ── 5. 전투 ─────────────────────────────────────────────
{
  console.log('\n[전투] 시뮬레이션 · 무공 · 승패');
  const rng = createRng(42);
  const state = createInitialState(data, rng);
  state.ally = Array.from({ length: 16 }, () => null);
  state.enemy = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordsman', 1, 1, 3);
  put(state, 'sorim_monk', 1, 0, 3);
  put(state, 'mudang_taoist', 1, 2, 3);
  state.enemy[13] = { instanceId: 'e1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 1, row: 3 } };
  state.enemy[14] = { instanceId: 'e2', unitId: 'dangmun_thrower', star: 1, cell: { col: 2, row: 3 } };
  refresh(state, data);

  const result = simulateBattle(state, data, createRng(99));
  check('스냅샷 생성', result.snapshots.length > 5, `${result.snapshots.length}`);
  check('이벤트에 무공 발동 포함', result.events.some((e) => e.kind === 'skill'));
  check('이벤트에 피해/사망 포함', result.events.some((e) => e.kind === 'damage') && result.events.some((e) => e.kind === 'death'));
  check('스냅샷 좌표 유효', result.snapshots.every((s) => s.units.every((u) => u.x >= 0 && u.x <= 4 && u.y >= 0 && u.y <= 8)));
  check('전투 시간 40초 이내', result.seconds <= 40.5, `${result.seconds}`);
  check('승패 판정 존재', ['win', 'lose', 'draw'].includes(result.outcome), result.outcome);
  console.log(`       → 결과 ${result.outcome}, ${result.seconds.toFixed(1)}초, 아군 ${result.allyAlive}명 생존`);

  // 무당 패시브: 회피·반격
  let sawEvade = false;
  let sawCounter = false;
  for (let seed = 1; seed <= 6; seed += 1) {
    const mudang = createInitialState(data, createRng(seed));
    mudang.ally = Array.from({ length: 16 }, () => null);
    mudang.enemy = Array.from({ length: 16 }, () => null);
    put(mudang, 'mudang_elder', 2, 1, 3);
    put(mudang, 'mudang_taoist', 2, 2, 3);
    mudang.enemy[12] = { instanceId: 'm1', unitId: 'sorim_monk', star: 2, cell: { col: 0, row: 3 } };
    mudang.enemy[13] = { instanceId: 'm2', unitId: 'sorim_fist', star: 2, cell: { col: 1, row: 3 } };
    refresh(mudang, data);
    const res = simulateBattle(mudang, data, createRng(seed * 13));
    if (res.events.some((e) => e.kind === 'evade')) sawEvade = true;
    if (res.events.some((e) => e.kind === 'damage' && e.source === 'counter')) sawCounter = true;
  }
  check('무당 회피 발동', sawEvade);
  check('무당 반격 발동', sawCounter);

  // 보스전
  const bossState = createInitialState(data, createRng(8));
  bossState.round = 5;
  bossState.ally = Array.from({ length: 16 }, () => null);
  put(bossState, 'hwasan_swordlord', 2, 0, 3);
  put(bossState, 'sorim_monk', 2, 1, 3);
  put(bossState, 'mudang_elder', 1, 2, 3);
  put(bossState, 'dangmun_king', 1, 3, 3);
  bossState.enemy = Array.from({ length: 16 }, () => null);
  bossState.enemy[5] = { instanceId: 'boss', unitId: 'boss:blood_lord', star: 1, cell: { col: 1, row: 1 } };
  bossState.enemy[13] = { instanceId: 'e3', unitId: 'magyo_blood', star: 1, cell: { col: 1, row: 3 } };
  refresh(bossState, data);
  const bossResult = simulateBattle(bossState, data, createRng(123));
  check('보스전 시뮬레이션 완료', bossResult.seconds > 0);
  check('보스 유닛 정보 포함', Object.values(bossResult.units).some((u) => u.boss));
}

// ── 6. 비급서 ───────────────────────────────────────────
{
  console.log('\n[비급서] 3택1 · 효과 반영');
  const state = createInitialState(data, createRng(21));
  state.round = 3;
  refresh(state, data);
  const offer = offerScrolls(state, data, createRng(2));
  check('3장 제시', offer.length === 3, `${offer.length}`);
  check('중복 없음', new Set(offer.map((s) => s.id)).size === 3);

  const goldScroll = data.scrolls.scrolls.find((s) => s.id === 'mangeum_sanghoe');
  if (goldScroll) {
    const before = state.gold;
    const applied = applyScroll(state, data, goldScroll);
    check('골드 비급서 +8', applied.state.gold === before + 8, `${applied.state.gold}`);
    check('보유 비급서 기록', applied.state.scrolls.some((s) => s.id === 'mangeum_sanghoe'));
  }

  const benchScroll = data.scrolls.scrolls.find((s) => s.id === 'daegeeseok_dallyeon');
  if (benchScroll) {
    const s2 = cloneState(state);
    s2.bench = Array.from({ length: 4 }, () => null);
    s2.bench[0] = { instanceId: 'bb', unitId: 'sorim_monk', star: 1, cell: { col: 0, row: 0 } };
    const applied2 = applyScroll(s2, data, benchScroll);
    check('대기석 2성 승급', applied2.state.bench[0]?.star === 2, `${applied2.state.bench[0]?.star}`);
  }

  // 화경 무공 교체 확인
  const aw = data.unitById.get('hwasan_swordlord')?.skill.awakened;
  check('화경 무공 정의', aw?.name === '이십사수매화검법');
}

// ── 7. 라운드 진행 ──────────────────────────────────────
{
  console.log('\n[라운드] 보상 · 생명 · 비급서 분기');
  let state = createInitialState(data, createRng(31));
  state.round = 3;
  state.stageName = '폐광의 독사';
  state.enemy = [];
  state.ally = Array.from({ length: 16 }, () => null);
  put(state, 'hwasan_swordlord', 3, 1, 3);
  put(state, 'sorim_monk', 3, 0, 3);
  refresh(state, data);
  state = startBattle(state, data, createRng(77));
  check('전투 페이즈 진입', state.phase === 'combat' && state.battle != null);
  state.battle!.outcome = 'win';
  const gold = state.gold;
  state = resolveBattle(state, data);
  check('승리 결과 화면', state.phase === 'result' && state.lastResult?.outcome === 'win');
  check('보상 골드 지급', state.gold > gold, `${gold} → ${state.gold}`);
  state = continueAfterResult(state, data, createRng(4));
  check('3라운드 승리 후 비급서', state.phase === 'scroll' && (state.scrollOffer?.length ?? 0) === 3, state.phase);
  const pick = pickScroll(state, data, state.scrollOffer?.[0]?.id ?? '', createRng(5));
  check('비급서 선택 후 4라운드', pick.state.round === 4 && pick.state.phase === 'prep');
  check('선택한 비급서 유지', pick.state.scrolls.length === 1);

  // 10라운드 승리 → 엔딩
  let final = createInitialState(data, createRng(55));
  final.round = 10;
  final.stageName = '최종보스 · 천마';
  final.ally = Array.from({ length: 16 }, () => null);
  final.enemy = enemiesForRound(data, 10);
  put(final, 'hwasan_swordlord', 3, 1, 3);
  put(final, 'magyo_demon', 3, 2, 3);
  refresh(final, data);
  final = startBattle(final, data, createRng(3));
  check('10R 천마 보스 등장', Object.values(final.battle!.units).some((u) => u.name === '천마'));
  final.battle!.outcome = 'win';
  final = resolveBattle(final, data);
  check('10R 결과는 finalRound', final.lastResult?.finalRound === true);
  final = continueAfterResult(final, data, createRng(6));
  check('10R 승리 → 엔딩 화면', final.phase === 'victory', final.phase);

  // 패배 시 생명 차감
  let losing = createInitialState(data, createRng(12));
  losing.ally = Array.from({ length: 16 }, () => null);
  put(losing, 'mudang_taoist', 1, 0, 3);
  refresh(losing, data);
  losing = startBattle(losing, data, createRng(1));
  losing.battle!.outcome = 'lose';
  const lives = losing.lives;
  losing = resolveBattle(losing, data);
  check('패배 시 생명 -1', losing.lives === lives - 1 && losing.lastResult?.livesLost === 1);
  losing = continueAfterResult(losing, data, createRng(2));
  check('패배 후 다음 라운드', losing.phase === 'prep' && losing.round === 2);
}


// ── 8. 화면 렌더 (문자열) ────────────────────────────────
{
  console.log('\n[화면] 단계별 렌더 문자열');
  const root = { innerHTML: '' } as unknown as HTMLElement;
  const ui = { selected: null, speed: 1, codexOpen: false };
  const best = { version: 1, bestRound: 4, bestRoundName: '무명 검객단', victories: 2, runs: 3, updatedAt: '' };

  const prep = createInitialState(data, createRng(1));
  renderScreen(root, prep, data, ui, best);
  check('정비 화면에 상점·비무 시작', root.innerHTML.includes('상점') && root.innerHTML.includes('비무 시작'));
  check('정비 화면에 진형 보드', (root.innerHTML.match(/data-cell=/g) ?? []).length === 32);

  const combat = cloneState(prep);
  combat.phase = 'combat';
  combat.battle = simulateBattle(combat, data, createRng(1));
  renderScreen(root, combat, data, ui, best);
  check('전투 화면에 배속 버튼', root.innerHTML.includes('data-act="speed"'));
  check('전투 화면에 전투 레이어', root.innerHTML.includes('battle-layer'));

  const victory = cloneState(prep);
  victory.phase = 'victory';
  renderScreen(root, victory, data, ui, best);
  check('승리 화면', root.innerHTML.includes('무림의 정점') && root.innerHTML.includes('data-act="restart"'));
  check('승리 화면에 최고 기록', root.innerHTML.includes('무명 검객단'));

  const defeat = cloneState(prep);
  defeat.phase = 'defeat';
  renderScreen(root, defeat, data, ui, best);
  check('패배 화면', root.innerHTML.includes('무림에 지다') && root.innerHTML.includes('다시 시작'));

  const scrollState = cloneState(prep);
  scrollState.phase = 'scroll';
  scrollState.scrollOffer = offerScrolls(scrollState, data, createRng(9));
  renderScreen(root, scrollState, data, ui, best);
  check('비급서 화면 3장', (root.innerHTML.match(/data-scroll=/g) ?? []).length === 3);
}

// ── 9. 최고 기록 저장 ───────────────────────────────────
{
  console.log('\n[저장] localStorage 최고 기록');
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
  };
  const fresh = loadSave(data.balance);
  check('빈 저장소 기본값', fresh.bestRound === 0 && fresh.victories === 0);
  const saved = recordProgress(data.balance, fresh, { clearedRound: 5, roundName: '중보스 · 혈마대주', victory: false });
  check('최고 라운드 기록', saved.bestRound === 5 && saved.bestRoundName.includes('혈마대주'));
  const reloaded = loadSave(data.balance);
  check('다시 읽으면 유지', reloaded.bestRound === 5);
  const won = recordProgress(data.balance, reloaded, { clearedRound: 10, roundName: '최종보스 · 천마', victory: true });
  check('승리 횟수 +1', won.victories === 1 && won.bestRound === 10);
  const lower = recordProgress(data.balance, won, { clearedRound: 2, roundName: '흑풍채 습격', victory: false });
  check('낮은 기록은 덮어쓰지 않음', lower.bestRound === 10 && lower.bestRoundName.includes('천마'));
}

// ── 10. 상점 합체 표시 · 협객 등급표 ────────────────────
{
  console.log('\n[합체 표시] 상점 카드 빨간 테두리 · 보유 수');
  const state = createInitialState(data, createRng(13));
  state.ally = Array.from({ length: 16 }, () => null);
  state.bench = Array.from({ length: 4 }, () => null);
  state.bench[0] = { instanceId: 'h1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  state.shop = [
    { unitId: 'hwasan_swordsman', sold: false },
    { unitId: 'sorim_monk', sold: false },
    { unitId: 'dangmun_thrower', sold: false },
    { unitId: 'hwasan_swordsman', sold: true },
  ];

  check('보유 1명은 합체 아님', !mergeReadyOnBuy(state, 'hwasan_swordsman'));
  check('보유 수 1', countOwned(state, 'hwasan_swordsman').total === 1);
  let hints = shopHints(state);
  check('보유 1 카드 표시', hints[0]?.owned === 1 && hints[0]?.mergeReady === false);
  check('미보유 카드 표시 없음', hints[1]?.owned === 0 && hints[1]?.mergeReady === false);

  state.bench[1] = { instanceId: 'h2', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  state.bench[2] = { instanceId: 'h3', unitId: 'dangmun_thrower', star: 1, cell: { col: 0, row: 0 } };
  hints = shopHints(state);
  check('1성 2명 → 합체 가능', hints[0]?.mergeReady === true);
  check('합체 가능 카드도 보유 2', hints[0]?.owned === 2);
  check('영입된 칸은 표시 없음', hints[3]?.owned === 0 && hints[3]?.mergeReady === false);

  // 사면 즉시 화경까지 연쇄 승급하는 경우 (1성 2 + 2성 2)
  const cascade = cloneState(state);
  put(cascade, 'hwasan_swordsman', 2, 0, 3);
  put(cascade, 'hwasan_swordsman', 2, 1, 3);
  cascade.gold = 10;
  check('1성 2 + 2성 2도 합체 가능', mergeReadyOnBuy(cascade, 'hwasan_swordsman'));
  const bought = buyUnit(cascade, data, 0, createRng(1));
  check('구매 즉시 3성 화경', bought.merges.some((m) => m.star === 3 && m.awaken),
    bought.merges.map((m) => `${m.star}성`).join(','));
  check('구매 후 1성 사라짐', countOwned(bought.state, 'hwasan_swordsman').byStar[0] === 0);

  console.log('\n[등급표] 12종 · 코스트별 정리');
  const codex = buildCodex(data);
  check('3개 코스트 구역', codex.length === 3, `${codex.length}`);
  check('코스트별 4종', codex.every((section) => section.entries.length === 4));
  check('전체 12종', codex.reduce((sum, section) => sum + section.entries.length, 0) === 12);
  const sword = codex[0]?.entries.find((entry) => entry.id === 'hwasan_swordsman');
  check('1·2·3성 HP 배율 반영',
    sword?.stats.map((stat) => stat.hp).join(',') === '560,1008,1792',
    sword?.stats.map((stat) => stat.hp).join(','));
  check('1·2·3성 공격 배율 반영',
    sword?.stats.map((stat) => stat.atk).join(',') === '58,104,186',
    sword?.stats.map((stat) => stat.atk).join(','));
  check('문파·병종 이름 포함', sword?.sectName === '화산' && sword?.className === '검객');
  check('모든 유닛에 대표 무공·화경 무공',
    codex.every((section) => section.entries.every((entry) => entry.skillName && entry.awakenName && entry.skillDesc)));

  const root2 = { innerHTML: '' } as unknown as HTMLElement;
  const best2 = { version: 1, bestRound: 0, bestRoundName: '', victories: 0, runs: 0, updatedAt: '' };
  renderScreen(root2, state, data, { selected: null, speed: 1, codexOpen: false }, best2);
  check('상점 카드에 합체 가능 배지', root2.innerHTML.includes('합체 가능!') && root2.innerHTML.includes('is-merge'));
  check('상점 카드에 보유 표시', root2.innerHTML.includes('보유 1'));
  check('상점 헤더에 등급표 버튼', root2.innerHTML.includes('data-act="codex"'));
  check('등급표 닫힌 상태', !root2.innerHTML.includes('codex-panel'));

  renderScreen(root2, state, data, { selected: null, speed: 1, codexOpen: true }, best2);
  check('등급표 모달 열림', root2.innerHTML.includes('codex-panel') && root2.innerHTML.includes('협객 등급표'));
  check('등급표에 승급 규칙', root2.innerHTML.includes(CODEX_MERGE_RULE));
  check('등급표에 코스트 구역', root2.innerHTML.includes('1코스트') && root2.innerHTML.includes('3코스트'));
  check('등급표에 12행', (root2.innerHTML.match(/class="codex-row"/g) ?? []).length === 12,
    `${(root2.innerHTML.match(/class="codex-row"/g) ?? []).length}`);
  check('등급표에 화경 표시', root2.innerHTML.includes('화경') && root2.innerHTML.includes('이십사수매화검법'));
  check('등급표 닫기 버튼', root2.innerHTML.includes('data-act="codex-close"'));
  check('예시 상태: 1성 2명 + 2성 2명', shopHints(createHintDebugState(data))[0]?.mergeReady === true);
}

console.log('');
if (failures > 0) {
  console.log(`✗ 실패 ${failures}건`);
  process.exit(1);
}
console.log('✓ 엔진 테스트 전부 통과');
