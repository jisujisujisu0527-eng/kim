import type { GameData } from '../data';
import type { GameState, PlacedUnit, UnitStar } from '../types/game';
import { getUnit } from '../data';
import { boardCapForRound } from './rules';
import { rollShop, type Rng } from './shop';

/**
 * 정비 조작(구매·리롤·판매·이동·합성)은 모두 새 상태를 반환한다.
 * 입력 상태는 변형하지 않는다.
 */
export type UnitRef = { zone: 'bench'; index: number } | { zone: 'board'; index: number };

export interface ActionResult {
  state: GameState;
  ok: boolean;
  message: string;
  merges: MergeNotice[];
}

export interface MergeNotice {
  unitId: string;
  name: string;
  star: UnitStar;
  awaken: boolean;
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    ally: [...state.ally],
    enemy: [...state.enemy],
    bench: [...state.bench],
    shop: state.shop.map((slot) => ({ ...slot })),
    synergies: [...state.synergies],
    formations: [...state.formations],
    scrolls: [...state.scrolls],
    scrollOffer: state.scrollOffer ? [...state.scrollOffer] : null,
  };
}

export function boardCount(board: readonly (PlacedUnit | null)[]): number {
  return board.filter(Boolean).length;
}

export function boardCap(state: GameState, data: GameData): number {
  return boardCapForRound(data.balance.economy.boardCapByRound, state.round);
}

export function unitAt(state: GameState, ref: UnitRef): PlacedUnit | null {
  if (ref.zone === 'bench') return state.bench[ref.index] ?? null;
  return state.ally[ref.index] ?? null;
}

function clearRef(state: GameState, ref: UnitRef): void {
  if (ref.zone === 'bench') state.bench[ref.index] = null;
  else state.ally[ref.index] = null;
}

function setRef(state: GameState, ref: UnitRef, unit: PlacedUnit | null): void {
  if (ref.zone === 'bench') state.bench[ref.index] = unit;
  else state.ally[ref.index] = unit;
}

function nextId(state: GameState): string {
  state.serial += 1;
  return `u${state.serial}`;
}

function emptyBenchSlot(state: GameState): number {
  return state.bench.findIndex((slot) => slot == null);
}

/** 상점 카드 구매 → 대기석. 골드가 모자라거나 대기석이 꽉 차면 실패. */
export function buyUnit(
  state: GameState,
  data: GameData,
  shopIndex: number,
  _rng: Rng = Math.random,
): ActionResult {
  const next = cloneState(state);
  const slot = next.shop[shopIndex];
  if (!slot || !slot.unitId || slot.sold) {
    return { state: next, ok: false, message: '이미 영입한 자리예요', merges: [] };
  }

  const unit = getUnit(data, slot.unitId);
  if (next.gold < unit.cost) {
    return { state: next, ok: false, message: `골드가 ${unit.cost - next.gold} 부족해요`, merges: [] };
  }

  const benchIndex = emptyBenchSlot(next);
  if (benchIndex < 0) {
    return { state: next, ok: false, message: '대기석이 가득 찼어요 · 하나 팔거나 배치하세요', merges: [] };
  }

  next.gold -= unit.cost;
  next.shop[shopIndex] = { unitId: slot.unitId, sold: true };
  next.bench[benchIndex] = {
    instanceId: nextId(next),
    unitId: unit.id,
    star: 1,
    cell: { col: 0, row: 0 },
  };

  const merges = resolveMerges(next, data);
  return { state: next, ok: true, message: `${unit.name} 영입`, merges };
}

export function reroll(state: GameState, data: GameData, rng: Rng = Math.random): ActionResult {
  const next = cloneState(state);
  const cost = data.balance.economy.rerollCost;
  if (next.gold < cost) {
    return { state: next, ok: false, message: '리롤 골드가 부족해요', merges: [] };
  }
  next.gold -= cost;
  next.shop = rollShop(data, next.round, data.balance.economy.shopSlots, rng);
  return { state: next, ok: true, message: '', merges: [] };
}

/** 판매. 코스트 × 성급 배율(1성 ×1, 2성 ×3, 3성 ×9)만큼 골드를 돌려받는다. */
export function sellUnit(state: GameState, data: GameData, ref: UnitRef): ActionResult {
  const next = cloneState(state);
  const placed = unitAt(next, ref);
  if (!placed) return { state: next, ok: false, message: '유닛이 없어요', merges: [] };

  const unit = data.unitById.get(placed.unitId);
  if (!unit) return { state: next, ok: false, message: '팔 수 없는 유닛이에요', merges: [] };

  const multiplier = data.balance.economy.sellMultipliers[placed.star - 1] ?? 1;
  const price = unit.cost * multiplier;
  next.gold += price;
  clearRef(next, ref);
  return { state: next, ok: true, message: `${unit.name} 판매 +${price}골드`, merges: [] };
}

function cellOf(index: number, cols: number): { col: number; row: number } {
  return { col: index % cols, row: Math.floor(index / cols) };
}

/** 대기석 ↔ 진형 이동. 빈 칸이면 이동, 유닛이 있으면 자리 교환. */
export function moveUnit(
  state: GameState,
  data: GameData,
  from: UnitRef,
  to: UnitRef,
): ActionResult {
  const next = cloneState(state);
  const placed = unitAt(next, from);
  if (!placed) return { state: next, ok: false, message: '유닛이 없어요', merges: [] };
  if (from.zone === to.zone && from.index === to.index) {
    return { state: next, ok: true, message: '', merges: [] };
  }

  const cols = data.balance.economy.boardColumns;
  const target = unitAt(next, to);

  if (to.zone === 'board' && !target && from.zone === 'bench') {
    const cap = boardCap(next, data);
    if (boardCount(next.ally) >= cap) {
      return {
        state: next,
        ok: false,
        message: `출전 인원이 가득 찼어요 (${boardCount(next.ally)}/${cap})`,
        merges: [],
      };
    }
  }

  clearRef(next, from);
  if (target) {
    // 자리 교환: 상대 유닛은 원래 자리로.
    const relocated: PlacedUnit =
      from.zone === 'board' ? { ...target, cell: cellOf(from.index, cols) } : { ...target };
    setRef(next, from, relocated);
  }

  const moved: PlacedUnit =
    to.zone === 'board' ? { ...placed, cell: cellOf(to.index, cols) } : { ...placed };
  setRef(next, to, moved);

  return { state: next, ok: true, message: '', merges: [] };
}

/**
 * 같은 유닛·같은 성급 3명을 1명으로 합친다. (진형 우선, 없으면 대기석)
 * 1성 3명 → 2성, 2성 3명 → 3성(화경). 연쇄 합성도 한 번에 처리한다.
 */
export function resolveMerges(state: GameState, data: GameData): MergeNotice[] {
  const notices: MergeNotice[] = [];
  const cols = data.balance.economy.boardColumns;

  for (let guard = 0; guard < 20; guard += 1) {
    const groups = new Map<string, UnitRef[]>();
    const collect = (ref: UnitRef, placed: PlacedUnit | null) => {
      if (!placed || placed.star >= 3) return;
      const key = `${placed.unitId}:${placed.star}`;
      const list = groups.get(key) ?? [];
      list.push(ref);
      groups.set(key, list);
    };

    state.ally.forEach((placed, index) => collect({ zone: 'board', index }, placed));
    state.bench.forEach((placed, index) => collect({ zone: 'bench', index }, placed));

    let merged = false;
    for (const refs of groups.values()) {
      if (refs.length < 3) continue;
      const keep = refs[0];
      if (!keep) continue;
      const kept = unitAt(state, keep);
      if (!kept) continue;

      const consumed = refs.slice(1, 3);
      for (const ref of consumed) clearRef(state, ref);

      const nextStar = Math.min(3, kept.star + 1) as UnitStar;
      const upgraded: PlacedUnit =
        keep.zone === 'board'
          ? { ...kept, star: nextStar, cell: cellOf(keep.index, cols) }
          : { ...kept, star: nextStar };
      setRef(state, keep, upgraded);

      const unit = data.unitById.get(kept.unitId);
      notices.push({
        unitId: kept.unitId,
        name: unit?.name ?? kept.unitId,
        star: nextStar,
        awaken: nextStar === 3,
      });
      merged = true;
      break;
    }

    if (!merged) break;
  }

  return notices;
}
