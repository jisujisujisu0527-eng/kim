import type { Rng } from './shop';

/**
 * 시드 기반 난수 (mulberry32).
 * `?seed=123`으로 같은 상점·전투를 재현할 때만 쓴다. 기본은 Math.random.
 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
