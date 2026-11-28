import type { GameData } from '../data';
import type { GameState, ShopSlot, UnitCost } from '../types/game';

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

  const picked: string[] = [];

  return Array.from({ length: slotCount }, () => {
    const cost = rollCost(odds, rng);
    const candidates = pool.get(cost) ?? [];
    if (candidates.length === 0) return { unitId: null, sold: true };
    // 같은 상점 안에서는 가능하면 다른 유닛이 나오게 한다(중복은 풀이 좁을 때만).
    const fresh = candidates.filter((id) => !picked.includes(id));
    const list = fresh.length > 0 ? fresh : candidates;
    const chosen = list[Math.floor(rng() * list.length)] ?? null;
    if (chosen) picked.push(chosen);
    return { unitId: chosen, sold: false };
  });
}

/**
 * 상점 잠금 토글. 잠그면 다음 라운드로 넘어갈 때 상점을 새로 굴리지 않는다.
 * 잠금은 한 라운드만 유지되고, 넘어가면 자동으로 풀린다.
 */
export function toggleShopLock(state: GameState): GameState {
  if (state.phase !== 'prep') return state;
  return { ...state, shopLocked: !state.shopLocked };
}
