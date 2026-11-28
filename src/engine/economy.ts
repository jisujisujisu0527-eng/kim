import type { BalanceData } from '../types/game';

/**
 * 경제 계산. 화면·엔진이 같은 이자 공식을 쓰도록 한 곳에 둔다.
 * (수치 하드코딩 금지: 10골드 단위·최대치는 balance.json에서 온다)
 */
export type Economy = BalanceData['economy'];

/** 지금 보유 골드로 다음 라운드에 받을 이자. */
export function interestFor(gold: number, economy: Economy): number {
  const step = Math.max(1, economy.interestGoldStep);
  const steps = Math.floor(Math.max(0, gold) / step);
  return Math.min(economy.maxInterest, steps * economy.interestPer10Gold);
}

/** 다음 10골드 단위까지 남은 골드(이자 +1에 얼마나 모자란지). */
export function interestGap(gold: number, economy: Economy): number {
  if (interestFor(gold, economy) >= economy.maxInterest) return 0;
  const step = Math.max(1, economy.interestGoldStep);
  return step - (Math.max(0, gold) % step);
}
