import { RouterLink } from '@angular/router';
import {
  AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, computed, effect, inject, Injector, signal,
} from '@angular/core';
import { ThemeService } from '../core/theme.service';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  CandlestickData, ColorType, IChartApi, ISeriesApi, Time, createChart,
} from 'lightweight-charts';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../core/auth.service';
import { CandleSource } from '../core/candle.source';
import { Bar, Timeframe } from '../core/models';
import { DrawingController } from './drawing/drawing.controller';
import { Drawing, DrawingTool } from './drawing/drawing.model';
import { DrawingStore } from './drawing/drawing.store';
import { WatchlistPanelComponent } from '../watchlist/watchlist-panel.component';
import { WorkspaceStore, diffDrawings } from '../core/workspace.store';
import { IndicatorManager } from './indicators/indicator.manager';
import { IndicatorSpec, IndicatorType, indicatorLabel, isValidSpec } from './indicators/indicators';

const ALL_TFS: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h'];
const TOOLS: { id: DrawingTool; label: string; icon: string }[] = [
  { id: 'CURSOR', label: 'Cursor / select', icon: '⌖' },
  { id: 'HORIZONTAL_LINE', label: 'Horizontal line', icon: '―' },
  { id: 'TREND_LINE', label: 'Trend line', icon: '⟋' },
  { id: 'FIB_RETRACEMENT', label: 'Fib retracement', icon: '𝔽' },
];

@Component({
  selector: 'app-chart',
  standalone: true,
  imports: [FormsModule, RouterLink, WatchlistPanelComponent],
  templateUrl: './chart.component.html',
  styleUrl: './chart.component.scss',
})
export class ChartComponent implements AfterViewInit, OnDestroy {
  private source = inject(CandleSource);
  private router = inject(Router);
  private workspace = inject(WorkspaceStore);
  readonly auth = inject(AuthService);

  @ViewChild('host', { static: true }) host!: ElementRef<HTMLDivElement>;

  readonly tools = TOOLS;
  readonly symbol = signal('BTCUSDT');
  readonly timeframe = signal<Timeframe>('1m');
  readonly activeTool = signal<DrawingTool>('CURSOR');
  readonly selected = signal<string | null>(null);
  readonly notice = signal('');
  readonly loading = signal(false);
  readonly mock = environment.useMock;
  readonly indicators = signal<IndicatorSpec[]>([]);
  readonly showIndicators = signal(false);
  readonly showPanel = signal(false); // watchlist drawer on small screens
  readonly barCount = signal(0); // loaded history bars, to explain very short charts (4h, 1h)
  readonly indicatorLabel = indicatorLabel;
  newType: IndicatorType = 'SMA';
  newPeriod = 20;
  color = '#14b8a6';

  readonly timeframes = computed(() => {
    const allowed = this.auth.limits()?.limits.timeframes;
    return allowed ? ALL_TFS.filter((t) => allowed.includes(t)) : ALL_TFS;
  });

  private chart!: IChartApi;
  private series!: ISeriesApi<'Candlestick'>;
  private controller!: DrawingController;
  private store = new DrawingStore(null);
  private bars: Bar[] = [];
  private hasMore = true;
  private liveSub?: Subscription;
  private reconnectSub?: Subscription;
  private unsubStore?: () => void;
  private resizeObs?: ResizeObserver;
  private ready = false;
  private ind!: IndicatorManager;

  // server sync state
  private canSave = true; // false when the account cannot write (e.g. email not verified)
  private drawSymbol = ''; // symbol whose drawings the store currently holds
  private synced: Drawing[] = []; // what the server has for drawSymbol
  private drawTimer: ReturnType<typeof setTimeout> | null = null;
  private layoutTimer: ReturnType<typeof setTimeout> | null = null;
  private syncChain: Promise<void> = Promise.resolve();
  private saveErrorShown = false;

  private theme = inject(ThemeService);
  private injector = inject(Injector);

  constructor() {
    effect(() => {
      this.symbol();
      this.timeframe();
      if (this.ready) void this.reload();
    });
    effect(() => {
      const specs = this.indicators();
      if (!this.ready) return;
      this.ind.set(specs);
      this.ind.setBars(this.bars);
    });
    effect(() => {
      const state = { symbol: this.symbol(), timeframe: this.timeframe(), indicators: this.indicators() };
      if (this.ready) this.scheduleLayoutSave(state);
    });
    effect(() => {
      const lim = this.auth.limits()?.limits.drawings_per_symbol;
      this.store.setLimit(lim === undefined ? null : lim);
    });
  }

  private cssVar(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  private chartTheme() {
    const border = this.cssVar('--border');
    return {
      layout: { background: { type: ColorType.Solid, color: this.cssVar('--bg') }, textColor: this.cssVar('--muted2') },
      grid: { vertLines: { color: this.cssVar('--surface') }, horzLines: { color: this.cssVar('--surface') } },
      rightPriceScale: { borderColor: border },
    };
  }

  ngAfterViewInit() {
    document.addEventListener('fullscreenchange', this.onFsChange);
    window.addEventListener('keydown', this.onFsKey);
    const el = this.host.nativeElement;
    this.chart = createChart(el, {
      autoSize: true,
      ...this.chartTheme(),
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: this.cssVar('--border') },
      crosshair: { mode: 0 },
    });
    effect(() => {
      this.theme.theme();
      queueMicrotask(() => {
        this.chart?.applyOptions({ ...this.chartTheme(), timeScale: { borderColor: this.cssVar('--border') } });
      });
    }, { injector: this.injector });
    this.series = this.chart.addCandlestickSeries({
      upColor: '#26a69a', downColor: '#ef5350', wickUpColor: '#26a69a',
      wickDownColor: '#ef5350', borderVisible: false,
    });
    this.controller = new DrawingController(this.chart, this.series, el, this.store, {
      toolChanged: (t) => this.activeTool.set(t),
      selectionChanged: (id) => this.selected.set(id),
      limitReached: () => this.flash('Drawing limit reached for your plan (FREE: 5 per symbol).'),
    });
    this.ind = new IndicatorManager(this.chart, this.series);
    this.unsubStore = this.store.subscribe(() => this.scheduleDrawingSync());
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (r && r.from < 10) void this.loadOlder();
    });
    this.reconnectSub = this.source.reconnected$.subscribe(() => {
      void this.auth.refreshProfile(); // plan may have changed (that is why the gateway kicks the socket)
      void this.reload();
    });
    void this.start();
  }

  /** Restore the saved layout (symbol, timeframe, indicators) before the first load. */
  private async start() {
    try {
      const layout = await this.workspace.loadLayout();
      this.symbol.set(layout.symbol);
      this.timeframe.set(layout.timeframe);
      this.indicators.set(layout.indicators);
    } catch (e: any) {
      this.canSave = false;
      if (e?.status === 403) this.flash('Verify your email to save your layout and drawings.');
    }
    this.ind.set(this.indicators());
    this.ready = true;
    await this.reload();
  }

  fullscreen = signal(false);
  private onFsChange = () => this.fullscreen.set(!!document.fullscreenElement);
  private onFsKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    this.toggleFullscreen();
  };

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { this.flash('Full screen is not available in this browser.'); }
  }

  ngOnDestroy() {
    document.removeEventListener('fullscreenchange', this.onFsChange);
    window.removeEventListener('keydown', this.onFsKey);
    if (document.fullscreenElement) void document.exitFullscreen();
    if (this.drawTimer) clearTimeout(this.drawTimer);
    if (this.layoutTimer) clearTimeout(this.layoutTimer);
    this.ind?.destroy();
    this.liveSub?.unsubscribe();
    this.reconnectSub?.unsubscribe();
    this.unsubStore?.();
    this.controller?.destroy();
    this.resizeObs?.disconnect();
    this.chart?.remove();
  }

  // ---- data ---------------------------------------------------------------
  private async reload() {
    this.loading.set(true);
    this.liveSub?.unsubscribe();
    try {
      await this.flushDrawings(); // save edits made on the previous symbol first
      const page = await this.source.history(this.symbol(), this.timeframe());
      this.bars = page.bars;
      this.hasMore = page.hasMore;
      this.barCount.set(this.bars.length);
      this.series.setData(this.toData(this.bars));
      this.ind.setBars(this.bars);
      this.chart.timeScale().fitContent();
      await this.loadDrawings();
      this.liveSub = this.source.live(this.symbol(), this.timeframe()).subscribe((b) => this.onLive(b));
    } catch {
      this.flash('Could not load candles.');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadOlder() {
    if (this.loading() || !this.hasMore || !this.bars.length) return;
    this.loading.set(true);
    try {
      const page = await this.source.history(this.symbol(), this.timeframe(), this.bars[0].time);
      this.hasMore = page.hasMore;
      if (!page.bars.length) return;
      const range = this.chart.timeScale().getVisibleLogicalRange();
      this.bars = [...page.bars, ...this.bars];
      this.series.setData(this.toData(this.bars));
      this.ind.setBars(this.bars);
      if (range) { // keep the user's view anchored after prepending
        const n = page.bars.length;
        this.chart.timeScale().setVisibleLogicalRange({ from: range.from + n, to: range.to + n });
      }
    } finally {
      this.loading.set(false);
    }
  }

  private onLive(b: Bar) {
    const last = this.bars[this.bars.length - 1];
    if (last && b.time < last.time) return;
    if (last && b.time === last.time) this.bars[this.bars.length - 1] = b;
    else this.bars.push(b);
    this.series.update(this.toData([b])[0]);
    this.ind.update(this.bars);
  }

  private toData(bars: Bar[]): CandlestickData<Time>[] {
    return bars.map((b) => ({ time: b.time as Time, open: b.open, high: b.high, low: b.low, close: b.close }));
  }

  // ---- persistence: layout + drawings go through WorkspaceStore (API, or localStorage in mock) ----
  private async loadDrawings() {
    const sym = this.symbol();
    let saved: Drawing[] = [];
    try {
      saved = await this.workspace.loadDrawings(sym);
    } catch { /* no layout yet / offline: start empty */ }
    this.drawSymbol = sym;
    this.synced = saved;
    this.store.load(saved);
  }

  private scheduleDrawingSync() {
    if (this.drawTimer) clearTimeout(this.drawTimer);
    this.drawTimer = setTimeout(() => void this.flushDrawings(), 500);
  }

  /** Send the pending drawing changes; calls are chained so they never overlap. */
  private flushDrawings(): Promise<void> {
    if (this.drawTimer) { clearTimeout(this.drawTimer); this.drawTimer = null; }
    this.syncChain = this.syncChain.then(async () => {
      const sym = this.drawSymbol;
      const next = [...this.store.all];
      const d = diffDrawings(this.synced, next);
      if (!sym || !this.canSave || (!d.added.length && !d.changed.length && !d.removed.length)) return;
      try {
        await this.workspace.saveDrawings(sym, this.synced, next);
        this.synced = next;
      } catch (e: any) {
        this.flash(e?.error?.message || 'Could not save drawings. Reloaded the saved version.');
        try { // server is the source of truth: roll the screen back to what it has
          this.synced = await this.workspace.loadDrawings(sym);
          this.store.load(this.synced);
        } catch { /* offline */ }
      }
    });
    return this.syncChain;
  }

  private scheduleLayoutSave(state: { symbol: string; timeframe: Timeframe; indicators: IndicatorSpec[] }) {
    if (!this.canSave) return;
    if (this.layoutTimer) clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(async () => {
      try {
        await this.workspace.saveLayout(state);
        this.saveErrorShown = false;
      } catch {
        if (!this.saveErrorShown) this.flash('Could not save your layout.');
        this.saveErrorShown = true;
      }
    }, 600);
  }

  // ---- indicators ------------------------------------------------------------------
  addIndicator() {
    const spec: IndicatorSpec = { type: this.newType, period: Math.trunc(Number(this.newPeriod)) };
    if (!isValidSpec(spec)) return this.flash('Period must be a whole number from 1 to 500.');
    const cap = this.auth.limits()?.limits.indicators_per_chart;
    if (cap != null && this.indicators().length >= cap) {
      return this.flash(`Your plan allows ${cap} indicators per chart.`);
    }
    if (this.indicators().some((i) => i.type === spec.type && i.period === spec.period)) {
      return this.flash(`${indicatorLabel(spec)} is already on the chart.`);
    }
    this.indicators.update((l) => [...l, spec]);
  }

  removeIndicator(i: number) {
    this.indicators.update((l) => l.filter((_, idx) => idx !== i));
  }

  // ---- toolbar -------------------------------------------------------------
  pick(t: DrawingTool) {
    this.controller.setTool(t);
  }

  setColor(c: string) {
    this.color = c;
    this.controller.style = { ...this.controller.style, color: c };
    const id = this.selected();
    if (id) this.store.update(id, { style: { ...this.controller.style } });
  }

  undo() { this.store.undo(); }
  redo() { this.store.redo(); }
  deleteSelected() { this.controller.deleteSelected(); }
  clearAll() { [...this.store.all].forEach((d) => this.store.remove(d.id)); }

  private flash(msg: string) {
    this.notice.set(msg);
    setTimeout(() => this.notice.set(''), 3500);
  }

  async resend() {
    try {
      await this.auth.resendVerification();
      this.flash('Verification email sent.');
    } catch {
      this.flash('Could not send the email. Try again shortly.');
    }
  }

  goAdmin() { void this.router.navigateByUrl('/admin'); }
}
