/**
 * 게임 전역 타입 정의.
 * - 데이터(src/data/*.json)의 형태
 * - 런타임 상태(GameState)
 * - 전투 시뮬레이션 결과(BattleResult)
 * 를 한 곳에서 관리한다. 엔진은 이 타입만 알고 렌더러를 모른다.
 */

export type SectId = 'hwasan' | 'sorim' | 'dangmun' | 'magyo' | 'mudang';
export type ClassId = 'guard' | 'swordsman' | 'assassin' | 'taoist';
export type UnitCost = 1 | 2 | 3;
export type UnitStar = 1 | 2 | 3;
export type Side = 'ally' | 'enemy';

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
 * 무공 효과. 전투 엔진(engine/combat.ts)이 이 효과들을 순서대로 해석한다.
 * 새 kind를 추가할 때는 battle.ts의 switch도 함께 늘린다.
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

export interface AwakenedSkill {
  id: string;
  name: string;
  /** 붓글씨 컷인에 쓰는 무공 한자 */
  hanja?: string;
  description: string;
  effects: SkillEffect[];
}

export interface UnitSkill {
  id: string;
  name: string;
  /** 붓글씨 컷인에 쓰는 무공 한자 */
  hanja?: string;
  description: string;
  energyCost: number;
  effects: SkillEffect[];
  /** 화경(3성)에서 교체되는 상위 무공 */
  awakened?: AwakenedSkill;
}

export interface UnitPassive {
  /** 회피 확률(0~1). 회피하면 피해 없이 내공을 얻는다. */
  evade?: number;
  /** 기본 공격을 받았을 때 반격할 확률(0~1). */
  counterChance?: number;
  /** 반격 피해 = 공격력 × 값 */
  counterPower?: number;
}

export interface UnitData {
  id: string;
  name: string;
  hanja: string;
  cost: UnitCost;
  sect: SectId;
  classId: ClassId;
  /** 그레이박스 단계에서 쓰는 임시 아이콘(아트 로드 실패 시 대체 표시) */
  glyph: string;
  /** 2등신 치비 도트 스프라이트 경로 (public/sprites) */
  sprite: string;
  role: string;
  stats: UnitStats;
  skill: UnitSkill;
  passive?: UnitPassive;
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

// ── 진법 ──────────────────────────────────────────────────

export type FormationType = 'line' | 'triangle' | 'corners' | 'wings';

export interface FormationEffect {
  kind: 'attackPercent' | 'armor' | 'energyRegen' | 'critChance';
  value: number;
  scope: 'row' | 'triangle' | 'all';
}

export interface FormationData {
  id: string;
  name: string;
  hanja: string;
  type: FormationType;
  color: string;
  description: string;
  effects: FormationEffect[];
}

export interface FormationTable {
  formations: FormationData[];
}

/** 판정 결과. unitIds는 이 진법 보너스를 받는 유닛 인스턴스. */
export interface FormationInfo extends FormationData {
  unitIds: string[];
}

// ── 비급서 ────────────────────────────────────────────────

export type ScrollStat =
  | 'attackPercent'
  | 'armor'
  | 'critChance'
  | 'critDamage'
  | 'skillDamage'
  | 'energyRegen'
  | 'damageReduction'
  | 'frontShield'
  | 'attackSpeed'
  | 'lifesteal'
  | 'healPercent';

export type ScrollEffect =
  | { kind: 'combat'; stat: ScrollStat; value: number; scope: 'all' | 'frontline' }
  | { kind: 'gold'; amount: number }
  | { kind: 'benchStarUp' }
  | { kind: 'sectCount'; value: number };

export interface ScrollData {
  id: string;
  name: string;
  hanja: string;
  color: string;
  tag: string;
  description: string;
  effects: ScrollEffect[];
}

export interface ScrollTable {
  offerRounds: number[];
  choices: number;
  scrolls: ScrollData[];
}

/** 이미 습득한 비급서. sectCount 효과는 획득 시점에 문파를 확정해 둔다. */
export interface ActiveScroll {
  id: string;
  name: string;
  hanja: string;
  color: string;
  tag: string;
  description: string;
  sectId?: SectId;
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
  sprite: string;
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

// ── 무림 기연 (랜덤 이벤트) ──────────────────────────────

/** 기연 선택지의 효과. engine/event.ts가 해석한다. */
export type EventEffect =
  | { kind: 'gold'; amount: number }
  | { kind: 'goldGamble'; chance: number; win: number; lose: number }
  | { kind: 'life'; amount: number }
  | { kind: 'lifeGamble'; chance: number; win: number; lose: number }
  | { kind: 'recruit'; costMin: UnitCost; costMax: UnitCost }
  | { kind: 'buff'; attackPercent?: number; hpPercent?: number; rounds: number };

export interface EventChoice {
  id: string;
  label: string;
  hint: string;
  effects: EventEffect[];
}

export interface EventData {
  id: string;
  name: string;
  hanja: string;
  color: string;
  description: string;
  choices: EventChoice[];
}

export interface EventTable {
  version: number;
  /** 기연이 등장하는 라운드(클리어 직후) */
  offerRounds: number[];
  events: EventData[];
}

/** 기연으로 받은 다음 라운드 버프 */
export interface BoonState {
  attackPercent: number;
  hpPercent: number;
  roundsLeft: number;
}

// ── 밸런스 ────────────────────────────────────────────────

export interface ShopOdds {
  fromRound: number;
  odds: [number, number, number];
}

export interface BoardCapRule {
  fromRound: number;
  cap: number;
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
    /** 이자 단위 골드(기본 10) */
    interestGoldStep: number;
    maxInterest: number;
    shopOddsByRound: ShopOdds[];
    sellMultipliers: [number, number, number];
    boardCapByRound: BoardCapRule[];
  };
  combat: {
    critMultiplier: number;
    baseCritChance: number;
    minDamage: number;
    /** 양쪽 모두에게 적용하는 피해 배율. 전투 길이를 조절한다. */
    damageScale: number;
    energyPerAttack: number;
    energyPerHitTaken: number;
    maxEnergyPerSecond: number;
    tickSeconds: number;
    maxBattleSeconds: number;
    snapshotSeconds: number;
    frontRows: number[];
    poisonTickSeconds: number;
    taoistPulseSeconds: number;
    frenzyHpThreshold: number;
    assassinJumpRow: number;
    speedOptions: number[];
    critBurstRadius: number;
    maxPoisonStacks: number;
    /** 필살 무공 붓글씨 컷인 유지 시간(초) */
    cutinSeconds: number;
    /** 컷인이 겹칠 때 다시 띄우기까지의 최소 간격(초) */
    cutinCooldown: number;
  };
  save: {
    key: string;
    version: number;
  };
}

// ── 런타임 상태 ───────────────────────────────────────────

export type GamePhase = 'prep' | 'combat' | 'result' | 'scroll' | 'event' | 'victory' | 'defeat';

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

export interface RoundResult {
  outcome: BattleOutcome;
  round: number;
  roundName: string;
  goldGained: number;
  interest: number;
  livesLost: number;
  finalRound: boolean;
}

/** 저장 파일(localStorage) 스키마 */
export interface SaveData {
  version: number;
  bestRound: number;
  bestRoundName: string;
  victories: number;
  runs: number;
  updatedAt: string;
}

export interface GameState {
  phase: GamePhase;
  round: number;
  totalRounds: number;
  stageName: string;
  stageDescription: string;
  gold: number;
  lives: number;
  level: number;
  exp: number;
  /** 길이 16 (row * cols + col) */
  ally: (PlacedUnit | null)[];
  enemy: (PlacedUnit | null)[];
  bench: (PlacedUnit | null)[];
  shop: ShopSlot[];
  /** 상점 잠금: 다음 라운드로 넘어갈 때 상점을 새로 굴리지 않는다(1회성) */
  shopLocked: boolean;
  synergies: ActiveSynergy[];
  formations: FormationInfo[];
  scrolls: ActiveScroll[];
  scrollOffer: ScrollData[] | null;
  eventOffer: EventData | null;
  boons: BoonState;
  battle: BattleResult | null;
  lastResult: RoundResult | null;
  /** 여분 instanceId 발급용 카운터 */
  serial: number;
}

// ── 전투 ──────────────────────────────────────────────────

export type BattleOutcome = 'win' | 'lose' | 'draw';

export interface BattleSnapshotUnit {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  energy: number;
  maxEnergy: number;
  alive: boolean;
  stun: boolean;
}

export interface BattleSnapshot {
  t: number;
  units: BattleSnapshotUnit[];
}

export type BattleEvent =
  | { t: number; kind: 'attack'; from: string; to: string; ranged: boolean; color: string }
  | {
      t: number;
      kind: 'damage';
      from: string | null;
      to: string;
      amount: number;
      crit: boolean;
      source: 'attack' | 'skill' | 'poison' | 'burst' | 'third' | 'counter';
      color: string;
    }
  | { t: number; kind: 'heal'; from: string | null; to: string; amount: number }
  | { t: number; kind: 'shield'; to: string; amount: number }
  | { t: number; kind: 'skill'; from: string; name: string; color: string; hanja: string }
  | { t: number; kind: 'stun'; to: string }
  | { t: number; kind: 'poison'; to: string; stacks: number }
  | { t: number; kind: 'death'; to: string; color: string }
  | { t: number; kind: 'evade'; from: string; to: string }
  | { t: number; kind: 'start' }
  | { t: number; kind: 'end'; outcome: BattleOutcome };

export interface BattleUnitInfo {
  id: string;
  side: Side;
  name: string;
  glyph: string;
  sprite: string;
  color: string;
  star: UnitStar;
  boss: boolean;
  /** 코스트(보스 0). 컷인 격을 나누는 데 쓴다. */
  cost: number;
  sect?: SectId;
  classId?: ClassId;
}

export interface BattleResult {
  outcome: BattleOutcome;
  seconds: number;
  snapshots: BattleSnapshot[];
  events: BattleEvent[];
  units: Record<string, BattleUnitInfo>;
  allyAlive: number;
  enemyAlive: number;
  allyHpRatio: number;
  enemyHpRatio: number;
}
