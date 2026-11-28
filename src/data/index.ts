import unitsJson from './units.json';
import synergiesJson from './synergies.json';
import stagesJson from './stages.json';
import balanceJson from './balance.json';
import scrollsJson from './scrolls.json';
import formationsJson from './formations.json';
import eventsJson from './events.json';
import type {
  BalanceData,
  EventTable,
  FormationTable,
  ScrollTable,
  StageTable,
  SynergyTable,
  UnitData,
} from '../types/game';

/**
 * 게임 데이터 로더.
 * 모든 밸런스 수치는 src/data/*.json 에서만 온다. (수치 하드코딩 금지)
 * JSON import는 빌드 시점에 타입이 넓게 추론되므로 여기서 한 번만 캐스팅한다.
 */
export interface GameData {
  units: UnitData[];
  unitById: Map<string, UnitData>;
  synergies: SynergyTable;
  stages: StageTable;
  balance: BalanceData;
  scrolls: ScrollTable;
  formations: FormationTable;
  events: EventTable;
}

export function loadGameData(): GameData {
  const units = unitsJson.units as UnitData[];
  return {
    units,
    unitById: new Map(units.map((unit) => [unit.id, unit])),
    synergies: synergiesJson as SynergyTable,
    stages: stagesJson as StageTable,
    balance: balanceJson as unknown as BalanceData,
    scrolls: scrollsJson as unknown as ScrollTable,
    formations: formationsJson as unknown as FormationTable,
    events: eventsJson as unknown as EventTable,
  };
}

export function getUnit(data: GameData, unitId: string): UnitData {
  const unit = data.unitById.get(unitId);
  if (!unit) {
    throw new Error(`알 수 없는 유닛 id: ${unitId}`);
  }
  return unit;
}

export function getRound(data: GameData, round: number) {
  const stage = data.stages.rounds.find((item) => item.round === round);
  if (!stage) {
    throw new Error(`스테이지 데이터에 없는 라운드: ${round}`);
  }
  return stage;
}
