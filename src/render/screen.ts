import type { GameData } from '../data';
import { getUnit } from '../data';
import { shopHints } from '../engine/hints';
import { buildCodex, CODEX_MERGE_RULE, type CodexEntry } from '../engine/codex';
import { interestFor } from '../engine/economy';
import { choiceCost } from '../engine/event';
import type {
  ActiveScroll,
  ClassId,
  FormationInfo,
  GameState,
  PlacedUnit,
  SaveData,
  SectId,
  UnitStar,
} from '../types/game';

/**
 * 상태 → 화면. 게임 규칙 판정은 하지 않고 표시만 한다.
 * 상태가 바뀌면 전체를 다시 그린다. (전투 연출만 battle-player가 DOM을 직접 갱신)
 */

export interface UiState {
  selected: string | null;
  speed: number;
  /** 협객 등급표 모달 열림 여부 */
  codexOpen: boolean;
}

interface UnitVisual {
  name: string;
  glyph: string;
  sprite: string;
  color: string;
  sectName: string;
  className: string;
  classId?: ClassId;
  sect?: SectId;
  cost: number;
  star: UnitStar;
  skillName: string;
  boss: boolean;
  awaken: boolean;
  hanja: string;
}

/** 병종 배지에 쓰는 한 글자 */
const CLASS_MARK: Record<ClassId, string> = {
  guard: '護',
  swordsman: '劍',
  assassin: '暗',
  taoist: '道',
};

export function renderScreen(
  root: HTMLElement,
  state: GameState,
  data: GameData,
  ui: UiState,
  best: SaveData,
): void {
  root.innerHTML = `
    <div class="app-shell">
      <div class="game-frame phase-${state.phase}">
        ${renderHud(state, data)}
        <div class="field" id="field">
          ${renderZone('enemy', state, data, ui)}
          <div class="versus"><span></span><b>VS</b><span></span></div>
          ${renderZone('ally', state, data, ui)}
          ${state.phase === 'combat' && state.battle ? renderBattleLayer(state) : ''}
          <canvas class="fx-canvas" id="fx-canvas"></canvas>
          <div class="cutin" id="cutin" aria-hidden="true">
            <i class="cutin-beam"></i>
            <i class="cutin-ink"></i>
            <span class="cutin-hanja"></span>
            <span class="cutin-stack">
              <span class="cutin-name"></span>
              <span class="cutin-sub"></span>
            </span>
          </div>
        </div>
        ${renderSynergies(state)}
        ${renderBuffs(state)}
        ${renderTray(state, data, ui)}
        ${ui.selected && state.phase === 'prep' ? renderActionBar(state, data, ui) : ''}
        ${state.phase === 'combat' ? renderCombatPanel(state, ui, data) : renderShop(state, data)}
        ${renderBottomBar(state)}
        ${renderOverlay(state, data, best)}
        ${ui.codexOpen ? renderCodex(data) : ''}
        <div class="toast-layer" id="toast-layer"></div>
      </div>
    </div>
  `;
}

// ── 상단 바 ───────────────────────────────────────────────

const PHASE_LABEL: Record<GameState['phase'], string> = {
  prep: '정비',
  combat: '비무',
  result: '결과',
  scroll: '비급서',
  event: '기연',
  victory: '승리',
  defeat: '패배',
};

function renderHud(state: GameState, data: GameData): string {
  const economy = data.balance.economy;
  const interest = interestFor(state.gold, economy);
  const capped = interest >= economy.maxInterest;
  return `
    <header class="hud">
      <div class="hud-item hud-round">
        <span class="hud-k">라운드</span>
        <b>${state.round}<em>/${state.totalRounds}</em></b>
      </div>
      <div class="hud-item hud-gold">
        <span class="hud-k">골드</span>
        <b><span class="ico">🪙</span><span id="gold-value">${state.gold}</span></b>
        <span class="hud-interest${capped ? ' is-max' : ''}" id="interest-value" title="다음 라운드 이자">
          이자 +${interest}${capped ? ' <em>최대</em>' : ''}
        </span>
      </div>
      <div class="hud-item hud-lives">
        <span class="hud-k">생명</span>
        <b><span class="ico">❤</span>${state.lives}</b>
      </div>
      <div class="hud-item hud-phase" data-phase="${state.phase}">${PHASE_LABEL[state.phase]}</div>
    </header>
  `;
}

/** 치비 도트 스프라이트 + 병종 배지(보스는 왕관). */
function unitArt(visual: UnitVisual, mirror = false): string {
  const cls = visual.classId ? ` cls-${visual.classId}` : '';
  const badge = visual.classId
    ? `<i class="cls-badge" data-cls="${visual.classId}" title="${visual.className}">${CLASS_MARK[visual.classId]}</i>`
    : '';
  const crown = visual.boss ? '<i class="boss-crown" aria-hidden="true">♛</i>' : '';
  const img = visual.sprite
    ? `<img class="sp${mirror ? ' is-mirror' : ''}" src="${visual.sprite}" alt="" draggable="false" decoding="async" />`
    : `<span class="sp-fallback">${visual.glyph}</span>`;
  return `<span class="unit-art${cls}${visual.boss ? ' is-bossart' : ''}">${img}${badge}${crown}</span>`;
}

// ── 진형 ──────────────────────────────────────────────────

function renderZone(
  side: 'ally' | 'enemy',
  state: GameState,
  data: GameData,
  ui: UiState,
): string {
  const board = side === 'ally' ? state.ally : state.enemy;
  const count = board.filter((unit) => unit != null).length;
  const title = side === 'ally' ? '아군 진형' : '적 진형';
  const awaken = board.filter((unit) => unit?.star === 3).length;
  const meta =
    side === 'ally'
      ? `출전 ${count}/${state.level}${awaken > 0 ? ` · 화경 ${awaken}` : ''}`
      : `${state.stageName} · ${count}명`;
  const interactive = side === 'ally' && state.phase === 'prep';

  return `
    <section class="zone zone-${side}">
      <div class="zone-head">
        <span class="zone-title">${title}</span>
        <span class="zone-meta">${meta}</span>
      </div>
      <div class="board board-${side}">
        ${renderCells(side, board, data, ui, interactive, state.phase === 'combat')}
        ${side === 'ally' && count === 0 && state.phase === 'prep' ? emptyAllyHint() : ''}
      </div>
    </section>
  `;
}

function emptyAllyHint(): string {
  return `
    <div class="board-hint">
      <b>대기석 유닛을 진형으로 옮기세요</b>
      <span>탭해서 선택 · 빈 칸 탭 또는 드래그</span>
    </div>
  `;
}

function renderCells(
  side: 'ally' | 'enemy',
  board: readonly (PlacedUnit | null)[],
  data: GameData,
  ui: UiState,
  interactive: boolean,
  inBattle: boolean,
): string {
  const { boardColumns: cols, boardRows: rows } = data.balance.economy;
  // 적은 후열(row 0)이 위, 아군은 전열(row 3)이 위로 와서 두 진형이 가운데에서 만난다.
  const displayRows = side === 'enemy' ? range(rows, 'asc') : range(rows, 'desc');

  return displayRows
    .flatMap((row) =>
      range(cols, 'asc').map((col) => {
        const index = row * cols + col;
        const placed = board[index] ?? null;
        const attrs = `data-zone="board" data-cell="${index}" data-side="${side}" data-col="${col}" data-row="${row}"`;
        if (inBattle) return `<div class="cell cell-empty" ${attrs}></div>`;
        if (!placed) {
          return `<div class="cell cell-empty${interactive ? ' is-tappable' : ''}" ${attrs}></div>`;
        }
        return renderTile(placed, data, ui, attrs, interactive);
      }),
    )
    .join('');
}

function renderTile(
  placed: PlacedUnit,
  data: GameData,
  ui: UiState,
  attrs: string,
  interactive: boolean,
): string {
  const visual = visualOf(placed, data);
  const classes = [
    'cell',
    'cell-filled',
    `cost-${visual.cost}`,
    visual.boss ? 'is-boss' : '',
    visual.awaken ? 'is-awaken' : '',
    ui.selected === placed.instanceId ? 'is-selected' : '',
    interactive ? 'is-tappable' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div class="${classes}" ${attrs} data-inst="${placed.instanceId}"
      style="--c:${visual.color}" aria-label="${visual.name} ${visual.star}성">
      ${unitArt(visual, attrs.includes('data-side="enemy"'))}
      <span class="unit-stars">${'★'.repeat(visual.star)}</span>
      <span class="unit-name">${visual.name}</span>
      ${visual.awaken ? '<span class="awaken-mark">化</span>' : ''}
    </div>
  `;
}

function range(count: number, order: 'asc' | 'desc'): number[] {
  const list = Array.from({ length: count }, (_, index) => index);
  return order === 'asc' ? list : list.reverse();
}

// ── 시너지 ────────────────────────────────────────────────

function renderSynergies(state: GameState): string {
  if (state.synergies.length === 0) {
    return `
      <div class="synergy-strip">
        <span class="syn-empty">시너지 없음 · 같은 문파/병종 2명부터 발동</span>
      </div>
    `;
  }

  return `
    <div class="synergy-strip">
      ${state.synergies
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

function renderBuffs(state: GameState): string {
  const parts: string[] = [];
  for (const formation of state.formations) {
    parts.push(`
      <span class="buff f-formation" style="--c:${formation.color}" title="${formation.description}">
        <i>陣</i>${formation.name}
      </span>
    `);
  }
  for (const scroll of state.scrolls) {
    parts.push(`
      <span class="buff f-scroll" style="--c:${scroll.color}" title="${scroll.description}">
        <i>書</i>${scroll.name}
      </span>
    `);
  }
  if (state.boons.roundsLeft > 0) {
    const boon: string[] = [];
    if (state.boons.attackPercent > 0) boon.push(`공격력 +${Math.round(state.boons.attackPercent * 100)}%`);
    if (state.boons.hpPercent > 0) boon.push(`체력 +${Math.round(state.boons.hpPercent * 100)}%`);
    if (boon.length > 0) {
      parts.push(`
        <span class="buff f-boon" title="무림 기연으로 받은 이번 라운드 버프">
          <i>緣</i>${boon.join(' · ')}
        </span>
      `);
    }
  }

  if (parts.length === 0) {
    return `<div class="buff-strip"><span class="syn-empty">진법·비급서 없음 · 배치 모양과 3라운드 보상으로 얻습니다</span></div>`;
  }
  return `<div class="buff-strip">${parts.join('')}</div>`;
}

// ── 대기석 ────────────────────────────────────────────────

function renderTray(state: GameState, data: GameData, ui: UiState): string {
  const slots = state.bench
    .map((placed, index) => {
      const attrs = `data-zone="bench" data-bench="${index}"`;
      if (!placed) {
        return `<div class="bench-slot bench-empty is-tappable" ${attrs}><span>＋</span></div>`;
      }
      const visual = visualOf(placed, data);
      const classes = [
        'bench-slot',
        'bench-filled',
        `cost-${visual.cost}`,
        visual.awaken ? 'is-awaken' : '',
        ui.selected === placed.instanceId ? 'is-selected' : '',
        'is-tappable',
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <div class="${classes}" ${attrs} data-inst="${placed.instanceId}" style="--c:${visual.color}">
          ${unitArt(visual)}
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

// ── 선택 액션 바 ──────────────────────────────────────────

function renderActionBar(state: GameState, data: GameData, ui: UiState): string {
  const entry = state.ally
    .filter((unit): unit is PlacedUnit => unit != null)
    .concat(state.bench.filter((unit): unit is PlacedUnit => unit != null))
    .find((unit) => unit.instanceId === ui.selected);
  if (!entry) return '';
  const visual = visualOf(entry, data);
  const unit = data.unitById.get(entry.unitId);
  const price = unit ? unit.cost * (data.balance.economy.sellMultipliers[entry.star - 1] ?? 1) : 0;

  return `
    <div class="action-bar">
      <span class="action-name" style="--c:${visual.color}">
        ${unitArt(visual)} ${visual.name} <em>${'★'.repeat(visual.star)}</em>
      </span>
      <button class="action-btn sell" type="button" data-act="sell">판매 +${price}🪙</button>
      <button class="action-btn close" type="button" data-act="deselect" aria-label="선택 해제">✕</button>
    </div>
  `;
}

// ── 상점 ──────────────────────────────────────────────────

function renderShop(state: GameState, data: GameData): string {
  const rerollCost = data.balance.economy.rerollCost;
  const affordable = state.gold >= rerollCost;
  const hints = shopHints(state);

  const cards = state.shop
    .map((slot, index) => {
      if (!slot.unitId || slot.sold) {
        return `<div class="shop-card shop-sold">영입됨</div>`;
      }
      const unit = getUnit(data, slot.unitId);
      const sect = data.synergies.sects.find((item) => item.id === unit.sect);
      const cls = data.synergies.classes.find((item) => item.id === unit.classId);
      const locked = state.gold < unit.cost;
      const hint = hints[index];
      const mergeReady = hint?.mergeReady ?? false;
      const owned = hint?.owned ?? 0;

      return `
        <button class="shop-card cost-${unit.cost}${locked ? ' is-locked' : ''}${mergeReady ? ' is-merge' : ''}" type="button"
          data-shop="${index}" style="--c:${sect?.color ?? '#888'}"
          aria-label="${unit.name}, ${unit.cost}코스트, ${sect?.name ?? ''} ${cls?.name ?? ''}, ${unit.skill.name}${
            mergeReady ? ', 사면 바로 승급' : owned > 0 ? `, ${owned}명 보유` : ''
          }">
          <span class="card-cost">${unit.cost}🪙</span>
          ${mergeReady ? '<span class="card-merge">합체 가능!</span>' : owned > 0 ? `<span class="card-owned">보유 ${owned}</span>` : ''}
          ${unitArt({
            name: unit.name,
            glyph: unit.glyph,
            sprite: unit.sprite,
            color: sect?.color ?? '#888',
            sectName: sect?.name ?? '',
            className: cls?.name ?? '',
            classId: unit.classId,
            sect: unit.sect,
            cost: unit.cost,
            star: 1,
            skillName: unit.skill.name,
            boss: false,
            awaken: false,
            hanja: unit.hanja,
          })}
          <span class="card-name">${unit.name}</span>
          <span class="card-tags">
            <em style="--tc:${sect?.color ?? '#888'}">${sect?.name ?? ''}</em>
            <em style="--tc:${cls?.color ?? '#888'}">${cls?.name ?? ''}</em>
          </span>
          <span class="card-skill">${unit.skill.name}</span>
        </button>
      `;
    })
    .join('');

  return `
    <section class="shop">
      <div class="shop-head">
        <span class="shop-title">상점${state.shopLocked ? '<em class="lock-note">다음 라운드 유지</em>' : ''}</span>
        <span class="shop-tools">
          <button class="lock-btn${state.shopLocked ? ' is-on' : ''}" type="button" data-act="shop-lock"
            aria-pressed="${state.shopLocked ? 'true' : 'false'}"
            title="${state.shopLocked ? '잠금 해제' : '잠그면 다음 라운드에도 이 상점이 유지됩니다'}">
            ${state.shopLocked ? '🔒 잠금됨' : '🔓 잠금'}
          </button>
          <button class="codex-btn" type="button" data-act="codex" title="${CODEX_MERGE_RULE}">등급표</button>
          <button class="reroll${affordable ? '' : ' is-disabled'}" type="button" data-act="reroll">
            리롤 <em>${rerollCost}</em>🪙
          </button>
        </span>
      </div>
      <div class="shop-grid">${cards}</div>
    </section>
  `;
}

// ── 협객 등급표 ───────────────────────────────────────────

function renderCodex(data: GameData): string {
  const sections = buildCodex(data);
  const total = sections.reduce((sum, section) => sum + section.entries.length, 0);

  return `
    <div class="overlay codex-overlay" role="dialog" aria-modal="true" aria-label="협객 등급표">
      <div class="codex-backdrop" data-act="codex-close"></div>
      <div class="panel codex-panel">
        <div class="codex-head">
          <span class="codex-title">협객 등급표<em>${total}종</em></span>
          <button class="codex-close" type="button" data-act="codex-close" aria-label="등급표 닫기">✕</button>
        </div>
        <p class="codex-rule">${CODEX_MERGE_RULE}</p>
        <div class="codex-scroll">
          ${sections
            .map(
              (section) => `
            <div class="codex-section" data-cost="${section.cost}">
              <div class="codex-section-head">
                <b>${section.title}</b><span>${section.entries.length}종</span>
              </div>
              ${section.entries.map((entry) => renderCodexRow(entry)).join('')}
            </div>
          `,
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderCodexRow(entry: CodexEntry): string {
  return `
    <div class="codex-row" data-unit="${entry.id}" style="--c:${entry.sectColor}">
      ${unitArt({
        name: entry.name,
        glyph: entry.glyph,
        sprite: entry.sprite,
        color: entry.sectColor,
        sectName: entry.sectName,
        className: entry.className,
        classId: entry.classId,
        sect: entry.sect,
        cost: entry.cost,
        star: 3,
        skillName: entry.skillName,
        boss: false,
        awaken: false,
        hanja: entry.hanja,
      })}
      <span class="codex-body">
        <span class="codex-name">
          <b>${entry.name}</b><em>${entry.hanja}</em>
          <i class="codex-cost">${entry.cost}🪙</i>
        </span>
        <span class="codex-meta">
          <em style="--tc:${entry.sectColor}">${entry.sectName}</em>
          <em style="--tc:${entry.classColor}">${entry.className}</em>
          <span>${entry.role}</span>
        </span>
        <span class="codex-stats">
          ${entry.stats
            .map(
              (stat) => `
            <span class="codex-stat${stat.star === 3 ? ' is-awaken' : ''}">
              <i>★${stat.star}${stat.star === 3 ? ' 화경' : ''}</i>
              <b>HP ${stat.hp}</b><b>공 ${stat.atk}</b>
            </span>
          `,
            )
            .join('')}
        </span>
        <span class="codex-gear">방어 ${entry.armor} · 사거리 ${entry.range}</span>
        <span class="codex-skill"><i>무공</i>${entry.skillName} · ${entry.skillDesc}</span>
        ${entry.awakenName ? `<span class="codex-awaken"><i>化</i>${entry.awakenName} · ${entry.awakenDesc}</span>` : ''}
      </span>
    </div>
  `;
}

// ── 전투 패널 ─────────────────────────────────────────────

function renderCombatPanel(state: GameState, ui: UiState, data: GameData): string {
  const speeds = data.balance.combat.speedOptions;
  const allyCount = state.ally.filter(Boolean).length;
  const enemyCount = state.enemy.filter(Boolean).length;

  return `
    <section class="shop combat-panel">
      <div class="shop-head">
        <span>비무 중 · <b id="combat-counts">아군 ${allyCount} : 적 ${enemyCount}</b></span>
        <span class="speed-group">
          ${speeds
            .map(
              (speed) => `
              <button class="speed-btn${ui.speed === speed ? ' is-on' : ''}" type="button"
                data-act="speed" data-speed="${speed}">×${speed}</button>
            `,
            )
            .join('')}
          <button class="speed-btn" type="button" data-act="skip">끝까지</button>
        </span>
      </div>
      <div class="combat-log" id="combat-log"></div>
    </section>
  `;
}

// ── 하단 ──────────────────────────────────────────────────

function renderBottomBar(state: GameState): string {
  if (state.phase === 'combat') {
    return `
      <div class="start-bar">
        <span class="start-hint">${state.stageName}</span>
        <span class="start-hint muted">전투는 자동으로 진행됩니다</span>
      </div>
    `;
  }
  const allies = state.ally.filter(Boolean).length;
  const disabled = allies === 0 || state.phase !== 'prep';
  return `
    <div class="start-bar">
      <button class="start-btn" type="button" data-act="start" ${disabled ? 'disabled' : ''}>
        비무 시작
        <em>${state.stageName}</em>
      </button>
      <span class="start-hint muted">${allies}/${state.level} 출전</span>
    </div>
  `;
}

// ── 오버레이 ──────────────────────────────────────────────

function renderOverlay(state: GameState, data: GameData, best: SaveData): string {
  if (state.phase === 'event' && state.eventOffer) {
    return renderEventOffer(state, state.eventOffer);
  }

  if (state.phase === 'result' && state.lastResult) {
    const result = state.lastResult;
    const title = result.outcome === 'win' ? '승리' : result.outcome === 'draw' ? '무승부' : '패배';
    return `
      <div class="overlay">
        <div class="panel result-panel is-${result.outcome}">
          <span class="panel-kicker">${result.round}라운드 · ${result.roundName}</span>
          <h2 class="result-title">${title}</h2>
          ${result.goldGained > 0 ? `<div class="reward-row"><i>🪙</i> +${result.goldGained} 골드 <em>보상 + 이자 ${result.interest}</em></div>` : ''}
          ${result.livesLost > 0 ? `<div class="reward-row is-danger"><i>❤</i> 생명 -${result.livesLost} <em>남은 생명 ${state.lives}</em></div>` : ''}
          ${result.outcome === 'win' && result.finalRound ? `<p class="panel-note">천마를 꺾었습니다. 무림의 정점!</p>` : ''}
          <button class="primary-btn" type="button" data-act="continue">계속</button>
        </div>
      </div>
    `;
  }

  if (state.phase === 'scroll' && state.scrollOffer) {
    return `
      <div class="overlay">
        <div class="panel scroll-panel">
          <span class="panel-kicker">${state.round}라운드 클리어</span>
          <h2 class="result-title">비급서 · 三택일</h2>
          <p class="panel-note">한 장만 고를 수 있습니다. 빌드 방향을 정하세요.</p>
          <div class="scroll-list">
            ${state.scrollOffer
              .map(
                (scroll) => `
                <button class="scroll-card" type="button" data-scroll="${scroll.id}" style="--c:${scroll.color}">
                  <span class="scroll-mark">書</span>
                  <span class="scroll-body">
                    <span class="scroll-name">${scroll.name}<em>${scroll.hanja}</em><b>${scroll.tag}</b></span>
                    <span class="scroll-desc">${scroll.description}</span>
                  </span>
                </button>
              `,
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (state.phase === 'victory' || state.phase === 'defeat') {
    const victory = state.phase === 'victory';
    return `
      <div class="overlay">
        <div class="panel end-panel is-${victory ? 'victory' : 'defeat'}">
          <span class="panel-kicker">${victory ? '10라운드 · 최종보스 천마' : `${state.round}라운드 · ${state.stageName}`}</span>
          <h2 class="result-title">${victory ? '무림의 정점' : '무림에 지다'}</h2>
          <p class="panel-note">${victory ? '천마를 꺾고 무림을 구했습니다.' : '생명이 다했습니다. 다시 도전해 보세요.'}</p>
          <div class="record-box">
            <div><span>최고 기록</span><b>${
              best.bestRound > 0
                ? `${best.bestRound}라운드${best.bestRoundName ? ` · ${best.bestRoundName}` : ''}`
                : '기록 없음'
            }</b></div>
            <div><span>클리어</span><b>${best.victories}회</b></div>
          </div>
          <button class="primary-btn" type="button" data-act="restart">다시 시작</button>
        </div>
      </div>
    `;
  }

  void data;
  return '';
}

// ── 무림 기연 ─────────────────────────────────────────────

function renderEventOffer(state: GameState, event: GameState['eventOffer']): string {
  if (!event) return '';
  return `
    <div class="overlay event-overlay">
      <div class="panel event-panel" style="--c:${event.color}">
        <span class="panel-kicker">${state.round}라운드 클리어 · 무림 기연</span>
        <h2 class="result-title event-title">${event.name}</h2>
        <span class="event-hanja">${event.hanja}</span>
        <p class="panel-note event-desc">${event.description}</p>
        <div class="event-choices">
          ${event.choices
            .map((choice) => {
              const cost = choiceCost(choice.effects);
              const poor = state.gold + cost < 0;
              return `
                <button class="event-choice${poor ? ' is-poor' : ''}" type="button"
                  data-act="event-pick" data-event="${event.id}" data-choice="${choice.id}"
                  ${poor ? 'disabled' : ''}>
                  <span class="event-choice-label">${choice.label}</span>
                  <span class="event-choice-hint">${choice.hint}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <p class="event-foot">한 가지만 고를 수 있습니다 · 남은 생명 ${state.lives} · 보유 골드 ${state.gold}</p>
      </div>
    </div>
  `;
}

// ── 전투 레이어 ───────────────────────────────────────────

function renderBattleLayer(state: GameState): string {
  const battle = state.battle;
  if (!battle) return '';
  const nodes = Object.values(battle.units)
    .map(
      (unit) => `
      <div class="bt-unit${unit.boss ? ' is-boss' : ''}${unit.star === 3 ? ' is-awaken' : ''}"
        data-bt="${unit.id}" data-side="${unit.side}" data-star="${unit.star}" style="--c:${unit.color}">
        ${unitArt(
          {
            name: unit.name,
            glyph: unit.glyph,
            sprite: unit.sprite,
            color: unit.color,
            sectName: '',
            className: '',
            classId: unit.classId,
            sect: unit.sect,
            cost: 0,
            star: unit.star,
            skillName: '',
            boss: unit.boss,
            awaken: unit.star === 3,
            hanja: '',
          },
          unit.side === 'enemy',
        )}
        <span class="bt-stars">${'★'.repeat(unit.star)}</span>
        <div class="bt-bars">
          <i class="bt-hp"></i>
          <i class="bt-shield"></i>
          <i class="bt-energy"></i>
        </div>
        <span class="bt-name">${unit.name}</span>
      </div>
    `,
    )
    .join('');
  return `<div class="battle-layer" id="battle-layer">${nodes}</div>`;
}

// ── 유닛 표시 정보 ────────────────────────────────────────

export function visualOf(placed: PlacedUnit, data: GameData): UnitVisual {
  if (placed.unitId.startsWith('boss:')) {
    const bossId = placed.unitId.slice('boss:'.length);
    const boss = data.stages.bosses.find((item) => item.id === bossId);
    if (boss) {
      return {
        name: boss.name,
        glyph: boss.glyph,
        sprite: boss.sprite,
        color: boss.color,
        sectName: '보스',
        className: boss.title,
        cost: 0,
        star: placed.star,
        skillName: boss.skill.name,
        boss: true,
        awaken: false,
        hanja: boss.hanja,
        sect: 'magyo',
        classId: 'taoist',
      };
    }
  }

  const unit = getUnit(data, placed.unitId);
  const sect = data.synergies.sects.find((item) => item.id === unit.sect);
  const cls = data.synergies.classes.find((item) => item.id === unit.classId);

  return {
    name: unit.name,
    glyph: unit.glyph,
    sprite: unit.sprite,
    color: sect?.color ?? '#a9a9a9',
    sectName: sect?.name ?? '',
    className: cls?.name ?? '',
    cost: unit.cost,
    star: placed.star,
    skillName: unit.skill.name,
    boss: false,
    awaken: placed.star === 3,
    hanja: unit.hanja,
    sect: unit.sect,
    classId: unit.classId,
  };
}

export function formationNames(formations: readonly FormationInfo[]): string {
  return formations.map((formation) => formation.name).join(' · ');
}

export function scrollNames(scrolls: readonly ActiveScroll[]): string {
  return scrolls.map((scroll) => scroll.name).join(' · ');
}
