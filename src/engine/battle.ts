import type { GameData } from '../data';
import type {
  BattleEvent,
  BattleOutcome,
  BattleResult,
  BattleSnapshot,
  BattleUnitInfo,
  BuffStat,
  ClassId,
  DamageTarget,
  GameState,
  PlacedUnit,
  SectId,
  Side,
  SkillEffect,
  UnitSkill,
  UnitStar,
} from '../types/game';
import type { Rng } from './shop';
import { buildUnitRules, type UnitRule } from './rules';

/**
 * 틱 기반 자동 비무 시뮬레이션.
 * - 순수 함수: 같은 상태 + 같은 rng면 같은 결과.
 * - 결과는 (1) 재생용 스냅샷 배열, (2) 연출용 이벤트 배열로 돌려준다.
 *   렌더러는 이 두 배열만 보고 전투를 재생한다.
 */

interface Poison {
  dps: number;
  until: number;
  stacks: number;
}

interface Buff {
  stat: BuffStat;
  value: number;
  until: number;
}

interface Fighter {
  id: string;
  side: Side;
  unitId: string;
  name: string;
  glyph: string;
  sprite: string;
  color: string;
  star: UnitStar;
  boss: boolean;
  cost: number;
  sect?: SectId;
  classId?: ClassId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  baseAttackSpeed: number;
  range: number;
  maxEnergy: number;
  moveSpeed: number;
  energy: number;
  cooldown: number;
  alive: boolean;
  shield: number;
  shieldUntil: number;
  stunUntil: number;
  buffs: Buff[];
  poisons: Poison[];
  poisonTickTimer: number;
  poisonAccum: number;
  critChance: number;
  critDamage: number;
  dr: number;
  lifesteal: number;
  energyRegen: number;
  skillPower: number;
  healPct: number;
  onHitPoison: number;
  poisonDuration: number;
  poisonMaxStacks: number;
  poisonStackBonus: number;
  critBurst: number;
  thirdStrike: number;
  backlineDamage: number;
  backlineJump: boolean;
  evade: number;
  counterChance: number;
  counterPower: number;
  attacksMade: number;
  firstAttackCrit: boolean;
  skill: UnitSkill;
  targetId: string | null;
  pulseTimer: number;
  pulsePower: number;
  frenzy: number;
  frenzyThreshold: number;
  skillEcho: number;
  info: BattleUnitInfo;
}

const EPSILON = 0.05;
const FOREVER = 9999;

export function simulateBattle(
  state: GameState,
  data: GameData,
  rng: Rng = Math.random,
): BattleResult {
  const balance = data.balance;
  const combat = balance.combat;
  const dt = combat.tickSeconds;
  const cols = balance.economy.boardColumns;
  const rules = buildUnitRules(state, data);

  const allies = state.ally
    .filter((placed): placed is PlacedUnit => placed != null)
    .map((placed) => makeAlly(placed, rules, data));
  const enemies = state.enemy
    .filter((placed): placed is PlacedUnit => placed != null)
    .map((placed) => makeEnemy(placed, data));

  const fighters = [...allies, ...enemies];
  const events: BattleEvent[] = [{ t: 0, kind: 'start' }];
  const snapshots: BattleSnapshot[] = [snapshotOf(0, fighters)];

  applyOpeningEffects(allies, enemies, data, events);
  snapshots.push(snapshotOf(0, fighters));

  const snapshotEvery = Math.max(1, Math.round(combat.snapshotSeconds / dt));

  let t = 0;
  let step = 0;

  const finish = (outcome: BattleOutcome): BattleResult => {
    events.push({ t, kind: 'end', outcome });
    snapshots.push(snapshotOf(t, fighters));
    return {
      outcome,
      seconds: t,
      snapshots,
      events,
      units: Object.fromEntries(fighters.map((fighter) => [fighter.id, fighter.info])),
      allyAlive: allies.filter((unit) => unit.alive).length,
      enemyAlive: enemies.filter((unit) => unit.alive).length,
      allyHpRatio: hpRatio(allies),
      enemyHpRatio: hpRatio(enemies),
    };
  };

  if (allies.length === 0) return finish('lose');
  if (enemies.length === 0) return finish('win');

  while (t < combat.maxBattleSeconds - 1e-6) {
    t += dt;
    step += 1;

    for (const fighter of fighters) {
      if (!fighter.alive) continue;
      tickStatus(fighter, t, dt, events);
      if (!fighter.alive) continue;
      if (t < fighter.stunUntil - 1e-6) continue;

      fighter.cooldown -= dt;
      const target = acquireTarget(fighter, fighter.side === 'ally' ? enemies : allies);
      if (!target) continue;

      if (chebyshev(fighter, target) <= fighter.range + EPSILON) {
        if (fighter.cooldown <= 0) {
          basicAttack(fighter, target, t, data, rng, events, allies, enemies);
          fighter.cooldown = 1 / effectiveAttackSpeed(fighter);
        }
      } else {
        moveToward(fighter, target, dt, cols);
      }

      if (fighter.alive && fighter.energy >= fighter.maxEnergy) {
        castSkill(fighter, t, data, rng, events, allies, enemies);
        fighter.energy = 0;
      }
    }

    separate(fighters, cols);

    // 도사 시너지: 일정 간격마다 최저 체력 아군 회복
    for (const fighter of allies) {
      if (!fighter.alive || fighter.pulseTimer <= 0) continue;
      fighter.pulseTimer -= dt;
      if (fighter.pulseTimer <= 0) {
        fighter.pulseTimer = combat.taoistPulseSeconds;
        const lowest = lowestAlly(allies);
        if (lowest && lowest.hp < lowest.maxHp) {
          heal(fighter, lowest, fighter.atk * fighter.pulsePower * (1 + fighter.healPct), t, events);
        }
      }
    }

    if (!allies.some((unit) => unit.alive) || !enemies.some((unit) => unit.alive)) break;
    if (step % snapshotEvery === 0) snapshots.push(snapshotOf(t, fighters));
  }

  const allyAlive = allies.some((unit) => unit.alive);
  const enemyAlive = enemies.some((unit) => unit.alive);

  if (!allyAlive && !enemyAlive) return finish('draw');
  if (!allyAlive) return finish('lose');
  if (!enemyAlive) return finish('win');

  const allyRatio = hpRatio(allies);
  const enemyRatio = hpRatio(enemies);
  if (Math.abs(allyRatio - enemyRatio) < 0.01) return finish('draw');
  return finish(allyRatio > enemyRatio ? 'win' : 'lose');
}

// ── 유닛 생성 ─────────────────────────────────────────────

function sectColor(data: GameData, sect: SectId | undefined): string {
  return data.synergies.sects.find((item) => item.id === sect)?.color ?? '#b03a5b';
}

function makeAlly(
  placed: PlacedUnit,
  rules: Map<string, UnitRule>,
  data: GameData,
): Fighter {
  const unit = data.unitById.get(placed.unitId);
  if (!unit) throw new Error(`아군 유닛 데이터 없음: ${placed.unitId}`);
  const rule = rules.get(placed.instanceId);

  const starMul = data.balance.starMultipliers;
  const maxHp = Math.round(
    unit.stats.hp * (starMul.hp[placed.star - 1] ?? 1) * (1 + (rule?.hpPercent ?? 0)),
  );
  const atk = unit.stats.atk * (starMul.atk[placed.star - 1] ?? 1) * (1 + (rule?.attackPercent ?? 0));
  const skill: UnitSkill =
    placed.star === 3 && unit.skill.awakened
      ? { ...unit.skill, ...unit.skill.awakened }
      : unit.skill;

  const color = sectColor(data, unit.sect);
  const frontShield = rule?.frontShield ?? 0;

  return {
    id: placed.instanceId,
    side: 'ally',
    unitId: unit.id,
    name: unit.name,
    glyph: unit.glyph,
    sprite: unit.sprite,
    color,
    star: placed.star,
    boss: false,
    cost: unit.cost,
    sect: unit.sect,
    classId: unit.classId,
    x: placed.cell.col + 0.5,
    y: 4 + (3 - placed.cell.row) + 0.5,
    hp: maxHp,
    maxHp,
    atk,
    armor: unit.stats.armor + (rule?.armorFlat ?? 0),
    baseAttackSpeed: unit.stats.attackSpeed * (1 + (rule?.attackSpeed ?? 0)),
    range: unit.stats.range,
    maxEnergy: unit.stats.maxEnergy,
    moveSpeed: unit.stats.moveSpeed,
    energy: 0,
    cooldown: 0.4,
    alive: true,
    shield: Math.round(maxHp * frontShield),
    shieldUntil: frontShield > 0 ? FOREVER : 0,
    stunUntil: 0,
    buffs: [],
    poisons: [],
    poisonTickTimer: data.balance.combat.poisonTickSeconds,
    poisonAccum: 0,
    critChance: data.balance.combat.baseCritChance + (rule?.critChance ?? 0),
    critDamage: data.balance.combat.critMultiplier + (rule?.critDamage ?? 0),
    dr: rule?.damageReduction ?? 0,
    lifesteal: rule?.lifesteal ?? 0,
    energyRegen: rule?.energyRegen ?? 0,
    skillPower: rule?.skillDamage ?? 0,
    healPct: rule?.healPercent ?? 0,
    onHitPoison: rule?.onHitPoison ?? 0,
    poisonDuration: rule?.poisonDuration ?? 3,
    poisonMaxStacks: rule?.poisonMaxStacks ?? 3,
    poisonStackBonus: rule?.poisonStackBonus ?? 0,
    critBurst: rule?.critBurst ?? 0,
    thirdStrike: rule?.thirdStrike ?? 0,
    backlineDamage: rule?.backlineDamage ?? 0,
    backlineJump: rule?.backlineJump ?? false,
    evade: unit.passive?.evade ?? 0,
    counterChance: unit.passive?.counterChance ?? 0,
    counterPower: unit.passive?.counterPower ?? 0,
    attacksMade: 0,
    firstAttackCrit: false,
    skill,
    targetId: null,
    pulseTimer: rule && rule.periodicHeal > 0 ? data.balance.combat.taoistPulseSeconds : 0,
    pulsePower: rule?.periodicHeal ?? 0,
    frenzy: rule?.frenzy ?? 0,
    frenzyThreshold: data.balance.combat.frenzyHpThreshold,
    skillEcho: rule?.skillEcho ?? 0,
    info: {
      id: placed.instanceId,
      side: 'ally',
      name: unit.name,
      glyph: unit.glyph,
      sprite: unit.sprite,
      color,
      star: placed.star,
      boss: false,
      cost: unit.cost,
      sect: unit.sect,
      classId: unit.classId,
    },
  };
}

function makeEnemy(placed: PlacedUnit, data: GameData): Fighter {
  const starMul = data.balance.starMultipliers;
  const hpMul = starMul.hp[placed.star - 1] ?? 1;
  const atkMul = starMul.atk[placed.star - 1] ?? 1;

  let name: string = placed.unitId;
  let glyph = '?';
  let sprite = '';
  let color = '#b03a5b';
  let stats = {
    hp: 500,
    atk: 50,
    armor: 10,
    attackSpeed: 1,
    range: 1,
    maxEnergy: 80,
    moveSpeed: 1.5,
  };
  let skill: UnitSkill = { id: 'none', name: '없음', description: '', energyCost: 80, effects: [] };
  let sect: SectId | undefined;
  let classId: ClassId | undefined;
  let boss = false;
  let enemyCost = 1;
  let passive: { evade?: number; counterChance?: number; counterPower?: number } = {};

  if (placed.unitId.startsWith('boss:')) {
    const bossData = data.stages.bosses.find((item) => item.id === placed.unitId.slice(5));
    if (bossData) {
      name = bossData.name;
      glyph = bossData.glyph;
      sprite = bossData.sprite;
      color = bossData.color;
      stats = bossData.stats;
      skill = bossData.skill;
      boss = true;
    }
  } else {
    const unit = data.unitById.get(placed.unitId);
    if (unit) {
      name = unit.name;
      glyph = unit.glyph;
      sprite = unit.sprite;
      color = sectColor(data, unit.sect);
      stats = unit.stats;
      skill =
        placed.star === 3 && unit.skill.awakened
          ? { ...unit.skill, ...unit.skill.awakened }
          : unit.skill;
      sect = unit.sect;
      classId = unit.classId;
      enemyCost = unit.cost;
      passive = unit.passive ?? {};
    }
  }

  const maxHp = Math.round(stats.hp * hpMul);
  return {
    id: placed.instanceId,
    side: 'enemy',
    unitId: placed.unitId,
    name,
    glyph,
    sprite,
    color,
    star: placed.star,
    boss,
    cost: enemyCost,
    sect,
    classId,
    x: placed.cell.col + 0.5,
    y: placed.cell.row + 0.5,
    hp: maxHp,
    maxHp,
    atk: stats.atk * atkMul,
    armor: stats.armor,
    baseAttackSpeed: stats.attackSpeed,
    range: stats.range,
    maxEnergy: stats.maxEnergy,
    moveSpeed: stats.moveSpeed,
    energy: 0,
    cooldown: 0.4,
    alive: true,
    shield: 0,
    shieldUntil: 0,
    stunUntil: 0,
    buffs: [],
    poisons: [],
    poisonTickTimer: data.balance.combat.poisonTickSeconds,
    poisonAccum: 0,
    critChance: data.balance.combat.baseCritChance,
    critDamage: data.balance.combat.critMultiplier,
    dr: 0,
    lifesteal: 0,
    energyRegen: 0,
    skillPower: 0,
    healPct: 0,
    onHitPoison: 0,
    poisonDuration: 3,
    poisonMaxStacks: 3,
    poisonStackBonus: 0,
    critBurst: 0,
    thirdStrike: 0,
    backlineDamage: 0,
    backlineJump: false,
    evade: passive.evade ?? 0,
    counterChance: passive.counterChance ?? 0,
    counterPower: passive.counterPower ?? 0,
    attacksMade: 0,
    firstAttackCrit: false,
    skill,
    targetId: null,
    pulseTimer: 0,
    pulsePower: 0,
    frenzy: 0,
    frenzyThreshold: data.balance.combat.frenzyHpThreshold,
    skillEcho: 0,
    info: {
      id: placed.instanceId,
      side: 'enemy',
      name,
      glyph,
      sprite,
      color,
      star: placed.star,
      boss,
      cost: enemyCost,
      sect,
      classId,
    },
  };
}

/** 전투 시작 보정: 소림 보호막(생성 시 반영), 암습 후열 도약. */
function applyOpeningEffects(
  allies: Fighter[],
  enemies: Fighter[],
  data: GameData,
  events: BattleEvent[],
): void {
  const backline = [...enemies].filter((unit) => unit.alive).sort((a, b) => a.y - b.y)[0];
  for (const fighter of allies) {
    if (!fighter.backlineJump || !backline) continue;
    fighter.x = clamp(backline.x, 0.5, data.balance.economy.boardColumns - 0.5);
    fighter.y = data.balance.combat.assassinJumpRow;
    fighter.firstAttackCrit = true;
    events.push({ t: 0, kind: 'attack', from: fighter.id, to: backline.id, ranged: true, color: fighter.color });
  }
}

// ── 상태·이동 ─────────────────────────────────────────────

function effectiveAttackSpeed(fighter: Fighter): number {
  let speed = fighter.baseAttackSpeed;
  for (const buff of fighter.buffs) {
    if (buff.stat === 'attackSpeed') speed *= 1 + buff.value;
  }
  if (fighter.frenzy > 0 && fighter.hp / fighter.maxHp <= fighter.frenzyThreshold) {
    speed *= 1 + fighter.frenzy;
  }
  return Math.max(0.2, speed);
}

function chebyshev(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function acquireTarget(fighter: Fighter, foes: Fighter[]): Fighter | null {
  const current = fighter.targetId ? foes.find((foe) => foe.id === fighter.targetId) : null;
  if (current && current.alive) return current;

  let best: Fighter | null = null;
  let bestDist = Infinity;
  for (const foe of foes) {
    if (!foe.alive) continue;
    const dist = Math.hypot(foe.x - fighter.x, foe.y - fighter.y);
    if (dist < bestDist - 1e-6) {
      best = foe;
      bestDist = dist;
    }
  }
  fighter.targetId = best?.id ?? null;
  return best;
}

function moveToward(fighter: Fighter, target: Fighter, dt: number, cols: number): void {
  const dx = target.x - fighter.x;
  const dy = target.y - fighter.y;
  const need = Math.max(Math.abs(dx), Math.abs(dy)) - fighter.range;
  if (need <= 0) return;
  const len = Math.hypot(dx, dy) || 1;
  const stepSize = Math.min(fighter.moveSpeed * dt, need);
  fighter.x = clamp(fighter.x + (dx / len) * stepSize, 0.5, cols - 0.5);
  fighter.y =
    fighter.side === 'ally'
      ? clamp(fighter.y + (dy / len) * stepSize, 4.35, 7.5)
      : clamp(fighter.y + (dy / len) * stepSize, 0.5, 3.65);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 같은 편끼리 겹치지 않게 살짝 밀어낸다.
 * 타일이 겹쳐 보이는 문제를 막는 시각적 간격일 뿐, 전투 규칙에는 영향이 없다.
 */
function separate(fighters: Fighter[], cols: number): void {
  for (let i = 0; i < fighters.length; i += 1) {
    const a = fighters[i];
    if (!a || !a.alive) continue;
    for (let j = i + 1; j < fighters.length; j += 1) {
      const b = fighters[j];
      if (!b || !b.alive) continue;
      const minGap = a.side === b.side ? 0.8 : 0.6;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      if (Math.abs(dx) >= minGap || Math.abs(dy) >= minGap) continue;
      if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
        dx = 0.02;
        dy = 0.02;
      }
      const length = Math.hypot(dx, dy) || 1;
      const push = (minGap - Math.max(Math.abs(dx), Math.abs(dy))) / 2;
      a.x -= (dx / length) * push;
      a.y -= (dy / length) * push;
      b.x += (dx / length) * push;
      b.y += (dy / length) * push;
      a.x = clamp(a.x, 0.5, cols - 0.5);
      b.x = clamp(b.x, 0.5, cols - 0.5);
      a.y = clamp(a.y, a.side === 'ally' ? 4.35 : 0.5, a.side === 'ally' ? 7.5 : 3.65);
      b.y = clamp(b.y, b.side === 'ally' ? 4.35 : 0.5, b.side === 'ally' ? 7.5 : 3.65);
    }
  }
}

function tickStatus(fighter: Fighter, t: number, dt: number, events: BattleEvent[]): void {
  fighter.buffs = fighter.buffs.filter((buff) => buff.until > t);
  if (fighter.shieldUntil > 0 && fighter.shieldUntil <= t) {
    fighter.shield = 0;
    fighter.shieldUntil = 0;
  }
  fighter.poisons = fighter.poisons.filter((poison) => poison.until > t);

  if (fighter.poisons.length > 0) {
    const dps = fighter.poisons.reduce((sum, poison) => sum + poison.dps * poison.stacks, 0);
    const damage = dps * dt;
    fighter.hp -= damage;
    fighter.poisonAccum += damage;
    fighter.poisonTickTimer -= dt;

    if (fighter.poisonTickTimer <= 0) {
      fighter.poisonTickTimer = 1;
      if (fighter.poisonAccum >= 1) {
        events.push({
          t,
          kind: 'damage',
          from: null,
          to: fighter.id,
          amount: Math.round(fighter.poisonAccum),
          crit: false,
          source: 'poison',
          color: '#8B5CF6',
        });
      }
      fighter.poisonAccum = 0;
    }

    if (fighter.hp <= 0) {
      fighter.hp = 0;
      fighter.alive = false;
      events.push({ t, kind: 'death', to: fighter.id, color: fighter.color });
    }
  }
}

function buffValue(fighter: Fighter, stat: BuffStat): number {
  let total = 0;
  for (const buff of fighter.buffs) {
    if (buff.stat === stat) total += buff.value;
  }
  return total;
}

// ── 전투 행동 ─────────────────────────────────────────────

function basicAttack(
  attacker: Fighter,
  target: Fighter,
  t: number,
  data: GameData,
  rng: Rng,
  events: BattleEvent[],
  allies: Fighter[],
  enemies: Fighter[],
): void {
  if (!target.alive) return;

  events.push({
    t,
    kind: 'attack',
    from: attacker.id,
    to: target.id,
    ranged: attacker.range > 1.2,
    color: attacker.color,
  });

  // 무당 태극검법: 가벼운 몸놀림으로 회피하고 내공을 회복한다.
  if (target.evade > 0 && rng() < target.evade) {
    target.energy += data.balance.combat.energyPerAttack * (1 + target.energyRegen);
    events.push({ t, kind: 'evade', from: attacker.id, to: target.id });
    return;
  }

  const crit = attacker.firstAttackCrit || rng() < attacker.critChance;
  if (attacker.firstAttackCrit) attacker.firstAttackCrit = false;

  let raw = attacker.atk;
  if (attacker.backlineDamage > 0 && target.side === 'enemy' && target.y <= 2.5) {
    raw *= 1 + attacker.backlineDamage;
  }

  applyDamage(attacker, target, raw, crit, 'attack', t, data, events);

  attacker.energy += data.balance.combat.energyPerAttack * (1 + attacker.energyRegen);
  attacker.attacksMade += 1;

  if (attacker.thirdStrike > 0 && attacker.attacksMade % 3 === 0 && target.alive) {
    applyDamage(attacker, target, attacker.atk * attacker.thirdStrike, false, 'third', t, data, events);
  }

  if (attacker.onHitPoison > 0 && target.alive) {
    addPoison(
      target,
      attacker.atk * attacker.onHitPoison,
      attacker.poisonDuration,
      attacker.poisonMaxStacks,
      attacker.poisonStackBonus,
      t,
      events,
    );
  }

  if (crit && attacker.critBurst > 0) {
    critBurst(attacker, target, t, data, events, allies, enemies);
  }

  // 무당 태극검법: 흘려 받은 힘을 되돌려 준다.
  if (
    target.alive &&
    target.counterChance > 0 &&
    rng() < target.counterChance &&
    chebyshev(attacker, target) <= attacker.range + 1
  ) {
    applyDamage(
      target,
      attacker,
      target.atk * target.counterPower,
      false,
      'counter',
      t,
      data,
      events,
    );
  }
}

/**
 * 피해 적용. 방어력 → 피해 감소 → 치명타 → 보호막 순서.
 * 반환값: 실제로 들어간 피해량(보호막 흡수 포함).
 */
function applyDamage(
  attacker: Fighter | null,
  target: Fighter,
  raw: number,
  crit: boolean,
  source: 'attack' | 'skill' | 'poison' | 'burst' | 'third' | 'counter',
  t: number,
  data: GameData,
  events: BattleEvent[],
): number {
  if (!target.alive) return 0;

  let damage = Math.max(data.balance.combat.minDamage, raw - target.armor) * data.balance.combat.damageScale;
  const reduction = clamp(target.dr + buffValue(target, 'damageReduction'), 0, 0.85);
  damage *= 1 - reduction;
  if (crit) damage *= target.critDamage;
  damage = Math.max(data.balance.combat.minDamage, damage);

  let remaining = damage;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
    if (absorbed > 0) {
      events.push({ t, kind: 'shield', to: target.id, amount: Math.round(absorbed) });
    }
  }

  target.hp -= remaining;
  target.energy += data.balance.combat.energyPerHitTaken * (1 + target.energyRegen);

  const dealt = Math.round(damage);
  events.push({
    t,
    kind: 'damage',
    from: attacker?.id ?? null,
    to: target.id,
    amount: dealt,
    crit,
    source,
    color: attacker?.color ?? target.color,
  });

  if (attacker && attacker.lifesteal > 0) {
    heal(attacker, attacker, damage * attacker.lifesteal, t, events, true);
  }

  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    events.push({ t, kind: 'death', to: target.id, color: target.color });
  }

  return dealt;
}

/** 치명타 폭발(화산 4): 대상 주변 1칸에 공격력 비율 검기. */
function critBurst(
  attacker: Fighter,
  center: Fighter,
  t: number,
  data: GameData,
  events: BattleEvent[],
  allies: Fighter[],
  enemies: Fighter[],
): void {
  const foes = attacker.side === 'ally' ? enemies : allies;
  const radius = data.balance.combat.critBurstRadius;
  for (const foe of foes) {
    if (!foe.alive || foe.id === center.id) continue;
    if (chebyshev(foe, center) > radius) continue;
    applyDamage(attacker, foe, attacker.atk * attacker.critBurst, false, 'burst', t, data, events);
  }
}

function addPoison(
  target: Fighter,
  dps: number,
  duration: number,
  maxStacks: number,
  stackBonus: number,
  t: number,
  events: BattleEvent[],
): void {
  const current = target.poisons.reduce((sum, poison) => sum + poison.stacks, 0);
  const room = maxStacks - current;
  if (room <= 0) {
    for (const poison of target.poisons) poison.until = Math.max(poison.until, t + duration);
  } else {
    target.poisons.push({ dps: dps * (1 + stackBonus * current), until: t + duration, stacks: 1 });
  }
  events.push({ t, kind: 'poison', to: target.id, stacks: Math.max(1, Math.min(maxStacks, current + 1)) });
}

function heal(
  source: Fighter | null,
  target: Fighter,
  amount: number,
  t: number,
  events: BattleEvent[],
  silent = false,
): void {
  if (!target.alive) return;
  const healed = Math.min(amount, target.maxHp - target.hp);
  if (healed <= 0) return;
  target.hp += healed;
  if (!silent) {
    events.push({
      t,
      kind: 'heal',
      from: source?.id ?? null,
      to: target.id,
      amount: Math.round(healed),
    });
  }
}

function lowestAlly(allies: Fighter[]): Fighter | null {
  let best: Fighter | null = null;
  for (const ally of allies) {
    if (!ally.alive) continue;
    if (!best || ally.hp / ally.maxHp < best.hp / best.maxHp) best = ally;
  }
  return best;
}

// ── 무공 ──────────────────────────────────────────────────

function castSkill(
  caster: Fighter,
  t: number,
  data: GameData,
  rng: Rng,
  events: BattleEvent[],
  allies: Fighter[],
  enemies: Fighter[],
): void {
  const foes = caster.side === 'ally' ? enemies : allies;
  const friends = caster.side === 'ally' ? allies : enemies;

  events.push({
    t,
    kind: 'skill',
    from: caster.id,
    name: caster.skill.name,
    color: caster.color,
    hanja: caster.skill.hanja ?? '',
  });

  for (const effect of caster.skill.effects) {
    applyEffect(caster, effect, t, data, rng, events, foes, friends);
  }

  if (caster.skillEcho > 0) {
    for (const friend of friends) {
      if (!friend.alive || friend.id === caster.id) continue;
      friend.energy += caster.skillEcho;
    }
  }
}

function selectTargets(
  caster: Fighter,
  foes: Fighter[],
  target: DamageTarget,
  radius: number,
): Fighter[] {
  const alive = foes.filter((foe) => foe.alive);
  if (alive.length === 0) return [];

  const byDistance = [...alive].sort(
    (a, b) => Math.hypot(a.x - caster.x, a.y - caster.y) - Math.hypot(b.x - caster.x, b.y - caster.y),
  );

  let primary: Fighter | undefined;

  switch (target) {
    case 'lowestHp':
      primary = [...alive].sort((a, b) => a.hp - b.hp)[0];
      break;
    case 'highestAtk':
      primary = [...alive].sort((a, b) => b.atk - a.atk)[0];
      break;
    case 'frontArc': {
      const direction = caster.side === 'ally' ? -1 : 1;
      const arc = byDistance.filter((foe) => {
        const dy = (foe.y - caster.y) * direction;
        return dy > -0.6 && dy <= radius && Math.abs(foe.x - caster.x) <= radius;
      });
      return arc.length > 0 ? arc : byDistance.slice(0, 1);
    }
    case 'nearest':
    default:
      primary = byDistance[0];
      break;
  }

  if (!primary) return [];
  if (radius > 0) {
    return alive.filter((foe) => chebyshev(foe, primary as Fighter) <= radius);
  }
  return [primary];
}

function applyEffect(
  caster: Fighter,
  effect: SkillEffect,
  t: number,
  data: GameData,
  rng: Rng,
  events: BattleEvent[],
  foes: Fighter[],
  friends: Fighter[],
): void {
  switch (effect.kind) {
    case 'damage': {
      for (const target of selectTargets(caster, foes, effect.target, effect.radius ?? 0)) {
        applyDamage(
          caster,
          target,
          caster.atk * effect.power * (1 + caster.skillPower),
          false,
          'skill',
          t,
          data,
          events,
        );
      }
      break;
    }
    case 'drain': {
      for (const target of selectTargets(caster, foes, effect.target, 0)) {
        const dealt = applyDamage(
          caster,
          target,
          caster.atk * effect.power * (1 + caster.skillPower),
          false,
          'skill',
          t,
          data,
          events,
        );
        heal(caster, caster, dealt * effect.healRatio, t, events, true);
      }
      break;
    }
    case 'poison': {
      const targets = selectTargets(caster, foes, effect.target, 0).slice(0, effect.targets ?? 1);
      for (const target of targets) {
        addPoison(
          target,
          caster.atk * effect.dpsRatio * (1 + caster.skillPower),
          effect.duration,
          effect.maxStacks,
          caster.poisonStackBonus,
          t,
          events,
        );
      }
      break;
    }
    case 'heal': {
      const living = friends.filter((friend) => friend.alive);
      const sorted = [...living].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      for (const target of sorted.slice(0, effect.targets)) {
        heal(caster, target, caster.atk * effect.ratio * (1 + caster.healPct), t, events);
      }
      break;
    }
    case 'shield': {
      const amount = caster.maxHp * effect.ratio;
      const targets =
        effect.target === 'self'
          ? [caster]
          : [...friends.filter((friend) => friend.alive)]
              .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
              .slice(0, effect.targets ?? 99);
      for (const target of targets) {
        target.shield = Math.max(target.shield, amount);
        target.shieldUntil = Math.max(target.shieldUntil, t + effect.duration);
        events.push({ t, kind: 'shield', to: target.id, amount: Math.round(amount) });
      }
      break;
    }
    case 'buff': {
      const targets = effect.target === 'self' ? [caster] : friends.filter((friend) => friend.alive);
      for (const target of targets) {
        target.buffs.push({ stat: effect.stat, value: effect.value, until: t + effect.duration });
      }
      break;
    }
    case 'stun': {
      for (const target of selectTargets(caster, foes, effect.target, 0)) {
        target.stunUntil = Math.max(target.stunUntil, t + effect.duration);
        events.push({ t, kind: 'stun', to: target.id });
      }
      break;
    }
    default:
      break;
  }
  void rng;
}

// ── 스냅샷 ────────────────────────────────────────────────

function snapshotOf(t: number, fighters: Fighter[]): BattleSnapshot {
  return {
    t,
    units: fighters.map((fighter) => ({
      id: fighter.id,
      x: fighter.x,
      y: fighter.y,
      hp: Math.max(0, Math.round(fighter.hp)),
      maxHp: fighter.maxHp,
      shield: Math.round(fighter.shield),
      energy: Math.min(Math.round(fighter.energy), fighter.maxEnergy),
      maxEnergy: fighter.maxEnergy,
      alive: fighter.alive,
      stun: fighter.stunUntil > t,
    })),
  };
}

function hpRatio(fighters: Fighter[]): number {
  const total = fighters.reduce((sum, fighter) => sum + fighter.maxHp, 0);
  if (total === 0) return 0;
  const current = fighters.reduce((sum, fighter) => sum + Math.max(0, fighter.hp), 0);
  return current / total;
}
