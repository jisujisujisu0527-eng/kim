import type { GameData } from '../data';
import type { ShopSlot, UnitCost } from '../types/game';

export type Rng = () => number;

/** round에 해당하는 코스트 확률표를 고른다. */
export function oddsForRound(data: GameData, round: number): [number, number, number] {
  const table = data.balance.economy.shopOddsByRound;
  let current: [number, number, number] = [100, 0, 0];
  for (const entry of table) {
    if (entry.fromRound <= round) current = entry.odds;
  }
  return current;
}

/** 확률표를 굴려 코스트를 하나 고른다. */
export function rollCost(odds: readonly [number, number, number], rng: Rng): UnitCost {
  const total = odds[0] + odds[1] + odds[2];
  let roll = rng() * total;
  if (roll < odds[0]) return 1;
  roll -= odds[0];
  if (roll < odds[1]) return 2;
  return 3;
}

/** 상점 4칸을 새로 굴린다. (구매/리롤 로직은 3단계에서 연결) */
export function rollShop(data: GameData, round: number, slotCount: number, rng: Rng): ShopSlot[] {
  const odds = oddsForRound(data, round);
  const pool = new Map<UnitCost, string[]>();
  for (const unit of data.units) {
    const list = pool.get(unit.cost) ?? [];
    list.push(unit.id);
    pool.set(unit.cost, list);
  }

  return Array.from({ length: slotCount }, () => {
    const cost = rollCost(odds, rng);
    const candidates = pool.get(cost) ?? [];
    if (candidates.length === 0) return { unitId: null, sold: true };
    const picked = candidates[Math.floor(rng() * candidates.length)];
    return { unitId: picked ?? null, sold: false };
  });
}
