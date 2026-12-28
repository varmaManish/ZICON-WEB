import type { IChartApi, ISeriesApi, MouseEventParams, SeriesType } from 'lightweight-charts';
import {
  ChartPoint,
  DEFAULT_STYLE,
  Drawing,
  DrawingStyle,
  DrawingTool,
  TOOL_POINTS,
} from './drawing.model';
import { DrawingStore } from './drawing.store';
import { DrawingsPrimitive } from './drawings.primitive';
import { distanceToSegment, fibLevels, HIT_TOLERANCE_PX, Px } from './geometry';

export interface ControllerEvents {
  toolChanged?: (t: DrawingTool) => void;
  limitReached?: () => void;
  selectionChanged?: (id: string | null) => void;
}

/**
 * Wires the DrawingStore to a lightweight-charts chart: click-to-place tools, rubber-band preview,
 * selection, endpoint dragging and Delete / Esc / Ctrl+Z shortcuts.
 */
export class DrawingController {
  tool: DrawingTool = 'CURSOR';
  style: DrawingStyle = { ...DEFAULT_STYLE };
  selectedId: string | null = null;

  private placed: ChartPoint[] = [];
  private hover: ChartPoint | null = null;
  private drag: { id: string; handle: number | 'all'; origin: ChartPoint } | null = null;
  private primitive: DrawingsPrimitive;
  private unsub: () => void;
  private onClick = (p: MouseEventParams) => this.handleClick(p);
  private onMove = (p: MouseEventParams) => this.handleMove(p);

  constructor(
    private chart: IChartApi,
    private series: ISeriesApi<SeriesType>,
    private host: HTMLElement,
    readonly store: DrawingStore,
    private events: ControllerEvents = {},
  ) {
    this.primitive = new DrawingsPrimitive(() => ({
      drawings: this.store.all,
      pending: this.pendingDrawing(),
      selectedId: this.selectedId,
    }));
    series.attachPrimitive(this.primitive);
    this.unsub = store.subscribe(() => this.primitive.redraw());
    chart.subscribeClick(this.onClick);
    chart.subscribeCrosshairMove(this.onMove);
    host.addEventListener('pointerdown', this.onDown, true);
    window.addEventListener('pointermove', this.onDragMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('keydown', this.onKey);
    // keep drawings glued to the chart while panning / zooming
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => this.primitive.redraw());
  }

  destroy() {
    this.unsub();
    this.chart.unsubscribeClick(this.onClick);
    this.chart.unsubscribeCrosshairMove(this.onMove);
    this.host.removeEventListener('pointerdown', this.onDown, true);
    window.removeEventListener('pointermove', this.onDragMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    this.series.detachPrimitive(this.primitive);
  }

  setTool(tool: DrawingTool) {
    this.tool = tool;
    this.placed = [];
    this.hover = null;
    if (tool !== 'CURSOR') this.select(null);
    this.host.style.cursor = tool === 'CURSOR' ? '' : 'crosshair';
    this.events.toolChanged?.(tool);
    this.primitive.redraw();
  }

  deleteSelected() {
    if (this.selectedId) {
      this.store.remove(this.selectedId);
      this.select(null);
    }
  }

  // ---- placing ----------------------------------------------------------
  private pendingDrawing(): Drawing | null {
    if (this.tool === 'CURSOR' || this.placed.length === 0) return null;
    const pts = this.hover ? [...this.placed, this.hover] : this.placed;
    if (pts.length < 2 && TOOL_POINTS[this.tool] > 1) return null;
    return { id: '__pending', tool: this.tool, points: pts.slice(0, TOOL_POINTS[this.tool]), style: this.style };
  }

  private handleMove(p: MouseEventParams) {
    if (this.tool === 'CURSOR' || !p.point) return;
    this.hover = this.primitive.fromPx(p.point.x, p.point.y);
    this.primitive.redraw();
  }

  private handleClick(p: MouseEventParams) {
    if (!p.point) return;
    if (this.tool === 'CURSOR') {
      this.select(this.hitTest(p.point.x, p.point.y));
      return;
    }
    const pt = this.primitive.fromPx(p.point.x, p.point.y);
    if (!pt) return;
    this.placed.push(pt);
    if (this.placed.length >= TOOL_POINTS[this.tool]) {
      const ok = this.store.add({
        id: crypto.randomUUID(),
        tool: this.tool,
        points: this.placed,
        style: { ...this.style },
      });
      if (!ok) this.events.limitReached?.();
      this.placed = [];
      this.hover = null;
      this.setTool('CURSOR'); // like TradingView: one-shot tool unless locked
      return;
    }
    this.primitive.redraw();
  }

  // ---- selection & hit testing -------------------------------------------
  private select(id: string | null) {
    if (this.selectedId === id) return;
    this.selectedId = id;
    this.events.selectionChanged?.(id);
    this.primitive.redraw();
  }

  private hitTest(x: number, y: number): string | null {
    const p: Px = { x, y };
    for (const d of [...this.store.all].reverse()) {
      if (this.distanceTo(d, p) <= HIT_TOLERANCE_PX) return d.id;
    }
    return null;
  }

  private distanceTo(d: Drawing, p: Px): number {
    const px = d.points.map((q) => this.primitive.toPx(q));
    if (d.tool === 'HORIZONTAL_LINE') return px[0] ? Math.abs(p.y - px[0].y) : Infinity;
    if (!px[0] || !px[1]) return Infinity;
    if (d.tool === 'TREND_LINE') return distanceToSegment(p, px[0], px[1]);
    // FIB: nearest level line within its x-span
    const left = Math.min(px[0].x, px[1].x);
    const right = Math.max(px[0].x, px[1].x);
    if (p.x < left - HIT_TOLERANCE_PX || p.x > right + HIT_TOLERANCE_PX) return Infinity;
    const ys = fibLevels(d.points[0], d.points[1])
      .map((l) => this.series.priceToCoordinate(l.price))
      .filter((v) => v !== null)
      .map((v) => v as number);
    return ys.length ? Math.min(...ys.map((y) => Math.abs(p.y - y))) : Infinity;
  }

  // ---- dragging (endpoints or whole drawing) -------------------------------
  private onDown = (e: PointerEvent) => {
    if (this.tool !== 'CURSOR' || !this.selectedId) return;
    const rect = this.host.getBoundingClientRect();
    const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const d = this.store.all.find((x) => x.id === this.selectedId);
    if (!d) return;
    const handles = d.points.map((q) => this.primitive.toPx(q));
    let handle: number | 'all' | null = null;
    handles.forEach((h, i) => {
      if (h && Math.hypot(h.x - p.x, h.y - p.y) <= 9) handle = i;
    });
    if (handle === null && this.distanceTo(d, p) <= HIT_TOLERANCE_PX) handle = 'all';
    const origin = this.primitive.fromPx(p.x, p.y);
    if (handle === null || !origin) return;
    this.drag = { id: d.id, handle, origin };
    this.chart.applyOptions({ handleScroll: false, handleScale: false });
    e.stopPropagation();
  };

  private onDragMove = (e: PointerEvent) => {
    if (!this.drag) return;
    const rect = this.host.getBoundingClientRect();
    const now = this.primitive.fromPx(e.clientX - rect.left, e.clientY - rect.top);
    const d = this.store.all.find((x) => x.id === this.drag!.id);
    if (!now || !d) return;
    if (this.drag.handle === 'all') {
      const dt = now.time - this.drag.origin.time;
      const dp = now.price - this.drag.origin.price;
      this.store.preview(
        d.id,
        d.points.map((q) => ({ time: q.time + dt, price: q.price + dp })),
      );
      this.drag.origin = now;
    } else {
      const pts = d.points.map((q, i) => (i === this.drag!.handle ? now : q));
      this.store.preview(d.id, pts);
    }
  };

  private onUp = () => {
    if (!this.drag) return;
    const d = this.store.all.find((x) => x.id === this.drag!.id);
    this.drag = null;
    this.chart.applyOptions({ handleScroll: true, handleScale: true });
    if (d) this.store.update(d.id, { points: d.points }); // one undo step for the whole drag
  };

  // ---- keyboard ----------------------------------------------------------
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') this.deleteSelected();
    else if (e.key === 'Escape') {
      this.placed = [];
      this.setTool('CURSOR');
      this.select(null);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.shiftKey ? this.store.redo() : this.store.undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') this.store.redo();
  };
}
