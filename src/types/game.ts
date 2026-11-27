/**
 * 게임 전역 타입 정의.
 * - 데이터(src/data/*.json)의 형태
 * - 런타임 상태(GameState)
 * 를 한 곳에서 관리한다. 엔진은 이 타입만 알고 렌더러를 모른다.
 */

export type SectId = 'hwasan' | 'sorim' | 'dangmun' | 'magyo' | 'mudang';
export type ClassId = 'guard' | 'swordsman' | 'assassin' | 'taoist';
export type UnitCost = 1 | 2 | 3;
export type UnitStar = 1 | 2 | 3;

export interface UnitStats {
  hp: number;
  atk: number;
  armor: number;
  attackSpeed: number;
  /** 칸 단위 사거리. 1 = 근접 */
  range: number;
  maxEnergy: number;
  /** 초당 이동 칸 수 */
  moveSpeed: number;
}

export type DamageTarget = 'nearest' | 'lowestHp' | 'highestAtk' | 'frontArc';
export type BuffStat = 'attackSpeed' | 'lifesteal' | 'damageReduction' | 'energyRegen';

/**
 * 무공 효과. 3단계 전투 엔진이 이 효과들을 순서대로 해석한다.
 * 여기에 새 kind를 추가할 때는 engine/combat.ts의 switch도 함께 늘린다.
 */
export type SkillEffect =
  | { kind: 'damage'; target: DamageTarget; power: number; radius?: number }
  | { kind: 'drain'; target: DamageTarget; power: number; healRatio: number }
  | {
      kind: 'poison';
      target: DamageTarget;
      duration: number;
      dpsRatio: number;
      maxStacks: number;
      targets?: number;
    }
  | { kind: 'heal'; target: 'lowestHpAlly'; ratio: number; targets: number }
  | { kind: 'shield'; target: 'self' | 'allies'; ratio: number; duration: number; targets?: number }
  | { kind: 'buff'; target: 'self' | 'allies'; stat: BuffStat; value: number; duration: number }
  | { kind: 'stun'; target: DamageTarget; duration: number };

export interface UnitSkill {
  id: string;
  name: string;
  description: string;
  energyCost: number;
  effects: SkillEffect[];
}

export interface UnitData {
  id: string;
  name: string;
  hanja: string;
  cost: UnitCost;
  sect: SectId;
  classId: ClassId;
  /** 그레이박스 단계에서 쓰는 임시 아이콘 */
  glyph: string;
  role: string;
  stats: UnitStats;
  skill: UnitSkill;
}

// ── 시너지 ────────────────────────────────────────────────

export interface SynergyEffect {
  kind: string;
  value: number;
  note?: string;
}

export interface SynergyTier {
  count: number;
  description: string;
  effects: SynergyEffect[];
}

export interface SectSynergy {
  id: SectId;
  name: string;
  hanja: string;
  theme: string;
  color: string;
  thresholds: SynergyTier[];
}

export interface ClassSynergy {
  id: ClassId;
  name: string;
  hanja: string;
  theme: string;
  color: string;
  thresholds: SynergyTier[];
}

export interface SynergyTable {
  sects: SectSynergy[];
  classes: ClassSynergy[];
}

// ── 보드 · 스테이지 ───────────────────────────────────────

/** row 0 = 후열, row 3 = 전열(가운데). 양쪽 진영이 같은 규칙을 쓴다. */
export interface BoardCell {
  col: number;
  row: number;
}

export interface PlacedUnit {
  instanceId: string;
  /** 유닛 id. 보스는 `boss:<bossId>` 형식 */
  unitId: string;
  star: UnitStar;
  cell: BoardCell;
}

export type RoundType = 'normal' | 'elite' | 'boss' | 'final';

export interface EnemyPlacement {
  unitId: string;
  star: UnitStar;
  cell: BoardCell;
}

export interface StageRound {
  round: number;
  type: RoundType;
  name: string;
  description: string;
  goldReward: number;
  enemies: EnemyPlacement[];
  bossId?: string;
}

export interface BossData {
  id: string;
  name: string;
  hanja: string;
  title: string;
  glyph: string;
  color: string;
  stats: UnitStats;
  skill: UnitSkill;
}

export interface StageTable {
  totalRounds: number;
  bossRounds: number[];
  rounds: StageRound[];
  bosses: BossData[];
}

// ── 밸런스 ────────────────────────────────────────────────

export interface ShopOdds {
  fromRound: number;
  odds: [number, number, number];
}

export interface BalanceData {
  starMultipliers: {
    hp: [number, number, number];
    atk: [number, number, number];
  };
  economy: {
    startingGold: number;
    startingLives: number;
    shopSlots: number;
    benchSlots: number;
    boardColumns: number;
    boardRows: number;
    rerollCost: number;
    xpCost: number;
    levelUpExp: number;
    maxLevel: number;
    baseRoundIncome: number;
    interestPer10Gold: number;
    maxInterest: number;
    shopOddsByRound: ShopOdds[];
  };
  combat: {
    critMultiplier: number;
    baseCritChance: number;
    minDamage: number;
    energyPerAttack: number;
    energyPerHitTaken: number;
    maxEnergyPerSecond: number;
    tickSeconds: number;
    maxBattleSeconds: number;
    frontRows: number[];
  };
}

// ── 런타임 상태 ───────────────────────────────────────────

export type GamePhase = 'prep' | 'combat' | 'result' | 'victory' | 'defeat';

export interface ShopSlot {
  unitId: string | null;
  sold: boolean;
}

export type SynergyKind = 'sect' | 'class';

export interface ActiveSynergy {
  id: string;
  kind: SynergyKind;
  name: string;
  hanja: string;
  color: string;
  count: number;
  /** 충족한 단계 수 (0 = 미활성) */
  level: number;
  /** 다음 단계까지 필요한 개수. 최대 단계면 null */
  nextAt: number | null;
}

export interface GameState {
  phase: GamePhase;
  round: number;
  totalRounds: number;
  stageName: string;
  gold: number;
  lives: number;
  level: number;
  exp: number;
  /** 길이 16 (row * cols + col) */
  ally: (PlacedUnit | null)[];
  enemy: (PlacedUnit | null)[];
  bench: (PlacedUnit | null)[];
  shop: ShopSlot[];
  synergies: ActiveSynergy[];
}
