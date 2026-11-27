import type { GameData } from '../data';
import type { ActiveScroll, GameState, ScrollData } from '../types/game';
import { cloneState, resolveMerges } from './placement';
import { dominantSect } from './rules';
import type { Rng } from './shop';

/**
 * 비급서(祕笈書): 3·6·9라운드 클리어 후 3택1.
 * 같은 비급서는 다시 나오지 않는다.
 */
export function offerScrolls(
  state: GameState,
  data: GameData,
  rng: Rng = Math.random,
): ScrollData[] {
  const owned = new Set(state.scrolls.map((scroll) => scroll.id));
  const pool = data.scrolls.scrolls.filter((scroll) => !owned.has(scroll.id));
  const choices = data.scrolls.choices;

  if (pool.length <= choices) return [...pool];

  const picked: ScrollData[] = [];
  const remaining = [...pool];
  while (picked.length < choices && remaining.length > 0) {
    const index = Math.floor(rng() * remaining.length);
    const [chosen] = remaining.splice(index, 1);
    if (chosen) picked.push(chosen);
  }
  return picked;
}

export interface ScrollResult {
  state: GameState;
  message: string;
  notes: string[];
}

export function applyScroll(
  state: GameState,
  data: GameData,
  scroll: ScrollData,
  _rng: Rng = Math.random,
): ScrollResult {
  const next = cloneState(state);
  const notes: string[] = [];
  let sectId: ActiveScroll['sectId'];

  for (const effect of scroll.effects) {
    switch (effect.kind) {
      case 'gold':
        next.gold += effect.amount;
        notes.push(`골드 +${effect.amount}`);
        break;
      case 'benchStarUp': {
        const candidate = next.bench
          .map((placed, index) => ({ placed, index }))
          .filter((entry) => entry.placed != null && entry.placed.star < 3)
          .sort((a, b) => (a.placed?.star ?? 0) - (b.placed?.star ?? 0))[0];
        if (candidate?.placed) {
          const star = Math.min(3, candidate.placed.star + 1) as 1 | 2 | 3;
          next.bench[candidate.index] = { ...candidate.placed, star };
          notes.push(`대기석 유닛 ★${star}`);
        } else {
          next.gold += 4;
          notes.push('대기석이 비어 골드 +4');
        }
        break;
      }
      case 'sectCount': {
        sectId = dominantSect(next, data);
        if (sectId) {
          const name = data.synergies.sects.find((sect) => sect.id === sectId)?.name ?? '';
          notes.push(`${name} 시너지 +${effect.value}`);
        }
        break;
      }
      default:
        break;
    }
  }

  const merges = resolveMerges(next, data);
  for (const merge of merges) {
    notes.push(`${merge.name} ${'★'.repeat(merge.star)}${merge.awaken ? ' 화경' : ''}`);
  }

  next.scrolls = [
    ...next.scrolls,
    {
      id: scroll.id,
      name: scroll.name,
      hanja: scroll.hanja,
      color: scroll.color,
      tag: scroll.tag,
      description: scroll.description,
      sectId,
    },
  ];
  next.scrollOffer = null;

  return { state: next, message: notes.join(' · '), notes };
}
