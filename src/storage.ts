import type { BalanceData, SaveData } from './types/game';

/** localStorage 최고 기록. 저장이 막힌 브라우저에서도 게임은 계속 돌아간다. */
export function loadSave(balance: BalanceData): SaveData {
  const fresh: SaveData = {
    version: balance.save.version,
    bestRound: 0,
    bestRoundName: '',
    victories: 0,
    runs: 0,
    updatedAt: new Date().toISOString(),
  };

  try {
    const raw = window.localStorage.getItem(balance.save.key);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (parsed.version !== balance.save.version) return fresh;
    return {
      version: balance.save.version,
      bestRound: Number(parsed.bestRound ?? 0),
      bestRoundName: String(parsed.bestRoundName ?? ''),
      victories: Number(parsed.victories ?? 0),
      runs: Number(parsed.runs ?? 0),
      updatedAt: String(parsed.updatedAt ?? fresh.updatedAt),
    };
  } catch {
    return fresh;
  }
}

export function persistSave(balance: BalanceData, save: SaveData): void {
  try {
    window.localStorage.setItem(balance.save.key, JSON.stringify(save));
  } catch {
    // 저장 실패는 게임 진행을 막지 않는다.
  }
}

export interface RecordOptions {
  clearedRound: number;
  roundName: string;
  victory: boolean;
}

export function recordProgress(
  balance: BalanceData,
  save: SaveData,
  options: RecordOptions,
): SaveData {
  const bestRound = Math.max(save.bestRound, options.clearedRound);
  const next: SaveData = {
    ...save,
    bestRound,
    bestRoundName:
      bestRound > save.bestRound || (bestRound === options.clearedRound && options.clearedRound > 0)
        ? options.roundName
        : save.bestRoundName,
    victories: save.victories + (options.victory ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };
  persistSave(balance, next);
  return next;
}
