import type { GameData } from '../data';
import type { ClassId, SectId, UnitCost, UnitStar } from '../types/game';

/**
 * 협객 등급표(도감) 데이터 조립.
 * 화면은 이 결과를 그리기만 한다. 수치는 units.json + balance.starMultipliers에서만 온다.
 */
export const CODEX_MERGE_RULE = '같은 협객 3명 → ★2 승급 · ★2 3명 → ★3 화경 승급';

export interface CodexStat {
  star: UnitStar;
  hp: number;
  atk: number;
}

export interface CodexEntry {
  id: string;
  name: string;
  hanja: string;
  glyph: string;
  sprite: string;
  role: string;
  cost: UnitCost;
  sect: SectId;
  classId: ClassId;
  sectName: string;
  sectColor: string;
  className: string;
  classColor: string;
  /** 성급 배율이 붙지 않는 기본값 */
  armor: number;
  range: number;
  stats: CodexStat[];
  skillName: string;
  skillDesc: string;
  awakenName: string;
  awakenDesc: string;
}

export interface CodexSection {
  cost: UnitCost;
  title: string;
  entries: CodexEntry[];
}

const COSTS: UnitCost[] = [1, 2, 3];
const STARS: UnitStar[] = [1, 2, 3];

export function buildCodex(data: GameData): CodexSection[] {
  const mul = data.balance.starMultipliers;
  return COSTS.map((cost) => {
    const entries = data.units
      .filter((unit) => unit.cost === cost)
      .map((unit): CodexEntry => {
        const sect = data.synergies.sects.find((item) => item.id === unit.sect);
        const cls = data.synergies.classes.find((item) => item.id === unit.classId);
        const awakened = unit.skill.awakened;
        return {
          id: unit.id,
          name: unit.name,
          hanja: unit.hanja,
          glyph: unit.glyph,
          sprite: unit.sprite,
          role: unit.role,
          cost: unit.cost,
          sect: unit.sect,
          classId: unit.classId,
          sectName: sect?.name ?? '',
          sectColor: sect?.color ?? '#8d919c',
          className: cls?.name ?? '',
          classColor: cls?.color ?? '#8d919c',
          armor: unit.stats.armor,
          range: unit.stats.range,
          stats: STARS.map((star) => ({
            star,
            hp: Math.round(unit.stats.hp * (mul.hp[star - 1] ?? 1)),
            atk: Math.round(unit.stats.atk * (mul.atk[star - 1] ?? 1)),
          })),
          skillName: unit.skill.name,
          skillDesc: unit.skill.description,
          awakenName: awakened?.name ?? '',
          awakenDesc: awakened?.description ?? '',
        };
      });
    return { cost, title: `${cost}코스트`, entries };
  });
}
