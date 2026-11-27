import type { GameData } from '../data';
import type { FormationData, FormationInfo, PlacedUnit } from '../types/game';

/**
 * 진법 판정. 좌표만 보고 계산하는 순수 함수.
 * 전투 시작 시점의 진형을 기준으로 보너스가 붙고, 그 뒤 이동/사망해도 유지된다(그레이박스 단순화).
 */
export function detectFormations(
  board: readonly (PlacedUnit | null)[],
  data: GameData,
): FormationInfo[] {
  const cols = data.balance.economy.boardColumns;
  const rows = data.balance.economy.boardRows;
  const filled = new Map<string, PlacedUnit>();
  board.forEach((placed) => {
    if (placed) filled.set(`${placed.cell.col},${placed.cell.row}`, placed);
  });

  if (filled.size === 0) return [];

  const result: FormationInfo[] = [];
  for (const formation of data.formations.formations) {
    const unitIds = detectOne(formation, filled, cols, rows, data.balance.combat.frontRows);
    if (unitIds) result.push({ ...formation, unitIds });
  }
  return result;
}

function detectOne(
  formation: FormationData,
  filled: Map<string, PlacedUnit>,
  cols: number,
  rows: number,
  frontRows: readonly number[],
): string[] | null {
  switch (formation.type) {
    case 'line': {
      const ids: string[] = [];
      for (let row = 0; row < rows; row += 1) {
        const rowUnits: PlacedUnit[] = [];
        for (let col = 0; col < cols; col += 1) {
          const unit = filled.get(`${col},${row}`);
          if (unit) rowUnits.push(unit);
        }
        if (rowUnits.length >= 3) ids.push(...rowUnits.map((unit) => unit.instanceId));
      }
      return ids.length > 0 ? unique(ids) : null;
    }
    case 'triangle': {
      const ids: string[] = [];
      for (let row = 0; row < rows - 1; row += 1) {
        if (!frontRows.includes(row) || !frontRows.includes(row + 1)) continue;
        for (let col = 0; col < cols - 1; col += 1) {
          const base = [filled.get(`${col},${row}`), filled.get(`${col + 1},${row}`)];
          const apexLeft = filled.get(`${col},${row + 1}`);
          const apexRight = filled.get(`${col + 1},${row + 1}`);
          if (base[0] && base[1] && apexLeft) {
            ids.push(base[0].instanceId, base[1].instanceId, apexLeft.instanceId);
          } else if (base[0] && base[1] && apexRight) {
            ids.push(base[0].instanceId, base[1].instanceId, apexRight.instanceId);
          } else if (base[0] && apexLeft && apexRight) {
            ids.push(base[0].instanceId, apexLeft.instanceId, apexRight.instanceId);
          } else if (base[1] && apexLeft && apexRight) {
            ids.push(base[1].instanceId, apexLeft.instanceId, apexRight.instanceId);
          }
        }
      }
      return ids.length > 0 ? unique(ids) : null;
    }
    case 'corners': {
      const corners = [
        filled.get(`0,0`),
        filled.get(`${cols - 1},0`),
        filled.get(`0,${rows - 1}`),
        filled.get(`${cols - 1},${rows - 1}`),
      ];
      if (corners.every(Boolean)) {
        return corners.map((unit) => (unit as PlacedUnit).instanceId);
      }
      return null;
    }
    case 'wings': {
      const wings = { left: false, right: false };
      const ids: string[] = [];
      for (let row = 0; row < rows; row += 1) {
        const leftPair = filled.get(`0,${row}`) && filled.get(`1,${row}`);
        const rightPair = filled.get(`2,${row}`) && filled.get(`3,${row}`);
        if (leftPair && !wings.left) {
          wings.left = true;
          ids.push(leftPair.instanceId);
          const second = filled.get(`1,${row}`);
          if (second) ids.push(second.instanceId);
        }
        if (rightPair && !wings.right) {
          wings.right = true;
          ids.push(rightPair.instanceId);
          const second = filled.get(`2,${row}`);
          if (second) ids.push(second.instanceId);
        }
      }
      return wings.left && wings.right ? unique(ids) : null;
    }
    default:
      return null;
  }
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}
