import type { GameData } from '../data';
import type { BattleEvent, BattleResult, BattleSnapshotUnit, GameState } from '../types/game';

/**
 * 전투 연출 재생기.
 * engine/battle.ts가 만든 스냅샷/이벤트를 시간축에 따라 DOM과 캔버스에 그린다.
 * 게임 판정은 하지 않는다 — 이미 끝난 전투를 "보여 주기"만 한다.
 */

export interface BattlePlayer {
  setSpeed(speed: number): void;
  skip(): void;
  destroy(): void;
}

interface PlayerOptions {
  state: GameState;
  data: GameData;
  field: HTMLElement;
  layer: HTMLElement;
  canvas: HTMLCanvasElement;
  speed: number;
  onComplete: () => void;
}

interface Vec {
  x: number;
  y: number;
}

interface Floater {
  pos: Vec;
  text: string;
  color: string;
  start: number;
  life: number;
  size: number;
}

interface Ring {
  pos: Vec;
  color: string;
  start: number;
  life: number;
  from: number;
  to: number;
}

interface Slash {
  from: Vec;
  to: Vec;
  color: string;
  start: number;
  life: number;
  wide: boolean;
}

interface Projectile {
  from: Vec;
  to: Vec;
  color: string;
  start: number;
  life: number;
}

interface NodeRefs {
  root: HTMLElement;
  hp: HTMLElement | null;
  shield: HTMLElement | null;
  energy: HTMLElement | null;
}

export function createBattlePlayer(options: PlayerOptions): BattlePlayer {
  const { state, data, field, layer, canvas } = options;
  const initial = state.battle;
  if (!initial) {
    options.onComplete();
    return { setSpeed: () => undefined, skip: () => undefined, destroy: () => undefined };
  }
  const battle: BattleResult = initial;

  const ctx = canvas.getContext('2d');
  const nodes = new Map<string, NodeRefs>();
  for (const unit of Object.values(battle.units)) {
    const root = layer.querySelector<HTMLElement>(`[data-bt="${cssEscape(unit.id)}"]`);
    if (!root) continue;
    nodes.set(unit.id, {
      root,
      hp: root.querySelector<HTMLElement>('.bt-hp'),
      shield: root.querySelector<HTMLElement>('.bt-shield'),
      energy: root.querySelector<HTMLElement>('.bt-energy'),
    });
  }

  const enemyBoard = field.querySelector<HTMLElement>('.board-enemy');
  const allyBoard = field.querySelector<HTMLElement>('.board-ally');
  const cutin = field.querySelector<HTMLElement>('#cutin');
  const cutinHanja = cutin?.querySelector<HTMLElement>('.cutin-hanja') ?? null;
  const cutinName = cutin?.querySelector<HTMLElement>('.cutin-name') ?? null;
  const cutinSub = cutin?.querySelector<HTMLElement>('.cutin-sub') ?? null;
  const log = field.parentElement?.querySelector<HTMLElement>('#combat-log') ?? null;
  const countsEl = field.parentElement?.querySelector<HTMLElement>('#combat-counts') ?? null;

  const cols = data.balance.economy.boardColumns;
  const rows = data.balance.economy.boardRows;

  const floaters: Floater[] = [];
  const rings: Ring[] = [];
  const slashes: Slash[] = [];
  const projectiles: Projectile[] = [];
  let shakeUntil = 0;

  let speed = options.speed;
  let simTime = 0;
  let lastFrame = performance.now();
  let eventCursor = 0;
  let finished = false;
  let raf = 0;

  const duration = Math.max(0.6, battle.seconds + 0.4);

  function geometry(): { toPixel(unit: BattleSnapshotUnit | { x: number; y: number }): Vec } {
    const fieldRect = field.getBoundingClientRect();
    const enemyRect = enemyBoard?.getBoundingClientRect();
    const allyRect = allyBoard?.getBoundingClientRect();
    const left = (enemyRect ?? fieldRect).left - fieldRect.left;
    const width = (enemyRect ?? fieldRect).width;
    const enemyTop = (enemyRect ?? fieldRect).top - fieldRect.top;
    const enemyHeight = (enemyRect ?? fieldRect).height;
    const allyTop = (allyRect ?? fieldRect).top - fieldRect.top;
    const allyHeight = (allyRect ?? fieldRect).height;

    return {
      toPixel(pos) {
        // y 0~4 = 적 진영(위), 4~8 = 아군 진영(아래). 칸 경계 사이도 연속으로 매핑한다.
        const clampedY = Math.min(rows * 2, Math.max(0, pos.y));
        const y =
          clampedY <= rows
            ? enemyTop + (clampedY / rows) * enemyHeight
            : allyTop + ((clampedY - rows) / rows) * allyHeight;
        const x = left + (pos.x / cols) * width;
        return { x, y };
      },
    };
  }

  let geo = geometry();

  function resize(): void {
    const rect = field.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    geo = geometry();
  }

  resize();
  const onResize = () => resize();
  window.addEventListener('resize', onResize);

  // ── 스냅샷 보간 ─────────────────────────────────────
  function snapshotAt(time: number): { units: Map<string, BattleSnapshotUnit>; positions: Map<string, Vec> } {
    const snapshots = battle.snapshots;
    let index = 0;
    while (index < snapshots.length - 1 && (snapshots[index + 1]?.t ?? 0) <= time) index += 1;
    const current = snapshots[index];
    const next = snapshots[Math.min(snapshots.length - 1, index + 1)];
    const units = new Map<string, BattleSnapshotUnit>();
    const positions = new Map<string, Vec>();
    if (!current) return { units, positions };

    const span = next && next !== current ? Math.max(0.0001, next.t - current.t) : 1;
    const frac = next && next !== current ? Math.min(1, Math.max(0, (time - current.t) / span)) : 0;

    for (const unit of current.units) {
      units.set(unit.id, unit);
      const nextUnit = next?.units.find((candidate) => candidate.id === unit.id);
      const x = nextUnit ? unit.x + (nextUnit.x - unit.x) * frac : unit.x;
      const y = nextUnit ? unit.y + (nextUnit.y - unit.y) * frac : unit.y;
      positions.set(unit.id, { x, y });
    }
    return { units, positions };
  }

  function unitPos(id: string): Vec | null {
    const { positions } = snapshotAt(simTime);
    const pos = positions.get(id);
    if (!pos) return null;
    return geo.toPixel(pos);
  }

  // ── 이벤트 → 연출 ───────────────────────────────────
  const cutinMs = Math.max(320, data.balance.combat.cutinSeconds * 1000);
  const cutinGap = Math.max(0, data.balance.combat.cutinCooldown * 1000);
  let cutinShownAt = -Infinity;
  let cutinRank = 0;
  let cutinTimer = 0;

  /** 필살 무공 붓글씨 컷인. 전투를 멈추지 않고 화면 위를 슥 지나간다. */
  function pushCutin(event: Extract<BattleEvent, { kind: 'skill' }>): void {
    const info = battle.units[event.from];
    const rank = info?.boss ? 3 : info?.star === 3 ? 2 : (info?.cost ?? 0) >= 3 ? 1 : 0;
    const tier = rank >= 2 ? 'is-grand' : rank === 1 ? 'is-sect' : 'is-small';
    const now = performance.now();

    // 컷인이 겹치면 격이 높은 쪽만 남긴다(전투 흐름을 막지 않기 위해).
    if (now - cutinShownAt < cutinGap && rank <= cutinRank) {
      if (log) appendLog(event);
      return;
    }
    cutinShownAt = now;
    cutinRank = rank;
    window.clearTimeout(cutinTimer);

    if (cutin) {
      cutin.style.setProperty('--c', event.color);
      cutin.className = `cutin ${tier}`;
      if (cutinHanja) cutinHanja.textContent = event.hanja || '武';
      if (cutinName) cutinName.textContent = event.name;
      if (cutinSub) {
        cutinSub.textContent = [
          info?.name ?? '',
          info?.star === 3 ? '화경' : '',
          info?.boss ? '보스' : '',
        ]
          .filter(Boolean)
          .join(' · ');
      }
      void cutin.offsetWidth;
      cutin.classList.add('show');
      cutinTimer = window.setTimeout(() => {
        cutin.classList.remove('show');
        cutinRank = 0;
      }, cutinMs);
    }

    appendLog(event);
  }

  function appendLog(event: Extract<BattleEvent, { kind: 'skill' }>): void {
    if (!log) return;
    const line = document.createElement('div');
    line.className = 'log-line is-skill';
    line.style.setProperty('--c', event.color);
    line.textContent = `${battle.units[event.from]?.name ?? ''} · ${event.name}`;
    log.prepend(line);
    while (log.childElementCount > 3) log.lastElementChild?.remove();
  }

  function processEvent(event: BattleEvent): void {
    const now = performance.now();
    switch (event.kind) {
      case 'attack': {
        const from = unitPos(event.from);
        const to = unitPos(event.to);
        if (!from || !to) break;
        const node = nodes.get(event.from);
        if (node) {
          // 공격할 때 상대 쪽으로 살짝 튀어 나간다(아군은 위로, 적은 아래로).
          node.root.style.setProperty('--dir', node.root.dataset.side === 'ally' ? '-1' : '1');
          flash(node.root, 'is-attack', 220);
        }
        if (event.ranged) {
          projectiles.push({ from, to, color: event.color, start: now, life: 200 });
        } else {
          slashes.push({ from, to, color: '#f4efe2', start: now, life: 150, wide: false });
        }
        break;
      }
      case 'damage': {
        const to = unitPos(event.to);
        if (!to) break;
        const color =
          event.source === 'poison'
            ? '#b18cff'
            : event.crit
              ? '#ffd76a'
              : event.source === 'skill'
                ? '#ffe6c2'
                : event.source === 'counter'
                  ? '#9fe3ff'
                  : '#ffffff';
        // 배속이 빠를수록 숫자가 쌓이므로 수명을 나눠 정리한다.
        const slot = floaters.length % 4;
        const angle = -Math.PI / 2 + (slot - 1.5) * 0.55;
        const radius = 9 + (slot % 2) * 6;
        floaters.push({
          pos: { x: to.x + Math.cos(angle) * radius, y: to.y - 8 + Math.sin(angle) * radius },
          text: `${event.crit ? '✹' : ''}${event.amount}`,
          color,
          start: now,
          life: (event.crit ? 760 : 560) / Math.max(1, speed),
          size: event.crit ? 15 : 11,
        });
        if (floaters.length > 16) floaters.splice(0, floaters.length - 16);
        const node = nodes.get(event.to);
        if (node) flash(node.root, 'is-hit');
        if (event.crit) {
          shakeUntil = now + 160;
          const node2 = nodes.get(event.to);
          if (node2) {
            rings.push({ pos: to, color: '#ffd76a', start: now, life: 240, from: 2, to: 20 });
          }
        }
        break;
      }
      case 'heal': {
        const to = unitPos(event.to);
        if (!to) break;
        floaters.push({ pos: to, text: `+${event.amount}`, color: '#7ee0b0', start: now, life: 800, size: 13 });
        break;
      }
      case 'shield': {
        const to = unitPos(event.to);
        if (!to) break;
        rings.push({ pos: to, color: '#9fc3ff', start: now, life: 420, from: 4, to: 26 });
        break;
      }
      case 'poison': {
        const to = unitPos(event.to);
        if (!to) break;
        floaters.push({ pos: { x: to.x, y: to.y + 10 }, text: `☠${event.stacks}`, color: '#b18cff', start: now, life: 700, size: 11 });
        break;
      }
      case 'stun': {
        const to = unitPos(event.to);
        if (!to) break;
        floaters.push({ pos: { x: to.x, y: to.y - 22 }, text: '기절', color: '#ffe08a', start: now, life: 700, size: 12 });
        break;
      }
      case 'evade': {
        const to = unitPos(event.to);
        if (!to) break;
        floaters.push({ pos: { x: to.x, y: to.y - 14 }, text: '회피', color: '#9fe3ff', start: now, life: 650, size: 11 });
        break;
      }
      case 'death': {
        const to = unitPos(event.to);
        const node = nodes.get(event.to);
        if (node) node.root.classList.add('is-dead');
        if (to) rings.push({ pos: to, color: event.color, start: now, life: 380, from: 6, to: 30 });
        break;
      }
      case 'skill': {
        pushCutin(event);
        const from = unitPos(event.from);
        if (from) {
          rings.push({ pos: from, color: event.color, start: now, life: 520, from: 6, to: 46 });
          shakeUntil = Math.max(shakeUntil, now + 140);
        }
        break;
      }
      case 'end': {
        break;
      }
      default:
        break;
    }
  }

  function flash(node: HTMLElement, className: string, ms = 130): void {
    node.classList.add(className);
    window.setTimeout(() => node.classList.remove(className), ms);
  }

  // ── 노드 갱신 ───────────────────────────────────────
  function updateNodes(time: number): void {
    const { units, positions } = snapshotAt(time);
    for (const [id, refs] of nodes) {
      const snapshot = units.get(id);
      const pos = positions.get(id);
      if (!snapshot || !pos) continue;
      const pixel = geo.toPixel(pos);
      refs.root.style.transform = `translate3d(${pixel.x}px, ${pixel.y}px, 0) translate(-50%, -50%)`;
      // 아래쪽(전열) 유닛이 위에 보이도록 y로 겹침 순서를 정한다.
      refs.root.style.zIndex = String(Math.round(pixel.y));
      const hpPercent = Math.max(0, Math.min(100, (snapshot.hp / snapshot.maxHp) * 100));
      if (refs.hp) refs.hp.style.width = `${hpPercent}%`;
      if (refs.shield) refs.shield.style.width = `${Math.max(0, Math.min(100, (snapshot.shield / snapshot.maxHp) * 100))}%`;
      if (refs.energy) refs.energy.style.width = `${Math.max(0, Math.min(100, (snapshot.energy / Math.max(1, snapshot.maxEnergy)) * 100))}%`;
      refs.root.classList.toggle('is-stunned', snapshot.stun);
      if (!snapshot.alive) refs.root.classList.add('is-dead');
    }

    if (countsEl) {
      let ally = 0;
      let enemy = 0;
      for (const [id, snapshot] of units) {
        if (!snapshot.alive) continue;
        if (battle.units[id]?.side === 'ally') ally += 1;
        else enemy += 1;
      }
      countsEl.textContent = `아군 ${ally} : 적 ${enemy}`;
    }
  }

  // ── 캔버스 ──────────────────────────────────────────
  function draw(now: number): void {
    if (!ctx) return;
    const rect = field.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (now < shakeUntil) {
      const power = 3;
      field.style.setProperty('--shake-x', `${(Math.random() - 0.5) * power}px`);
      field.style.setProperty('--shake-y', `${(Math.random() - 0.5) * power}px`);
    } else {
      field.style.setProperty('--shake-x', '0px');
      field.style.setProperty('--shake-y', '0px');
    }

    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const projectile = projectiles[i];
      if (!projectile) continue;
      const age = (now - projectile.start) / projectile.life;
      if (age >= 1) {
        projectiles.splice(i, 1);
        continue;
      }
      const x = projectile.from.x + (projectile.to.x - projectile.from.x) * age;
      const y = projectile.from.y + (projectile.to.y - projectile.from.y) * age;
      ctx.globalAlpha = 1 - age * 0.4;
      ctx.fillStyle = projectile.color;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    for (let i = slashes.length - 1; i >= 0; i -= 1) {
      const slash = slashes[i];
      if (!slash) continue;
      const age = (now - slash.start) / slash.life;
      if (age >= 1) {
        slashes.splice(i, 1);
        continue;
      }
      const angle = Math.atan2(slash.to.y - slash.from.y, slash.to.x - slash.from.x);
      const px = slash.from.x + (slash.to.x - slash.from.x) * 0.72;
      const py = slash.from.y + (slash.to.y - slash.from.y) * 0.72;
      const nx = Math.cos(angle + Math.PI / 2);
      const ny = Math.sin(angle + Math.PI / 2);
      ctx.globalAlpha = 1 - age;
      ctx.strokeStyle = slash.color;
      ctx.lineWidth = slash.wide ? 5 : 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px - nx * 11, py - ny * 11);
      ctx.lineTo(px + nx * 11, py + ny * 11);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const ring = rings[i];
      if (!ring) continue;
      const age = (now - ring.start) / ring.life;
      if (age >= 1) {
        rings.splice(i, 1);
        continue;
      }
      const radius = ring.from + (ring.to - ring.from) * age;
      ctx.globalAlpha = (1 - age) * 0.85;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.pos.x, ring.pos.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const floater = floaters[i];
      if (!floater) continue;
      const age = (now - floater.start) / floater.life;
      if (age >= 1) {
        floaters.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - age * age;
      ctx.fillStyle = floater.color;
      ctx.font = `800 ${floater.size}px 'Pretendard', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 4;
      ctx.fillText(floater.text, floater.pos.x, floater.pos.y - age * 26);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  // ── 메인 루프 ───────────────────────────────────────
  function frame(now: number): void {
    if (finished) return;
    const delta = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    simTime += delta * speed;

    while (
      eventCursor < battle.events.length &&
      (battle.events[eventCursor]?.t ?? Infinity) <= simTime
    ) {
      const event = battle.events[eventCursor];
      eventCursor += 1;
      if (event) processEvent(event);
    }

    updateNodes(Math.min(simTime, battle.seconds));
    draw(now);

    if (simTime >= duration) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function finish(): void {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    window.clearTimeout(finishTimer);
    updateNodes(battle.seconds);
    draw(performance.now());
    options.onComplete();
  }

  raf = requestAnimationFrame(frame);
  const finishTimer = window.setTimeout(finish, duration * 1000 + 1200);

  return {
    setSpeed(next: number) {
      speed = next;
      lastFrame = performance.now();
    },
    skip() {
      simTime = duration;
      while (eventCursor < battle.events.length) {
        const event = battle.events[eventCursor];
        eventCursor += 1;
        if (event) processEvent(event);
      }
      finish();
    },
    destroy() {
      finished = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      window.clearTimeout(cutinTimer);
      window.removeEventListener('resize', onResize);
      if (cutin) {
        cutin.classList.remove('show');
        cutin.classList.remove('is-grand', 'is-sect', 'is-small');
      }
    },
  };
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}
