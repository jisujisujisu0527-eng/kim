import './style.css';
import './render/extra.css';
import './render/art.css';
import { loadGameData } from './data';
import {
  createDebugState,
  createDemoState,
  createEventDebugState,
  createHintDebugState,
  createInitialState,
  refresh,
} from './engine/state';
import {
  buyUnit,
  moveUnit,
  reroll,
  sellUnit,
  type ActionResult,
  type MergeNotice,
  type UnitRef,
} from './engine/placement';
import { continueAfterResult, pickEvent, pickScroll, resolveBattle, restart, startBattle } from './engine/round';
import { toggleShopLock } from './engine/shop';
import { renderScreen, type UiState } from './render/screen';
import { createBattlePlayer, type BattlePlayer } from './render/battle-player';
import { bindInput } from './render/input';
import { loadSave, persistSave, recordProgress } from './storage';
import { createRng } from './engine/rng';
import type { Rng } from './engine/shop';
import type { GameState } from './types/game';

/**
 * 진입점: 상태 보관 + 조작 연결만 한다.
 * - 규칙: engine/*
 * - 화면: render/*
 * - 저장: storage.ts
 */
const data = loadGameData();
const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('#app 루트 엘리먼트를 찾지 못했습니다.');
}

const params = new URLSearchParams(window.location.search);
const isDemo = params.get('demo') === '1';
const isHintDemo = params.get('merge') === '1';
const isEventDemo = params.get('event') === '1';
const seedParam = params.get('seed');
const rng: Rng = seedParam ? createRng(Number(seedParam) || 1) : Math.random;
const roundParam = params.get('round');

let state: GameState = isEventDemo
  ? createEventDebugState(data, rng)
  : isHintDemo
  ? createHintDebugState(data)
  : isDemo
    ? createDemoState(data, rng)
    : roundParam
      ? createDebugState(data, Number(roundParam) || 1, rng)
      : createInitialState(data, rng);
let best = loadSave(data.balance);
let player: BattlePlayer | null = null;
const ui: UiState = { selected: null, speed: data.balance.combat.speedOptions[0] ?? 1, codexOpen: false };

function draw(): void {
  player?.destroy();
  player = null;
  // 등급표는 정비 화면에서만 연다.
  if (state.phase !== 'prep') ui.codexOpen = false;
  renderScreen(root as HTMLElement, state, data, ui, best);

  if (state.phase === 'combat' && state.battle) {
    const field = root?.querySelector<HTMLElement>('#field');
    const layer = root?.querySelector<HTMLElement>('#battle-layer');
    const canvas = root?.querySelector<HTMLCanvasElement>('#fx-canvas');
    if (field && layer && canvas) {
      player = createBattlePlayer({
        state,
        data,
        field,
        layer,
        canvas,
        speed: ui.speed,
        onComplete: onBattleComplete,
      });
    }
  }
}

function onBattleComplete(): void {
  player = null;
  state = resolveBattle(state, data);
  recordCurrentRound();
  draw();
}

function recordCurrentRound(): void {
  const result = state.lastResult;
  if (!result) return;
  best = recordProgress(data.balance, best, {
    clearedRound: result.outcome === 'win' ? result.round : Math.max(0, result.round - 1),
    roundName: result.roundName,
    victory: state.phase === 'victory',
  });
}

// ── 조작 ────────────────────────────────────────────────

function refOf(instanceId: string): UnitRef | null {
  const boardIndex = state.ally.findIndex((unit) => unit?.instanceId === instanceId);
  if (boardIndex >= 0) return { zone: 'board', index: boardIndex };
  const benchIndex = state.bench.findIndex((unit) => unit?.instanceId === instanceId);
  if (benchIndex >= 0) return { zone: 'bench', index: benchIndex };
  return null;
}

function apply(result: ActionResult, options: { keepSelection?: boolean } = {}): void {
  state = refresh(result.state, data);
  if (!options.keepSelection) ui.selected = null;
  // 화면을 먼저 다시 그린 뒤 토스트를 띄운다(재렌더가 토스트를 지우지 않도록).
  draw();
  if (!result.ok && result.message) toast(result.message, 'warn');
  else if (result.message) toast(result.message);
  for (const merge of result.merges) toastMerge(merge);
}

function onTap(zone: 'board' | 'bench', index: number): void {
  if (state.phase !== 'prep') return;
  const placed = zone === 'board' ? state.ally[index] : state.bench[index];

  if (ui.selected) {
    if (!placed) {
      const from = refOf(ui.selected);
      if (from) apply(moveUnit(state, data, from, { zone, index }));
      return;
    }
    if (placed.instanceId === ui.selected) {
      ui.selected = null;
      draw();
      return;
    }
    ui.selected = placed.instanceId;
    draw();
    return;
  }

  if (placed) {
    ui.selected = placed.instanceId;
    draw();
  }
}

function onDrop(inst: string, to: { zone: 'board' | 'bench'; index: number }): void {
  if (state.phase !== 'prep') return;
  const from = refOf(inst);
  if (!from) return;
  apply(moveUnit(state, data, from, to));
}

function onAction(action: string, el: HTMLElement): void {
  switch (action) {
    case 'start': {
      if (state.ally.every((unit) => unit == null)) {
        toast('진형에 유닛을 먼저 배치하세요', 'warn');
        return;
      }
      ui.selected = null;
      state = startBattle(state, data, rng);
      draw();
      break;
    }
    case 'reroll': {
      if (state.phase !== 'prep') return;
      apply(reroll(state, data, rng));
      break;
    }
    case 'shop-lock': {
      if (state.phase !== 'prep') return;
      state = toggleShopLock(state);
      draw();
      toast(state.shopLocked ? '상점 잠금 · 다음 라운드까지 유지' : '상점 잠금 해제');
      break;
    }
    case 'sell': {
      if (!ui.selected) return;
      const from = refOf(ui.selected);
      if (!from) return;
      apply(sellUnit(state, data, from));
      break;
    }
    case 'deselect': {
      ui.selected = null;
      draw();
      break;
    }
    case 'codex': {
      ui.selected = null;
      ui.codexOpen = true;
      draw();
      break;
    }
    case 'codex-close': {
      if (!ui.codexOpen) return;
      ui.codexOpen = false;
      draw();
      break;
    }
    case 'continue': {
      state = continueAfterResult(state, data, rng);
      if (state.phase === 'victory' || state.phase === 'defeat') {
        recordCurrentRound();
        persistSave(data.balance, best);
      }
      draw();
      break;
    }
    case 'event-pick': {
      if (state.phase !== 'event') return;
      const eventId = el.dataset.event;
      const choiceId = el.dataset.choice;
      if (!eventId || !choiceId) return;
      const picked = pickEvent(state, data, eventId, choiceId, rng);
      state = picked.state;
      ui.selected = null;
      draw();
      if (picked.message) toast(picked.message);
      break;
    }
    case 'restart': {
      state = restart(data, rng);
      best = loadSave(data.balance);
      ui.selected = null;
      draw();
      break;
    }
    case 'speed': {
      const speed = Number(el.dataset.speed);
      if (!Number.isFinite(speed)) return;
      ui.speed = speed;
      player?.setSpeed(speed);
      root?.querySelectorAll<HTMLElement>('[data-act="speed"]').forEach((button) => {
        button.classList.toggle('is-on', Number(button.dataset.speed) === speed);
      });
      break;
    }
    case 'skip': {
      player?.skip();
      break;
    }
    default:
      break;
  }
}

function onShop(index: number): void {
  if (state.phase !== 'prep') return;
  apply(buyUnit(state, data, index, rng));
}

function onScroll(id: string): void {
  if (state.phase !== 'scroll') return;
  const picked = pickScroll(state, data, id, rng);
  state = refresh(picked.state, data);
  ui.selected = null;
  if (picked.message) toast(picked.message);
  draw();
}

// ── 토스트 ──────────────────────────────────────────────

function toast(message: string, kind: 'info' | 'warn' = 'info'): void {
  const layer = root?.querySelector<HTMLElement>('#toast-layer');
  if (!layer || !message) return;
  const item = document.createElement('div');
  item.className = `toast${kind === 'warn' ? ' is-warn' : ''}`;
  item.textContent = message;
  layer.prepend(item);
  while (layer.childElementCount > 3) layer.lastElementChild?.remove();
  window.setTimeout(() => item.classList.add('is-out'), 1500);
  window.setTimeout(() => item.remove(), 1900);
}

function toastMerge(merge: MergeNotice): void {
  const layer = root?.querySelector<HTMLElement>('#toast-layer');
  if (!layer) return;
  const item = document.createElement('div');
  item.className = `toast is-merge${merge.awaken ? ' is-awaken' : ''}`;
  item.textContent = merge.awaken
    ? `화경 개화! ${merge.name} ★★★`
    : `${merge.name} ${'★'.repeat(merge.star)} 승급`;
  layer.prepend(item);
  window.setTimeout(() => item.classList.add('is-out'), 1900);
  window.setTimeout(() => item.remove(), 2300);
}

bindInput(root, {
  onTap,
  onDrop,
  onAction,
  onShop,
  onScroll,
});

// 키보드(Esc)로도 등급표를 닫는다.
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.codexOpen) onAction('codex-close', root as HTMLElement);
});

draw();
