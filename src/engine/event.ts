import type { GameData } from '../data';
import type { EventData, EventEffect, GameState, UnitCost } from '../types/game';
import { cloneState, resolveMerges } from './placement';
import type { Rng } from './shop';

/**
 * 무림 기연(奇緣): 4·8라운드 클리어 직후 한 번, 2~3개 선택지 중 하나를 고른다.
 * 결과는 모두 실제 게임 상태(골드·생명·대기석·다음 라운드 버프)에 바로 반영된다.
 */

export function emptyBoons(): GameState['boons'] {
  return { attackPercent: 0, hpPercent: 0, roundsLeft: 0 };
}

/** 이번 라운드에 띄울 기연을 하나 고른다. */
export function offerEvent(data: GameData, rng: Rng = Math.random): EventData | null {
  const pool = data.events.events;
  if (pool.length === 0) return null;
  const index = Math.floor(rng() * pool.length);
  return pool[Math.min(pool.length - 1, Math.max(0, index))] ?? null;
}

export interface EventResult {
  state: GameState;
  message: string;
  notes: string[];
}

/** 선택지 효과를 상태에 적용한다. 부족한 골드는 0에서 멈춘다. */
export function applyEventChoice(
  state: GameState,
  data: GameData,
  eventId: string,
  choiceId: string,
  rng: Rng = Math.random,
): EventResult {
  const event = data.events.events.find((item) => item.id === eventId) ?? state.eventOffer;
  const choice = event?.choices.find((item) => item.id === choiceId);
  if (!event || !choice) return { state, message: '', notes: [] };

  const next = cloneState(state);
  const notes: string[] = [];
  let goldDelta = 0;

  const gainGold = (amount: number) => {
    if (amount === 0) return;
    goldDelta += amount;
    notes.push(amount > 0 ? `골드 +${amount}` : `골드 ${amount}`);
  };
  const gainLife = (amount: number) => {
    if (amount === 0) return;
    const before = next.lives;
    next.lives = Math.max(0, Math.min(next.lives + amount, next.lives + amount));
    const applied = next.lives - before;
    if (applied > 0) notes.push(`생명 +${applied}`);
  };

  for (const effect of choice.effects) {
    switch (effect.kind) {
      case 'gold':
        gainGold(effect.amount);
        break;
      case 'goldGamble': {
        const success = rng() < effect.chance;
        gainGold(success ? effect.win : effect.lose);
        notes.push(success ? '행운이 따랐다' : '뜻밖의 손실');
        break;
      }
      case 'life':
        gainLife(effect.amount);
        break;
      case 'lifeGamble': {
        const success = rng() < effect.chance;
        gainLife(success ? effect.win : effect.lose);
        notes.push(success ? '위기를 넘겼다' : '되레 다쳤다');
        break;
      }
      case 'recruit':
        notes.push(recruit(next, data, effect.costMin, effect.costMax, rng));
        break;
      case 'buff': {
        next.boons = {
          attackPercent: next.boons.attackPercent + (effect.attackPercent ?? 0),
          hpPercent: next.boons.hpPercent + (effect.hpPercent ?? 0),
          roundsLeft: Math.max(next.boons.roundsLeft, effect.rounds),
        };
        if (effect.attackPercent) notes.push(`다음 라운드 아군 공격력 +${Math.round(effect.attackPercent * 100)}%`);
        if (effect.hpPercent) notes.push(`다음 라운드 아군 체력 +${Math.round(effect.hpPercent * 100)}%`);
        break;
      }
      default:
        break;
    }
  }

  next.gold = Math.max(0, next.gold + goldDelta);
  next.eventOffer = null;
  next.phase = 'prep';

  // 영입으로 3명이 모이면 바로 승급한다.
  for (const merge of resolveMerges(next, data)) {
    notes.push(`${merge.name} ★${merge.star}${merge.awaken ? ' 화경' : ''}`);
  }

  return { state: next, message: notes.filter(Boolean).join(' · '), notes };
}

/** 대기석에 협객 한 명을 영입한다. 자리가 없으면 골드로 바꾼다. */
function recruit(state: GameState, data: GameData, min: UnitCost, max: UnitCost, rng: Rng): string {
  const pool = data.units.filter((unit) => unit.cost >= min && unit.cost <= max);
  if (pool.length === 0) return '영입할 협객이 없다';
  const unit = pool[Math.floor(rng() * pool.length)] ?? pool[0];
  if (!unit) return '영입할 협객이 없다';

  const slot = state.bench.findIndex((item) => item == null);
  if (slot < 0) {
    const refund = unit.cost * (data.balance.economy.sellMultipliers[0] ?? 1);
    state.gold += refund;
    return `대기석이 가득 차 ${unit.name} 대신 골드 +${refund}`;
  }

  state.serial += 1;
  state.bench[slot] = {
    instanceId: `ev-${state.serial}`,
    unitId: unit.id,
    star: 1,
    cell: { col: 0, row: 0 },
  };
  return `${unit.name} 영입`;
}

/** 화면 표시용: 이 선택지가 지금 골드로 가능한지. */
export function choiceCost(effects: readonly EventEffect[]): number {
  return effects.reduce((sum, effect) => {
    if (effect.kind === 'gold') return sum + Math.min(0, effect.amount);
    if (effect.kind === 'goldGamble') return sum + Math.min(0, effect.win, effect.lose);
    return sum;
  }, 0);
}
