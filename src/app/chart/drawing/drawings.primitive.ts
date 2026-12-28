import type {
  IChartApi,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import { ChartPoint, Drawing } from './drawing.model';
import { fibLevels, logicalToTime, Px, timeToLogical } from './geometry';

export interface RenderState {
  drawings: readonly Drawing[];
  pending: Drawing | null;
  selectedId: string | null;
}

const HANDLE_R = 5;

/** Draws every drawing on the price pane. Reads state lazily so it never holds stale copies. */
export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart!: IChartApi;
  private series!: ISeriesApi<SeriesType>;
  private requestUpdate: () => void = () => {};

  constructor(private getState: () => RenderState) {}

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart;
    this.series = p.series;
    this.requestUpdate = p.requestUpdate;
  }

  detached() {
    this.requestUpdate = () => {};
  }

  redraw() {
    this.requestUpdate();
  }

  /** Bar times of the candle series (cached; cheap to re-read on every paint). */
  private barTimes(): number[] {
    const data = this.series.data();
    const last = data.length ? (data[data.length - 1].time as number) : 0;
    if (data.length !== this.cacheLen || last !== this.cacheLast || (data[0]?.time as number) !== this.cacheFirst) {
      this.cache = data.map((d) => d.time as number);
      this.cacheLen = data.length;
      this.cacheLast = last;
      this.cacheFirst = this.cache[0] ?? 0;
    }
    return this.cache;
  }
  private cache: number[] = [];
  private cacheLen = -1;
  private cacheLast = 0;
  private cacheFirst = 0;

  /**
   * The chart library converts only WHOLE bar indexes (a fractional index gives 0, and pixel -> index
   * rounds to a whole bar). Drawings need sub-bar precision, so interpolate between neighbouring bars.
   */
  private logicalToX(l: number): number | null {
    const ts = this.chart.timeScale();
    const i = Math.floor(l);
    const a = ts.logicalToCoordinate(i as any);
    const b = ts.logicalToCoordinate((i + 1) as any);
    return a === null || b === null ? null : a + (l - i) * (b - a);
  }

  private xToLogical(x: number): number | null {
    const ts = this.chart.timeScale();
    const near = ts.coordinateToLogical(x);
    if (near === null) return null;
    const i = Math.floor(near as number);
    const a = ts.logicalToCoordinate(i as any);
    const b = ts.logicalToCoordinate((i + 1) as any);
    if (a === null || b === null || b === a) return near as number;
    return i + (x - a) / (b - a);
  }

  /** chart-space -> pixel. Works on any timeframe: time is interpolated between candles. */
  toPx(p: ChartPoint): Px | null {
    const logical = timeToLogical(this.barTimes(), p.time);
    const x = logical === null ? null : this.logicalToX(logical);
    const y = this.series.priceToCoordinate(p.price);
    return x === null || y === null ? null : { x, y };
  }

  /** pixel -> chart-space. Also valid right of the last candle (the empty space). */
  fromPx(x: number, y: number): ChartPoint | null {
    const logical = this.xToLogical(x);
    const time = logical === null ? null : logicalToTime(this.barTimes(), logical);
    const price = this.series.coordinateToPrice(y);
    return time === null || price === null ? null : { time, price };
  }

  paneViews() {
    const draw = (ctx: CanvasRenderingContext2D, width: number) => {
      const s = this.getState();
      const all = s.pending ? [...s.drawings, s.pending] : s.drawings;
      for (const d of all) this.drawOne(ctx, d, width, d.id === s.selectedId);
    };
    return [
      {
        zOrder: () => 'top' as const,
        renderer: () => ({
          draw: (target: any) =>
            target.useMediaCoordinateSpace((scope: any) =>
              draw(scope.context, scope.mediaSize.width),
            ),
        }),
      },
    ];
  }

  private drawOne(ctx: CanvasRenderingContext2D, d: Drawing, width: number, selected: boolean) {
    const px = d.points.map((p) => this.toPx(p));
    ctx.save();
    ctx.strokeStyle = d.style.color;
    ctx.fillStyle = d.style.color;
    ctx.lineWidth = d.style.width;
    ctx.font = '11px system-ui, sans-serif';

    if (d.tool === 'HORIZONTAL_LINE' && px[0]) {
      const y = px[0].y;
      this.line(ctx, 0, y, width, y);
      ctx.fillText(d.points[0].price.toFixed(2), width - 64, y - 4);
    } else if (d.tool === 'TREND_LINE' && px[0] && px[1]) {
      this.line(ctx, px[0].x, px[0].y, px[1].x, px[1].y);
    } else if (d.tool === 'FIB_RETRACEMENT' && px[0] && px[1]) {
      this.drawFib(ctx, d, px[0], px[1]);
    }

    if (selected) {
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 2;
      for (const p of px) {
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, HANDLE_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFib(ctx: CanvasRenderingContext2D, d: Drawing, a: Px, b: Px) {
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const levels = fibLevels(d.points[0], d.points[1]);
    const ys = levels.map((l) => this.series.priceToCoordinate(l.price));
    ctx.globalAlpha = 0.07;
    for (let i = 0; i < levels.length - 1; i++) {
      if (ys[i] === null || ys[i + 1] === null) continue;
      ctx.fillRect(left, Math.min(ys[i]!, ys[i + 1]!), right - left, Math.abs(ys[i + 1]! - ys[i]!));
    }
    ctx.globalAlpha = 1;
    levels.forEach((l, i) => {
      const y = ys[i];
      if (y === null) return;
      this.line(ctx, left, y, right, y);
      ctx.fillText(`${l.ratio} (${l.price.toFixed(2)})`, left + 4, y - 3);
    });
    ctx.setLineDash([4, 4]);
    this.line(ctx, a.x, a.y, b.x, b.y);
  }

  private line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}
