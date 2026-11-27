import type { GameData } from '../data';
import { getUnit } from '../data';
import type { ActiveSynergy, GameState, PlacedUnit } from '../types/game';

/**
 * 2단계 화면 렌더러.
 * GameState 하나를 받아 전체 화면을 다시 그린다. (상태 → 화면 단방향)
 * 3단계에서는 이 파일에 배치 드래그·전투 타임라인 표시만 얹으면 된다.
 */

interface UnitVisual {
  name: string;
  glyph: string;
  color: string;
  sectName: string;
  className: string;
  cost: number;
  star: number;
  hp: number;
  atk: number;
  skillName: string;
  boss: boolean;
}

export function renderApp(root: HTMLElement, state: GameState, data: GameData): void {
  root.innerHTML = `
    <div class="app-shell">
      <div class="game-frame">
        ${renderHud(state)}
        ${renderZone('enemy', state, data)}
        <div class="versus"><span></span><b>VS</b><span></span></div>
        ${renderZone('ally', state, data)}
        ${renderSynergies(state.synergies)}
        ${renderTray(state, data)}
        ${renderShop(state, data)}
        <footer class="hint">
          <span>2단계 · 화면 뼈대</span>
          <span>3단계에서 배치·전투가 연결됩니다</span>
        </footer>
      </div>
    </div>
  `;
}

// ── 상단 바 ───────────────────────────────────────────────

function renderHud(state: GameState): string {
  const phaseLabel = state.phase === 'prep' ? '정비' : state.phase === 'combat' ? '비무' : '결과';

  return `
    <header class="hud">
      <div class="hud-item hud-round">
        <span class="hud-k">라운드</span>
        <b>${state.round}<em>/${state.totalRounds}</em></b>
      </div>
      <div class="hud-item hud-gold">
        <span class="hud-k">골드</span>
        <b><span class="ico">🪙</span>${state.gold}</b>
      </div>
      <div class="hud-item hud-lives">
        <span class="hud-k">생명</span>
        <b><span class="ico">❤</span>${state.lives}</b>
      </div>
      <div class="hud-item hud-phase" data-phase="${state.phase}">${phaseLabel}</div>
    </header>
  `;
}

// ── 진형 보드 ─────────────────────────────────────────────

function renderZone(side: 'ally' | 'enemy', state: GameState, data: GameData): string {
  const board = side === 'ally' ? state.ally : state.enemy;
  const count = board.filter((unit) => unit != null).length;
  const title = side === 'ally' ? '아군 진형' : '적 진형';
  const meta =
    side === 'ally'
      ? `${count}/${board.length}`
      : `${state.stageName} · ${count}명`;

  return `
    <section class="zone zone-${side}">
      <div class="zone-head">
        <span class="zone-title">${title}</span>
        <span class="zone-meta">${meta}</span>
      </div>
      <div class="board board-${side}">
        ${renderCells(side, board, data)}
        ${side === 'ally' && count === 0 ? emptyAllyHint() : ''}
      </div>
    </section>
  `;
}

function emptyAllyHint(): string {
  return `
    <div class="board-hint">
      <b>아군 진형이 비어 있어요</b>
      <span>3단계에서 배치가 연결됩니다</span>
    </div>
  `;
}

function renderCells(
  side: 'ally' | 'enemy',
  board: readonly (PlacedUnit | null)[],
  data: GameData,
): string {
  const { boardColumns: cols, boardRows: rows } = data.balance.economy;
  // 적은 후열(row 0)이 위, 아군은 전열(row 3)이 위로 오게 그려 두 진형이 가운데에서 만난다.
  const displayRows = side === 'enemy' ? range(rows, 'asc') : range(rows, 'desc');

  return displayRows
    .flatMap((row) =>
      range(cols, 'asc').map((col) => {
        const placed = board[row * cols + col] ?? null;
        return placed ? tileHtml(placed, side, data) : '<div class="cell cell-empty"></div>';
      }),
    )
    .join('');
}

function range(count: number, order: 'asc' | 'desc'): number[] {
  const list = Array.from({ length: count }, (_, index) => index);
  return order === 'asc' ? list : list.reverse();
}

function tileHtml(placed: PlacedUnit, side: 'ally' | 'enemy', data: GameData): string {
  const visual = visualOf(placed, data);
  const stars = '★'.repeat(visual.star);
  const classes = ['cell', 'cell-filled', `cost-${visual.cost}`, visual.boss ? 'is-boss' : '']
    .filter(Boolean)
    .join(' ');

  return `
    <div class="${classes}" data-side="${side}" style="--c:${visual.color}">
      <span class="unit-glyph">${visual.glyph}</span>
      <span class="unit-stars">${stars}</span>
      <span class="unit-name">${visual.name}</span>
    </div>
  `;
}

// ── 시너지 ────────────────────────────────────────────────

function renderSynergies(synergies: readonly ActiveSynergy[]): string {
  if (synergies.length === 0) {
    return `
      <div class="synergy-strip">
        <span class="syn-empty">시너지 없음 · 같은 문파/병종 2명부터 발동</span>
      </div>
    `;
  }

  return `
    <div class="synergy-strip">
      ${synergies
        .map((synergy) => {
          const active = synergy.level > 0;
          const progress = synergy.nextAt == null ? `${synergy.count}` : `${synergy.count}/${synergy.nextAt}`;
          return `
            <span class="syn ${active ? 'is-active' : ''}" style="--c:${synergy.color}" title="${synergy.name} 시너지">
              <b>${synergy.name}</b>
              <em>${progress}</em>
            </span>
          `;
        })
        .join('')}
    </div>
  `;
}

// ── 대기석 ────────────────────────────────────────────────

function renderTray(state: GameState, data: GameData): string {
  const slots = state.bench
    .map((placed) => {
      if (!placed) return '<div class="bench-slot bench-empty"><span>＋</span></div>';
      const visual = visualOf(placed, data);
      return `
        <div class="bench-slot bench-filled cost-${visual.cost}" style="--c:${visual.color}">
          <span class="bench-glyph">${visual.glyph}</span>
          <span class="bench-name">${visual.name}</span>
          <span class="bench-stars">${'★'.repeat(visual.star)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <section class="tray">
      <div class="tray-head">
        <span>대기석</span>
        <span class="zone-meta">${state.bench.filter(Boolean).length}/${state.bench.length}</span>
      </div>
      <div class="bench">${slots}</div>
    </section>
  `;
}

// ── 상점 ──────────────────────────────────────────────────

function renderShop(state: GameState, data: GameData): string {
  const rerollCost = data.balance.economy.rerollCost;

  const cards = state.shop
    .map((slot) => {
      if (!slot.unitId || slot.sold) return '<div class="shop-card shop-sold">영입됨</div>';
      const unit = getUnit(data, slot.unitId);
      const sect = data.synergies.sects.find((item) => item.id === unit.sect);
      const cls = data.synergies.classes.find((item) => item.id === unit.classId);

      return `
        <button class="shop-card cost-${unit.cost}" type="button" style="--c:${sect?.color ?? '#888'}"
          aria-label="${unit.name}, ${unit.cost}코스트, ${sect?.name ?? ''} ${cls?.name ?? ''}, ${unit.skill.name}">
          <span class="card-cost">${unit.cost}</span>
          <span class="card-glyph" style="--sc:${sect?.color ?? '#888'}">${unit.glyph}</span>
          <span class="card-name">${unit.name}</span>
          <span class="card-tags">
            <em style="--tc:${sect?.color ?? '#888'}">${sect?.name ?? ''}</em>
            <em style="--tc:${cls?.color ?? '#888'}">${cls?.name ?? ''}</em>
          </span>
          <span class="card-stat">HP ${unit.stats.hp} · 공 ${unit.stats.atk}</span>
        </button>
      `;
    })
    .join('');

  return `
    <section class="shop">
      <div class="shop-head">
        <span>상점</span>
        <button class="reroll" type="button" disabled title="3단계에서 연결됩니다">
          리롤 <em>${rerollCost}</em>🪙
        </button>
      </div>
      <div class="shop-grid">${cards}</div>
    </section>
  `;
}

// ── 유닛 표시 정보 ────────────────────────────────────────

function visualOf(placed: PlacedUnit, data: GameData): UnitVisual {
  if (placed.unitId.startsWith('boss:')) {
    const bossId = placed.unitId.slice('boss:'.length);
    const boss = data.stages.bosses.find((item) => item.id === bossId);
    if (boss) {
      return {
        name: boss.name,
        glyph: boss.glyph,
        color: boss.color,
        sectName: '보스',
        className: boss.title,
        cost: 0,
        star: placed.star,
        hp: boss.stats.hp,
        atk: boss.stats.atk,
        skillName: boss.skill.name,
        boss: true,
      };
    }
  }

  const unit = getUnit(data, placed.unitId);
  const sect = data.synergies.sects.find((item) => item.id === unit.sect);
  const cls = data.synergies.classes.find((item) => item.id === unit.classId);

  return {
    name: unit.name,
    glyph: unit.glyph,
    color: sect?.color ?? '#a9a9a9',
    sectName: sect?.name ?? '',
    className: cls?.name ?? '',
    cost: unit.cost,
    star: placed.star,
    hp: unit.stats.hp,
    atk: unit.stats.atk,
    skillName: unit.skill.name,
    boss: false,
  };
}
