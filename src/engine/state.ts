import type { GameData } from '../data';
import { getRound } from '../data';
import { cellIndex, createEmptyBoard } from './board';
import { computeSynergies } from './synergy';
import { detectFormations } from './formation';
import { boardCapForRound } from './rules';
import { rollShop, type Rng } from './shop';
import { emptyBoons } from './event';
import type { GameState, PlacedUnit, UnitStar } from '../types/game';

/**
 * 상태 조립. 모든 파생 정보(시너지·진법·출전 상한)는 여기서 한 번에 갱신한다.
 */

export function refresh(state: GameState, data: GameData): GameState {
  state.synergies = computeSynergies(state.ally, data);
  state.formations = detectFormations(state.ally, data);
  state.level = boardCapForRound(data.balance.economy.boardCapByRound, state.round);
  return state;
}

/** 1라운드 정비 화면의 초기 상태. */
export function createInitialState(data: GameData, rng: Rng = Math.random): GameState {
  const economy = data.balance.economy;
  const stage = getRound(data, 1);
  const ally = createEmptyBoard(economy.boardColumns * economy.boardRows);

  const state: GameState = {
    phase: 'prep',
    round: 1,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    stageDescription: stage.description,
    gold: economy.startingGold,
    lives: economy.startingLives,
    level: boardCapForRound(economy.boardCapByRound, 1),
    exp: 0,
    ally,
    enemy: enemiesForRound(data, 1),
    bench: createEmptyBoard(economy.benchSlots),
    shop: rollShop(data, 1, economy.shopSlots, rng),
    shopLocked: false,
    synergies: computeSynergies(ally, data),
    formations: detectFormations(ally, data),
    scrolls: [],
    scrollOffer: null,
    eventOffer: null,
    boons: emptyBoons(),
    battle: null,
    lastResult: null,
    serial: 0,
  };
  return state;
}

/**
 * 레이아웃·연출 확인용 예시 상태. (`?demo=1`)
 * 5라운드 중보스전 진형과 비급서 1장을 미리 넣어 둔다.
 */
export function createDemoState(data: GameData, rng: Rng = Math.random): GameState {
  const economy = data.balance.economy;
  const round = 5;
  const stage = getRound(data, round);
  const cols = economy.boardColumns;

  const ally = createEmptyBoard(cols * economy.boardRows);
  const place = (unitId: string, star: UnitStar, col: number, row: number) => {
    const placed: PlacedUnit = { instanceId: `a-${unitId}-${row}${col}`, unitId, star, cell: { col, row } };
    ally[cellIndex({ col, row }, cols)] = placed;
  };

  place('sorim_monk', 2, 0, 3);
  place('magyo_blood', 2, 1, 3);
  place('hwasan_blade', 2, 2, 3);
  place('hwasan_swordlord', 3, 2, 2);
  place('mudang_elder', 1, 3, 2);

  const bench = createEmptyBoard(economy.benchSlots);
  bench[0] = { instanceId: 'b-hwasan_swordsman', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[1] = { instanceId: 'b-dangmun_thrower', unitId: 'dangmun_thrower', star: 1, cell: { col: 0, row: 0 } };

  const state: GameState = {
    phase: 'prep',
    round,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    stageDescription: stage.description,
    gold: 18,
    lives: 3,
    level: boardCapForRound(economy.boardCapByRound, round),
    exp: 2,
    ally,
    enemy: enemiesForRound(data, round),
    bench,
    shop: [
      { unitId: 'hwasan_swordlord', sold: false },
      { unitId: 'sorim_fist', sold: false },
      { unitId: 'dangmun_king', sold: false },
      { unitId: 'mudang_taoist', sold: false },
    ],
    shopLocked: false,
    synergies: computeSynergies(ally, data),
    formations: detectFormations(ally, data),
    scrolls: [
      {
        id: 'jaha_simbeop',
        name: '자하심법',
        hanja: '紫霞心法',
        color: '#E0593F',
        tag: '전투',
        description: '아군 무공 피해 +15%',
      },
    ],
    scrollOffer: null,
    eventOffer: null,
    boons: emptyBoons(),
    battle: null,
    lastResult: null,
    serial: 20,
  };
  void rng;
  return state;
}

/**
 * 상점 '합체 가능' 표시·등급표 확인용 예시 상태. (`?merge=1`)
 * 1성 2명 + 2성 2명을 미리 두어, 상점에서 한 명만 사면 화경까지 연쇄 승급한다.
 */
export function createHintDebugState(data: GameData): GameState {
  const economy = data.balance.economy;
  const round = 1;
  const stage = getRound(data, round);
  const cols = economy.boardColumns;
  const ally = createEmptyBoard(cols * economy.boardRows);
  const place = (unitId: string, star: UnitStar, col: number, row: number) => {
    ally[cellIndex({ col, row }, cols)] = {
      instanceId: `h-${unitId}-${row}${col}`,
      unitId,
      star,
      cell: { col, row },
    };
  };

  place('hwasan_swordsman', 2, 0, 3);
  place('hwasan_swordsman', 2, 1, 3);

  const bench = createEmptyBoard(economy.benchSlots);
  bench[0] = { instanceId: 'h-b1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[1] = { instanceId: 'h-b2', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[2] = { instanceId: 'h-b3', unitId: 'dangmun_thrower', star: 1, cell: { col: 0, row: 0 } };

  const state: GameState = {
    phase: 'prep',
    round,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    stageDescription: stage.description,
    gold: economy.startingGold,
    lives: economy.startingLives,
    level: boardCapForRound(economy.boardCapByRound, round),
    exp: 0,
    ally,
    enemy: enemiesForRound(data, round),
    bench,
    shop: [
      { unitId: 'hwasan_swordsman', sold: false },
      { unitId: 'hwasan_swordsman', sold: false },
      { unitId: 'sorim_monk', sold: false },
      { unitId: 'dangmun_thrower', sold: false },
    ],
    shopLocked: false,
    synergies: [],
    formations: [],
    scrolls: [],
    scrollOffer: null,
    eventOffer: null,
    boons: emptyBoons(),
    battle: null,
    lastResult: null,
    serial: 200,
  };
  return refresh(state, data);
}

/**
 * 개발용 라운드 점프. (`?round=6`)
 * 그레이박스에서 후반 라운드·비급서·보스전을 바로 확인할 때만 쓴다.
 */
export function createDebugState(data: GameData, round: number, rng: Rng = Math.random): GameState {
  const economy = data.balance.economy;
  const safeRound = Math.min(data.stages.totalRounds, Math.max(1, Math.round(round)));
  const stage = getRound(data, safeRound);
  const cols = economy.boardColumns;
  const ally = createEmptyBoard(cols * economy.boardRows);
  const place = (unitId: string, star: UnitStar, col: number, row: number) => {
    ally[cellIndex({ col, row }, cols)] = {
      instanceId: `d-${unitId}-${row}${col}`,
      unitId,
      star,
      cell: { col, row },
    };
  };

  place('sorim_monk', 2, 0, 3);
  place('magyo_blood', 2, 1, 3);
  place('hwasan_blade', 2, 2, 3);
  place('hwasan_swordlord', 3, 2, 2);
  place('mudang_elder', 1, 3, 2);

  const bench = createEmptyBoard(economy.benchSlots);
  bench[0] = { instanceId: 'd-b1', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[1] = { instanceId: 'd-b2', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[2] = { instanceId: 'd-b3', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };

  const state: GameState = {
    phase: 'prep',
    round: safeRound,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    stageDescription: stage.description,
    gold: 24,
    lives: 3,
    level: boardCapForRound(economy.boardCapByRound, safeRound),
    exp: 0,
    ally,
    enemy: enemiesForRound(data, safeRound),
    bench,
    shop: rollShop(data, safeRound, economy.shopSlots, rng),
    shopLocked: false,
    synergies: [],
    formations: [],
    scrolls: [],
    scrollOffer: null,
    eventOffer: null,
    boons: emptyBoons(),
    battle: null,
    lastResult: null,
    serial: 100,
  };
  return refresh(state, data);
}

/**
 * 무림 기연 미리보기. (`?event=1`)
 * 4라운드를 막 클리어한 상태로 두고 기연 선택창을 띄운다.
 */
export function createEventDebugState(data: GameData, rng: Rng = Math.random): GameState {
  const state = createDebugState(data, 4, rng);
  const pool = data.events.events;
  const picked = pool[Math.floor(rng() * Math.max(1, pool.length))] ?? null;
  state.phase = 'event';
  state.eventOffer = picked;
  state.lastResult = {
    outcome: 'win',
    round: 4,
    roundName: state.stageName,
    goldGained: 12,
    interest: 2,
    livesLost: 0,
    finalRound: false,
  };
  return state;
}

/** 스테이지 JSON의 적 배치를 보드 상태로 바꾼다. */
export function enemiesForRound(data: GameData, round: number): (PlacedUnit | null)[] {
  const economy = data.balance.economy;
  const cols = economy.boardColumns;
  const board = createEmptyBoard(cols * economy.boardRows);
  const stage = getRound(data, round);

  stage.enemies.forEach((enemy, index) => {
    board[cellIndex(enemy.cell, cols)] = {
      instanceId: `e${round}-${index}`,
      unitId: enemy.unitId,
      star: enemy.star,
      cell: enemy.cell,
    };
  });

  return board;
}
