import type { GameData } from '../data';
import type { ActiveSynergy, PlacedUnit, SynergyKind } from '../types/game';

interface Counter {
  count: number;
  kind: SynergyKind;
}

/**
 * 아군 진형의 문파/병종 시너지를 계산한다.
 * 3단계 전투 엔진도 이 결과(ActiveSynergy[])를 그대로 받아 효과를 적용한다.
 */
export function computeSynergies(
  units: readonly (PlacedUnit | null)[],
  data: GameData,
): ActiveSynergy[] {
  const counters = new Map<string, Counter>();

  for (const placed of units) {
    if (!placed) continue;
    const unit = data.unitById.get(placed.unitId);
    if (!unit) continue; // 보스 등 아군이 아닌 id는 시너지에서 제외

    bump(counters, unit.sect, 'sect');
    bump(counters, unit.classId, 'class');
  }

  const result: ActiveSynergy[] = [];

  for (const sect of data.synergies.sects) {
    const count = counters.get(sect.id)?.count ?? 0;
    if (count === 0) continue;
    result.push(makeBadge(sect.id, 'sect', sect.name, sect.hanja, sect.color, count, sect.thresholds));
  }

  for (const cls of data.synergies.classes) {
    const count = counters.get(cls.id)?.count ?? 0;
    if (count === 0) continue;
    result.push(makeBadge(cls.id, 'class', cls.name, cls.hanja, cls.color, count, cls.thresholds));
  }

  return result;
}

function bump(counters: Map<string, Counter>, id: string, kind: SynergyKind): void {
  const current = counters.get(id);
  if (current) {
    current.count += 1;
    return;
  }
  counters.set(id, { count: 1, kind });
}

function makeBadge(
  id: string,
  kind: SynergyKind,
  name: string,
  hanja: string,
  color: string,
  count: number,
  thresholds: readonly { count: number }[],
): ActiveSynergy {
  const sorted = [...thresholds].sort((a, b) => a.count - b.count);
  const level = sorted.filter((tier) => count >= tier.count).length;
  const next = sorted.find((tier) => count < tier.count);

  return {
    id,
    kind,
    name,
    hanja,
    color,
    count,
    level,
    nextAt: next ? next.count : null,
  };
}
