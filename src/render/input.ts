export interface InputHandlers {
  onTap(zone: 'board' | 'bench', index: number): void;
  onDrop(inst: string, to: { zone: 'board' | 'bench'; index: number }): void;
  onAction(action: string, el: HTMLElement): void;
  onShop(index: number): void;
  onScroll(id: string): void;
}

/**
 * Pointer Events 하나로 터치·마우스를 같이 처리한다.
 * - 탭: 유닛 선택 / 빈 칸 이동
 * - 드래그(8px 이상): 유닛을 다른 칸·대기석으로 이동
 */
export function bindInput(root: HTMLElement, handlers: InputHandlers): () => void {
  let dragStart: { inst: string; x: number; y: number } | null = null;
  let dragActive = false;
  let ghost: HTMLElement | null = null;
  let tapTarget: { zone: 'board' | 'bench'; index: number } | null = null;

  const zoneOf = (el: HTMLElement | null): { zone: 'board' | 'bench'; index: number } | null => {
    if (!el) return null;
    const holder = el.closest<HTMLElement>('[data-zone]');
    if (!holder) return null;
    const zone = holder.dataset.zone === 'bench' ? 'bench' : 'board';
    const raw = zone === 'bench' ? holder.dataset.bench : holder.dataset.cell;
    const index = Number(raw);
    if (!Number.isFinite(index)) return null;
    return { zone, index };
  };

  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const instEl = target.closest<HTMLElement>('[data-inst]');
    tapTarget = zoneOf(instEl ?? target);

    if (instEl?.dataset.inst) {
      dragStart = { inst: instEl.dataset.inst, x: event.clientX, y: event.clientY };
      dragActive = false;
    } else {
      dragStart = null;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!dragStart) return;
    if (!dragActive) {
      const distance = Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y);
      if (distance < 8) return;
      dragActive = true;
      const source = root.querySelector<HTMLElement>(`[data-inst="${cssEscape(dragStart.inst)}"]`);
      if (source) {
        ghost = source.cloneNode(true) as HTMLElement;
        ghost.className = `${source.className} drag-ghost`;
        ghost.removeAttribute('data-inst');
        ghost.style.width = `${source.getBoundingClientRect().width}px`;
        ghost.style.height = `${source.getBoundingClientRect().height}px`;
        document.body.appendChild(ghost);
      }
    }
    if (ghost) {
      ghost.style.left = `${event.clientX}px`;
      ghost.style.top = `${event.clientY}px`;
    }
    event.preventDefault();
  };

  const onPointerUp = (event: PointerEvent) => {
    const start = dragStart;
    const active = dragActive;
    dragStart = null;
    dragActive = false;
    if (ghost) {
      ghost.remove();
      ghost = null;
    }
    if (!start) {
      if (tapTarget) {
        const target = tapTarget;
        tapTarget = null;
        handlers.onTap(target.zone, target.index);
      }
      return;
    }

    if (active) {
      const under = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
      const target = zoneOf(under);
      if (target) handlers.onDrop(start.inst, target);
    } else if (tapTarget) {
      const target = tapTarget;
      tapTarget = null;
      handlers.onTap(target.zone, target.index);
    }
    tapTarget = null;
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-act]');
    if (actionEl?.dataset.act) {
      handlers.onAction(actionEl.dataset.act, actionEl);
      return;
    }
    const shopEl = target.closest<HTMLElement>('[data-shop]');
    if (shopEl?.dataset.shop) {
      handlers.onShop(Number(shopEl.dataset.shop));
      return;
    }
    const scrollEl = target.closest<HTMLElement>('[data-scroll]');
    if (scrollEl?.dataset.scroll) {
      handlers.onScroll(scrollEl.dataset.scroll);
    }
  };

  root.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  root.addEventListener('click', onClick);

  return () => {
    root.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    root.removeEventListener('click', onClick);
  };
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}
