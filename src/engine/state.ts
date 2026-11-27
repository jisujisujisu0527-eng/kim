import type { GameData } from '../data';
import { getRound } from '../data';
import { cellIndex, createEmptyBoard } from './board';
import { computeSynergies } from './synergy';
import { rollShop, type Rng } from './shop';
import type { GameState, PlacedUnit, UnitStar } from '../types/game';

const START_LEVEL = 3;

/** 1라운드 정비 화면의 초기 상태. (2단계: 화면 뼈대) */
export function createInitialState(data: GameData, rng: Rng = Math.random): GameState {
  const economy = data.balance.economy;
  const stage = getRound(data, 1);
  const ally = createEmptyBoard(economy.boardColumns * economy.boardRows);

  return {
    phase: 'prep',
    round: 1,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    gold: economy.startingGold,
    lives: economy.startingLives,
    level: START_LEVEL,
    exp: 0,
    ally,
    enemy: enemiesForRound(data, 1),
    bench: createEmptyBoard(economy.benchSlots),
    shop: rollShop(data, 1, economy.shopSlots, rng),
    synergies: computeSynergies(ally, data),
  };
}

/**
 * 레이아웃 확인용 예시 상태. (`?demo=1`)
 * 5라운드 중보스전을 이미 짜 둔 진형으로 보여 준다.
 */
export function createDemoState(data: GameData): GameState {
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
  place('mudang_elder', 1, 1, 3);
  place('magyo_blood', 2, 2, 3);
  place('hwasan_blade', 2, 1, 2);
  place('hwasan_swordlord', 1, 2, 2);
  place('mudang_taoist', 1, 0, 1);
  place('dangmun_poisoner', 2, 3, 1);

  const bench = createEmptyBoard(economy.benchSlots);
  bench[0] = { instanceId: 'b-hwasan_swordsman', unitId: 'hwasan_swordsman', star: 1, cell: { col: 0, row: 0 } };
  bench[1] = { instanceId: 'b-dangmun_thrower', unitId: 'dangmun_thrower', star: 1, cell: { col: 0, row: 0 } };

  return {
    phase: 'prep',
    round,
    totalRounds: data.stages.totalRounds,
    stageName: stage.name,
    gold: 18,
    lives: 3,
    level: 6,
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
    synergies: computeSynergies(ally, data),
  };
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
