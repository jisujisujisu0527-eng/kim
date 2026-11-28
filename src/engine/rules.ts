import type { GameData } from '../data';
import type {
  ActiveSynergy,
  BoardCapRule,
  ClassId,
  GameState,
  PlacedUnit,
  SectId,
  UnitData,
} from '../types/game';
import { isFrontline } from './board';

/**
 * 전투 시작 시점의 유닛별 보정치.
 * 시너지(최고 단계만)·진법·비급서를 모두 합산한 결과다.
 */
export interface UnitRule {
  critChance: number;
  critDamage: number;
  damageReduction: number;
  armorFlat: number;
  attackPercent: number;
  /** 기연(奇緣) 체력 버프. 전투 시작 시 최대 체력에 곱한다. */
  hpPercent: number;
  attackSpeed: number;
  lifesteal: number;
  energyRegen: number;
  skillDamage: number;
  healPercent: number;
  frontShield: number;
  onHitPoison: number;
  poisonDuration: number;
  poisonMaxStacks: number;
  poisonStackBonus: number;
  critBurst: number;
  thirdStrike: number;
  backlineJump: boolean;
  backlineDamage: number;
  skillEcho: number;
  periodicHeal: number;
  frenzy: number;
  sect?: SectId;
  classId?: ClassId;
}

export function emptyRule(sect?: SectId, classId?: ClassId): UnitRule {
  return {
    critChance: 0,
    critDamage: 0,
    damageReduction: 0,
    armorFlat: 0,
    attackPercent: 0,
    hpPercent: 0,
    attackSpeed: 0,
    lifesteal: 0,
    energyRegen: 0,
    skillDamage: 0,
    healPercent: 0,
    frontShield: 0,
    onHitPoison: 0,
    poisonDuration: 3,
    poisonMaxStacks: 3,
    poisonStackBonus: 0,
    critBurst: 0,
    thirdStrike: 0,
    backlineJump: false,
    backlineDamage: 0,
    skillEcho: 0,
    periodicHeal: 0,
    frenzy: 0,
    sect,
    classId,
  };
}

/** 진형에 올라간 아군 문파/병종 개수 (비급서 문파 보너스 포함). */
export function countAllyTraits(state: GameState, data: GameData): {
  sects: Map<SectId, number>;
  classes: Map<ClassId, number>;
} {
  const sects = new Map<SectId, number>();
  const classes = new Map<ClassId, number>();

  for (const placed of state.ally) {
    if (!placed) continue;
    const unit = data.unitById.get(placed.unitId);
    if (!unit) continue;
    sects.set(unit.sect, (sects.get(unit.sect) ?? 0) + 1);
    classes.set(unit.classId, (classes.get(unit.classId) ?? 0) + 1);
  }

  for (const scroll of state.scrolls) {
    if (scroll.sectId) sects.set(scroll.sectId, (sects.get(scroll.sectId) ?? 0) + 1);
  }

  return { sects, classes };
}

/** 가장 유닛이 많은 문파 (동률이면 유닛 id 순서상 먼저). */
export function dominantSect(state: GameState, data: GameData): SectId | undefined {
  const { sects } = countAllyTraits(state, data);
  let best: SectId | undefined;
  let bestCount = 0;
  for (const sect of data.synergies.sects) {
    const count = sects.get(sect.id) ?? 0;
    if (count > bestCount) {
      best = sect.id;
      bestCount = count;
    }
  }
  return best;
}

/** 해당 문파/병종이 도달한 가장 높은 단계의 효과만 적용한다(수치 누적 방지). */
function topTier(thresholds: readonly { count: number; effects: { kind: string; value: number; note?: string }[] }[], count: number) {
  let result: { kind: string; value: number; note?: string }[] = [];
  let reached = 0;
  for (const tier of [...thresholds].sort((a, b) => a.count - b.count)) {
    if (count >= tier.count && tier.count > reached) {
      reached = tier.count;
      result = tier.effects;
    }
  }
  return result;
}

function frontRows(data: GameData): readonly number[] {
  return data.balance.combat.frontRows;
}

/** 아군 보드 전체의 전투 규칙을 만든다. */
export function buildUnitRules(state: GameState, data: GameData): Map<string, UnitRule> {
  const { sects, classes } = countAllyTraits(state, data);
  const rules = new Map<string, UnitRule>();

  for (const placed of state.ally) {
    if (!placed) continue;
    const unit = data.unitById.get(placed.unitId);
    if (!unit) continue;
    rules.set(placed.instanceId, emptyRule(unit.sect, unit.classId));
  }

  const each = (fn: (rule: UnitRule, placed: PlacedUnit, unit: UnitData) => void) => {
    for (const placed of state.ally) {
      if (!placed) continue;
      const unit = data.unitById.get(placed.unitId);
      if (!unit) continue;
      const rule = rules.get(placed.instanceId);
      if (!rule) continue;
      fn(rule, placed, unit);
    }
  };

  // ── 문파 시너지 ─────────────────────────────────────
  for (const sect of data.synergies.sects) {
    const count = sects.get(sect.id) ?? 0;
    if (count <= 0) continue;
    for (const effect of topTier(sect.thresholds, count)) {
      switch (effect.kind) {
        case 'critChance':
          each((rule, _placed, unit) => {
            if (unit.sect === sect.id) rule.critChance += effect.value;
          });
          break;
        case 'critBurst':
          each((rule, _placed, unit) => {
            if (unit.sect === sect.id) rule.critBurst = Math.max(rule.critBurst, effect.value);
          });
          break;
        case 'damageReduction':
          each((rule, placed) => {
            if (isFrontline(placed.cell.row, frontRows(data))) rule.damageReduction += effect.value;
          });
          break;
        case 'startShield':
          each((rule, placed) => {
            if (isFrontline(placed.cell.row, frontRows(data))) rule.frontShield += effect.value;
          });
          break;
        case 'onHitPoison':
          each((rule) => {
            rule.onHitPoison = Math.max(rule.onHitPoison, effect.value);
            rule.poisonDuration = 3;
          });
          break;
        case 'poisonStack':
          each((rule) => {
            rule.poisonMaxStacks = data.balance.combat.maxPoisonStacks;
            rule.poisonStackBonus += effect.value;
          });
          break;
        case 'lifesteal':
          each((rule) => {
            rule.lifesteal = Math.max(rule.lifesteal, effect.value);
          });
          break;
        case 'frenzy':
          each((rule) => {
            rule.frenzy = Math.max(rule.frenzy, effect.value);
          });
          break;
        case 'energyRegen':
          each((rule) => {
            rule.energyRegen += effect.value;
          });
          break;
        case 'skillEcho':
          each((rule) => {
            rule.skillEcho += effect.value;
          });
          break;
        case 'skillDamage':
          each((rule) => {
            rule.skillDamage += effect.value;
          });
          break;
        default:
          break;
      }
    }
  }

  // ── 병종 시너지 ─────────────────────────────────────
  for (const cls of data.synergies.classes) {
    const count = classes.get(cls.id) ?? 0;
    if (count <= 0) continue;
    for (const effect of topTier(cls.thresholds, count)) {
      switch (effect.kind) {
        case 'armor':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.armorFlat += effect.value;
          });
          break;
        case 'damageReduction':
          each((rule, placed) => {
            if (isFrontline(placed.cell.row, frontRows(data))) rule.damageReduction += effect.value;
          });
          break;
        case 'attackPercent':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.attackPercent += effect.value;
          });
          break;
        case 'thirdStrike':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.thirdStrike = Math.max(rule.thirdStrike, effect.value);
          });
          break;
        case 'backlineJump':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.backlineJump = true;
          });
          break;
        case 'backlineDamage':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.backlineDamage = Math.max(rule.backlineDamage, effect.value);
          });
          break;
        case 'healPercent':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.healPercent += effect.value;
          });
          break;
        case 'periodicHeal':
          each((rule, _placed, unit) => {
            if (unit.classId === cls.id) rule.periodicHeal = Math.max(rule.periodicHeal, effect.value);
          });
          break;
        default:
          break;
      }
    }
  }

  // ── 진법 ────────────────────────────────────────────
  for (const formation of state.formations) {
    for (const effect of formation.effects) {
      const targets = effect.scope === 'all' ? null : new Set(formation.unitIds);
      each((rule, placed) => {
        if (targets && !targets.has(placed.instanceId)) return;
        switch (effect.kind) {
          case 'attackPercent':
            rule.attackPercent += effect.value;
            break;
          case 'armor':
            rule.armorFlat += effect.value;
            break;
          case 'energyRegen':
            rule.energyRegen += effect.value;
            break;
          case 'critChance':
            rule.critChance += effect.value;
            break;
          default:
            break;
        }
      });
    }
  }

  // ── 비급서 ──────────────────────────────────────────
  for (const scroll of state.scrolls) {
    const found = data.scrolls.scrolls.find((item) => item.id === scroll.id);
    if (!found) continue;
    for (const effect of found.effects) {
      if (effect.kind !== 'combat') continue;
      each((rule, placed) => {
        if (effect.scope === 'frontline' && !isFrontline(placed.cell.row, frontRows(data))) return;
        switch (effect.stat) {
          case 'attackPercent':
            rule.attackPercent += effect.value;
            break;
          case 'armor':
            rule.armorFlat += effect.value;
            break;
          case 'critChance':
            rule.critChance += effect.value;
            break;
          case 'critDamage':
            rule.critDamage += effect.value;
            break;
          case 'skillDamage':
            rule.skillDamage += effect.value;
            break;
          case 'energyRegen':
            rule.energyRegen += effect.value;
            break;
          case 'damageReduction':
            rule.damageReduction += effect.value;
            break;
          case 'frontShield':
            rule.frontShield += effect.value;
            break;
          case 'attackSpeed':
            rule.attackSpeed += effect.value;
            break;
          case 'lifesteal':
            rule.lifesteal += effect.value;
            break;
          case 'healPercent':
            rule.healPercent += effect.value;
            break;
          default:
            break;
        }
      });
    }
  }

  // ── 무림 기연 버프(한 라운드) ───────────────────────
  if (state.boons.roundsLeft > 0) {
    if (state.boons.attackPercent > 0) each((rule) => (rule.attackPercent += state.boons.attackPercent));
    if (state.boons.hpPercent > 0) each((rule) => (rule.hpPercent += state.boons.hpPercent));
  }

  return rules;
}

/** 상점/판매 UI가 참고하는 라운드별 출전 상한. */
export function boardCapForRound(rules: readonly BoardCapRule[], round: number): number {
  let cap = 0;
  for (const rule of rules) {
    if (rule.fromRound <= round) cap = rule.cap;
  }
  return cap;
}

export function synergyLevel(synergies: readonly ActiveSynergy[], id: string): number {
  return synergies.find((item) => item.id === id)?.level ?? 0;
}
