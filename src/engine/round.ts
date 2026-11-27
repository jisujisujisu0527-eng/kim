import type { GameData } from '../data';
import { getRound } from '../data';
import type { GameState } from '../types/game';
import { simulateBattle } from './battle';
import { cloneState } from './placement';
import { applyScroll, offerScrolls } from './scroll';
import { rollShop, type Rng } from './shop';
import { createInitialState, enemiesForRound, refresh } from './state';

/**
 * 라운드 진행: 정비 → 비무 → 보상 → (비급서) → 다음 라운드.
 * 모두 새 상태를 반환한다.
 */

export function startBattle(state: GameState, data: GameData, rng: Rng = Math.random): GameState {
  if (state.ally.every((unit) => unit == null)) return state;
  const next = cloneState(state);
  next.battle = simulateBattle(next, data, rng);
  next.phase = 'combat';
  next.lastResult = null;
  return next;
}

/** 전투 연출이 끝난 뒤 호출. 보상·생명 차감을 확정하고 결과 화면으로 넘긴다. */
export function resolveBattle(state: GameState, data: GameData): GameState {
  if (!state.battle) return state;
  const next = cloneState(state);
  const outcome = state.battle.outcome;
  const stage = getRound(data, next.round);
  const economy = data.balance.economy;

  const interest = Math.min(
    economy.maxInterest,
    Math.floor(next.gold / 10) * economy.interestPer10Gold,
  );

  let goldGained = 0;
  let livesLost = 0;
  if (outcome === 'win') {
    goldGained = stage.goldReward + interest;
  } else if (outcome === 'draw') {
    goldGained = Math.floor(stage.goldReward / 2) + interest;
  } else {
    livesLost = 1;
  }

  next.gold += goldGained;
  next.lives = Math.max(0, next.lives - livesLost);
  next.lastResult = {
    outcome,
    round: next.round,
    roundName: stage.name,
    goldGained,
    interest,
    livesLost,
    finalRound: next.round >= next.totalRounds,
  };
  next.phase = 'result';
  return next;
}

/** 결과 화면의 "계속" 버튼. */
export function continueAfterResult(
  state: GameState,
  data: GameData,
  rng: Rng = Math.random,
): GameState {
  const result = state.lastResult;
  if (!result) return state;

  if (state.lives <= 0) return { ...cloneState(state), phase: 'defeat' };
  if (result.outcome === 'win' && result.finalRound) {
    return { ...cloneState(state), phase: 'victory' };
  }
  if (result.finalRound) return retryRound(state, data, rng);

  if (result.outcome === 'win' && data.scrolls.offerRounds.includes(state.round)) {
    const next = cloneState(state);
    next.phase = 'scroll';
    next.scrollOffer = offerScrolls(next, data, rng);
    if (next.scrollOffer.length === 0) return advanceRound(next, data, rng);
    return next;
  }

  return advanceRound(state, data, rng);
}

export interface ScrollPickResult {
  state: GameState;
  message: string;
}

export function pickScroll(
  state: GameState,
  data: GameData,
  scrollId: string,
  rng: Rng = Math.random,
): ScrollPickResult {
  const scroll = state.scrollOffer?.find((item) => item.id === scrollId);
  if (!scroll) return { state, message: '' };
  const applied = applyScroll(state, data, scroll, rng);
  const next = advanceRound(refresh(applied.state, data), data, rng);
  return { state: next, message: applied.message || scroll.description };
}

export function advanceRound(state: GameState, data: GameData, rng: Rng = Math.random): GameState {
  const next = cloneState(state);
  next.round = Math.min(next.totalRounds, next.round + 1);
  const stage = getRound(data, next.round);
  next.stageName = stage.name;
  next.stageDescription = stage.description;
  next.enemy = enemiesForRound(data, next.round);
  next.shop = rollShop(data, next.round, data.balance.economy.shopSlots, rng);
  next.phase = 'prep';
  next.battle = null;
  next.lastResult = null;
  next.scrollOffer = null;
  return refresh(next, data);
}

/** 마지막 라운드에서 패배했지만 생명이 남았을 때 같은 라운드를 다시 도전. */
function retryRound(state: GameState, data: GameData, rng: Rng): GameState {
  const next = cloneState(state);
  next.enemy = enemiesForRound(data, next.round);
  next.shop = rollShop(data, next.round, data.balance.economy.shopSlots, rng);
  next.phase = 'prep';
  next.battle = null;
  next.lastResult = null;
  return refresh(next, data);
}

export function restart(data: GameData, rng: Rng = Math.random): GameState {
  return createInitialState(data, rng);
}
