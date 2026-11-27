import type { BoardCell, PlacedUnit } from '../types/game';

/** 보드는 1차원 배열로 관리한다. index = row * cols + col */
export function cellIndex(cell: BoardCell, cols: number): number {
  return cell.row * cols + cell.col;
}

export function cellFromIndex(index: number, cols: number): BoardCell {
  return { col: index % cols, row: Math.floor(index / cols) };
}

export function isInsideBoard(cell: BoardCell, cols: number, rows: number): boolean {
  return cell.col >= 0 && cell.col < cols && cell.row >= 0 && cell.row < rows;
}

export function createEmptyBoard(size: number): (PlacedUnit | null)[] {
  return Array.from({ length: size }, () => null);
}

/** 전열(가운데에 가까운 줄) 여부. row 3이 가장 앞줄이다. */
export function isFrontline(row: number, frontRows: readonly number[]): boolean {
  return frontRows.includes(row);
}

/** 같은 칸에 이미 유닛이 있는지 */
export function isCellOccupied(board: readonly (PlacedUnit | null)[], cell: BoardCell, cols: number): boolean {
  return board[cellIndex(cell, cols)] != null;
}

export function placedAt(
  board: readonly (PlacedUnit | null)[],
  cell: BoardCell,
  cols: number,
): PlacedUnit | null {
  return board[cellIndex(cell, cols)] ?? null;
}
