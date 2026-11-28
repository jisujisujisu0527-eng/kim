import type { GameState } from '../types/game';

/**
 * 정비 화면의 표시용 계산. 게임 규칙(합성)과 같은 기준을 쓴다.
 * - 진형 + 대기석을 모두 센다.
 * - 구매는 항상 1성으로 들어오므로, 1성이 2명 있으면 한 명 더 살 때 바로 3명이 되어 승급한다.
 *   (1성 3명 → 2성, 그 2성이 3번째가 되면 연쇄로 화경까지 올라간다.)
 */
export const MERGE_COPIES = 3;

export interface ShopCardHint {
  /** 진형+대기석에 모아 둔 같은 협객 수(성급 무관) */
  owned: number;
  /** 한 명 더 사면 즉시 승급이 발동하는가 */
  mergeReady: boolean;
}

const EMPTY_HINT: ShopCardHint = { owned: 0, mergeReady: false };

/** 같은 유닛을 성급별로 몇 명 보유했는지 센다. */
export function countOwned(state: GameState, unitId: string): { total: number; byStar: [number, number, number] } {
  const byStar: [number, number, number] = [0, 0, 0];
  let total = 0;
  const tally = (placed: GameState['ally'][number]) => {
    if (!placed || placed.unitId !== unitId) return;
    const slot = placed.star - 1;
    byStar[slot] = (byStar[slot] ?? 0) + 1;
    total += 1;
  };
  state.ally.forEach(tally);
  state.bench.forEach(tally);
  return { total, byStar };
}

/** 지금 이 유닛을 한 명 더 사면 승급이 발동하는가. */
export function mergeReadyOnBuy(state: GameState, unitId: string): boolean {
  const { byStar } = countOwned(state, unitId);
  return (byStar[0] ?? 0) + 1 >= MERGE_COPIES;
}

/** 상점 4칸 각각의 보유 수·합체 가능 여부. */
export function shopHints(state: GameState): ShopCardHint[] {
  return state.shop.map((slot) => {
    if (!slot.unitId || slot.sold) return EMPTY_HINT;
    const { total, byStar } = countOwned(state, slot.unitId);
    return {
      owned: total,
      mergeReady: (byStar[0] ?? 0) + 1 >= MERGE_COPIES,
    };
  });
}
