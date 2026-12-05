import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import {
  CandlestickData,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import {
  CandleBar,
  MarketSymbol,
  SymbolQuote,
  Timeframe,
} from './core/models/market.models';
import { ChartLayoutDto, MarketApiService } from './core/services/market-api.service';
import { MarketWsService } from './core/services/market-ws.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="terminal-shell" [attr.data-theme]="theme()">
      <header class="topbar">
        <div class="brand">MARKET TERMINAL</div>
        <div class="divider-v"></div>
        <div class="symbol-badge">
          <span class="ticker">{{ activeSymbol() }}</span>
          <span class="exchange">BINANCE</span>
        </div>
        <div class="divider-v"></div>

        <nav class="tf-tabs" aria-label="Timeframe selector">
          @for (tf of timeframes; track tf) {
            <button
              type="button"
              class="tf-tab"
              [class.active]="activeTimeframe() === tf"
              (click)="selectTimeframe(tf)"
            >
              {{ tf }}
            </button>
          }
        </nav>

        <div class="spacer"></div>

        @if (latestBar(); as bar) {
          <div class="ohlc-readout">
            <span>O <strong>{{ bar.open }}</strong></span>
            <span>H <strong>{{ bar.high }}</strong></span>
            <span>L <strong>{{ bar.low }}</strong></span>
            <span>C <strong>{{ bar.close }}</strong></span>
            <span>V <strong>{{ bar.volume }}</strong></span>
          </div>
        }

        <div class="divider-v"></div>

        <div class="ws-status" [class.online]="wsConnected()">
          <span class="dot"></span>
          {{ wsConnected() ? 'LIVE WS' : 'OFFLINE' }}
        </div>

        <button type="button" class="btn-flat" (click)="toggleTheme()">
          {{ theme() === 'DARK' ? 'LIGHT' : 'DARK' }}
        </button>
      </header>

      <main class="workspace-grid">
        <section class="chart-pane">
          <div #chartContainer class="chart-canvas"></div>
        </section>

        <aside class="sidebar">
          <div class="panel-header">WATCHLIST</div>
          <div class="watchlist-table">
            <div class="wl-row wl-head">
              <span>SYMBOL</span>
              <span class="num">LAST</span>
              <span class="num">SOURCE</span>
            </div>
            @for (sym of symbols(); track sym.ticker) {
              <button
                type="button"
                class="wl-row wl-item"
                [class.selected]="activeSymbol() === sym.ticker"
                (click)="selectSymbol(sym.ticker)"
              >
                <span class="wl-ticker">{{ sym.ticker }}</span>
                <span class="num wl-price">{{ quotesMap()[sym.ticker]?.price || '--' }}</span>
                <span class="num wl-src">
                  {{ quotesMap()[sym.ticker]?.source === 'redis_live' ? 'LIVE' : 'DB' }}
                </span>
              </button>
            }
          </div>

          <div class="divider-h"></div>

          <div class="panel-header">WORKSPACE SYNC (JWT)</div>
          <div class="auth-box">
            @if (!accessToken()) {
              <input
                type="email"
                [(ngModel)]="loginEmail"
                placeholder="Email"
                class="input-flat"
              />
              <input
                type="password"
                [(ngModel)]="loginPassword"
                placeholder="Password"
                class="input-flat"
              />
              <button type="button" class="btn-primary" (click)="signIn()">
                SIGN IN & LOAD LAYOUT
              </button>
              @if (authMessage()) {
                <div class="status-note">{{ authMessage() }}</div>
              }
            } @else {
              @if (activeLayout(); as layout) {
                <div class="layout-info">
                  <div>LAYOUT: <strong>{{ layout.name }}</strong></div>
                  <div>SAVED: <strong>{{ layout.active_symbol }} ({{ layout.timeframe }})</strong></div>
                </div>
              }
              <button type="button" class="btn-primary" (click)="saveCurrentLayout()">
                SAVE CURRENT VIEW
              </button>
              <button type="button" class="btn-flat full" (click)="signOut()">
                SIGN OUT
              </button>
              @if (authMessage()) {
                <div class="status-note">{{ authMessage() }}</div>
              }
            }
          </div>
        </aside>
      </main>
    </div>
  `,
  styles: [
    `
      .terminal-shell {
        display: flex;
        flex-direction: column;
        height: 100vh;
        width: 100vw;
        overflow: hidden;
        background: var(--bg-canvas);
        color: var(--text-primary);
      }
      .topbar {
        display: flex;
        align-items: center;
        height: 40px;
        background: var(--bg-panel);
        border-bottom: 2px solid var(--border-strong);
        padding: 0 10px;
        gap: 10px;
        flex-shrink: 0;
      }
      .brand {
        font-weight: 700;
        letter-spacing: 0.06em;
        font-size: 12px;
      }
      .divider-v {
        width: 2px;
        height: 22px;
        background: var(--border-strong);
      }
      .divider-h {
        height: 2px;
        width: 100%;
        background: var(--border-strong);
      }
      .symbol-badge {
        display: flex;
        align-items: center;
        gap: 6px;
        .ticker {
          font-weight: 700;
          font-size: 14px;
        }
        .exchange {
          font-size: 10px;
          padding: 2px 5px;
          background: var(--bg-panel-elevated);
          border: 1px solid var(--border-strong);
          color: var(--text-muted);
        }
      }
      .tf-tabs {
        display: flex;
        border: 1px solid var(--border-strong);
      }
      .tf-tab {
        background: transparent;
        color: var(--text-muted);
        border: none;
        border-right: 1px solid var(--border-strong);
        padding: 5px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        &:last-child {
          border-right: none;
        }
        &:hover {
          background: var(--bg-hover);
          color: var(--text-primary);
        }
        &.active {
          background: var(--accent-primary);
          color: var(--accent-contrast);
        }
      }
      .spacer {
        flex: 1;
      }
      .ohlc-readout {
        display: flex;
        gap: 12px;
        font-size: 12px;
        color: var(--text-muted);
        strong {
          color: var(--text-primary);
          font-variant-numeric: tabular-nums;
        }
      }
      .ws-status {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 700;
        color: var(--bear-color);
        .dot {
          width: 8px;
          height: 8px;
          background: currentColor;
        }
        &.online {
          color: var(--bull-color);
        }
      }
      .workspace-grid {
        display: grid;
        grid-template-columns: 1fr 290px;
        flex: 1;
        min-height: 0;
      }
      .chart-pane {
        position: relative;
        width: 100%;
        height: 100%;
        border-right: 2px solid var(--border-strong);
      }
      .chart-canvas {
        width: 100%;
        height: 100%;
      }
      .sidebar {
        display: flex;
        flex-direction: column;
        background: var(--bg-panel);
        overflow-y: auto;
      }
      .panel-header {
        padding: 8px 12px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.05em;
        color: var(--text-muted);
        background: var(--bg-panel-elevated);
        border-bottom: 1px solid var(--border-strong);
      }
      .watchlist-table {
        display: flex;
        flex-direction: column;
      }
      .wl-row {
        display: grid;
        grid-template-columns: 1fr 1fr 54px;
        align-items: center;
        padding: 8px 12px;
        border-bottom: 1px solid var(--border-subtle);
        font-size: 12px;
        text-align: left;
      }
      .wl-head {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-muted);
      }
      .wl-item {
        background: transparent;
        border-left: 3px solid transparent;
        border-right: none;
        border-top: none;
        color: var(--text-primary);
        cursor: pointer;
        &:hover {
          background: var(--bg-hover);
        }
        &.selected {
          background: var(--bg-panel-elevated);
          border-left-color: var(--accent-primary);
        }
      }
      .wl-ticker {
        font-weight: 700;
      }
      .wl-price {
        font-variant-numeric: tabular-nums;
      }
      .wl-src {
        font-size: 10px;
        color: var(--bull-color);
        font-weight: 700;
      }
      .num {
        text-align: right;
      }
      .auth-box {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px;
      }
      .input-flat {
        background: var(--bg-canvas);
        color: var(--text-primary);
        border: 1px solid var(--border-strong);
        padding: 7px 9px;
        font-size: 12px;
      }
      .btn-flat,
      .btn-primary {
        padding: 6px 10px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        border: 1px solid var(--border-strong);
      }
      .btn-flat {
        background: var(--bg-panel-elevated);
        color: var(--text-primary);
        &:hover {
          background: var(--bg-hover);
        }
        &.full {
          width: 100%;
        }
      }
      .btn-primary {
        background: var(--accent-primary);
        color: var(--accent-contrast);
        border-color: var(--accent-primary);
        width: 100%;
      }
      .layout-info {
        font-size: 12px;
        line-height: 1.6;
        padding: 6px 8px;
        background: var(--bg-canvas);
        border: 1px solid var(--border-strong);
      }
      .status-note {
        font-size: 11px;
        color: var(--text-muted);
      }
    `,
  ],
})
export class App implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('chartContainer', { static: true })
  chartContainer!: ElementRef<HTMLDivElement>;

  private readonly api = inject(MarketApiService);
  private readonly ws = inject(MarketWsService);
  private readonly subs = new Subscription();
  private resizeObserver: ResizeObserver | null = null;

  private chart: IChartApi | null = null;
  private candleSeries: ISeriesApi<'Candlestick'> | null = null;

  readonly timeframes: Timeframe[] = ['1s', '1m', '5m', '15m', '1h'];
  readonly theme = signal<'DARK' | 'LIGHT'>('DARK');
  readonly symbols = signal<MarketSymbol[]>([]);
  readonly activeSymbol = signal<string>('BTCUSDT');
  readonly activeTimeframe = signal<Timeframe>('1m');
  readonly quotesMap = signal<Record<string, SymbolQuote>>({});
  readonly latestBar = signal<CandleBar | null>(null);
  readonly wsConnected = signal<boolean>(false);

  loginEmail = 'trader1@example.com';
  loginPassword = 'StrongPassword123!';
  readonly accessToken = signal<string | null>(null);
  readonly activeLayout = signal<ChartLayoutDto | null>(null);
  readonly authMessage = signal<string>('');

  ngOnInit(): void {
    this.subs.add(this.ws.connected$.subscribe((state) => this.wsConnected.set(state)));

    this.subs.add(
      this.ws.quotes$.subscribe((quote) => {
        this.quotesMap.update((curr) => ({ ...curr, [quote.symbol]: quote }));
      })
    );

    this.subs.add(
      this.ws.ticks$.subscribe((tick) => {
        if (tick.timeframe === '1s') {
          this.quotesMap.update((curr) => ({
            ...curr,
            [tick.symbol]: {
              symbol: tick.symbol,
              exchange: tick.exchange,
              price: tick.close,
              open_time: tick.open_time,
              volume: tick.volume,
              source: 'redis_live',
            },
          }));
        }

        if (tick.symbol === this.activeSymbol() && tick.timeframe === this.activeTimeframe()) {
          this.latestBar.set(tick);
          this.candleSeries?.update(this.toChartPoint(tick));
        }
      })
    );

    this.loadSymbolsAndQuotes();
    this.ws.connect();
  }

  ngAfterViewInit(): void {
    this.initChart();
    this.loadHistoricalCandles();
  }

  private initChart(): void {
    const el = this.chartContainer.nativeElement;
    const isDark = this.theme() === 'DARK';

    this.chart = createChart(el, {
      width: el.clientWidth || 800,
      height: el.clientHeight || 500,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0b0e11' : '#f8f9fd' },
        textColor: isDark ? '#d1d4dc' : '#131722',
      },
      grid: {
        vertLines: { color: isDark ? '#1e222d' : '#e0e3eb' },
        horzLines: { color: isDark ? '#1e222d' : '#e0e3eb' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
        borderColor: isDark ? '#2a2e39' : '#d1d4dc',
      },
      rightPriceScale: {
        borderColor: isDark ? '#2a2e39' : '#d1d4dc',
      },
    });

    this.candleSeries = this.chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.chart?.applyOptions({ width, height });
        }
      }
    });
    this.resizeObserver.observe(el);
  }

  private loadSymbolsAndQuotes(): void {
    this.api.getSymbols().subscribe((res) => {
      this.symbols.set(res.results);
      const tickers = res.results.map((s) => s.ticker);
      if (tickers.length > 0) {
        this.api.getQuotes(tickers).subscribe((qRes) => {
          const map: Record<string, SymbolQuote> = {};
          qRes.results.forEach((q) => (map[q.symbol] = q));
          this.quotesMap.set(map);
        });
        this.ws.subscribe(tickers, ['1s', this.activeTimeframe()]);
      }
    });
  }

  private loadHistoricalCandles(): void {
    const sym = this.activeSymbol();
    const tf = this.activeTimeframe();
    this.api.getCandles(sym, tf, 300).subscribe((res) => {
      const points = res.candles.map((b) => this.toChartPoint(b));
      this.candleSeries?.setData(points);
      this.chart?.timeScale().fitContent();
      if (res.candles.length > 0) {
        this.latestBar.set(res.candles[res.candles.length - 1]);
      }
      const allTickers = this.symbols().map((s) => s.ticker);
      this.ws.subscribe(allTickers.length ? allTickers : [sym], ['1s', tf]);
    });
  }

  selectSymbol(ticker: string): void {
    if (ticker === this.activeSymbol()) return;
    this.activeSymbol.set(ticker);
    this.loadHistoricalCandles();
  }

  selectTimeframe(tf: Timeframe): void {
    if (tf === this.activeTimeframe()) return;
    this.activeTimeframe.set(tf);
    this.loadHistoricalCandles();
  }

  toggleTheme(): void {
    const next = this.theme() === 'DARK' ? 'LIGHT' : 'DARK';
    this.theme.set(next);
    const isDark = next === 'DARK';
    this.chart?.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#0b0e11' : '#f8f9fd' },
        textColor: isDark ? '#d1d4dc' : '#131722',
      },
      grid: {
        vertLines: { color: isDark ? '#1e222d' : '#e0e3eb' },
        horzLines: { color: isDark ? '#1e222d' : '#e0e3eb' },
      },
    });
  }

  signIn(): void {
    this.authMessage.set('Signing in...');
    this.api.login(this.loginEmail, this.loginPassword).subscribe({
      next: (tokens) => {
        this.accessToken.set(tokens.access);
        this.api.getLayouts(tokens.access).subscribe((layouts) => {
          if (layouts.length > 0) {
            const primary = layouts[0];
            this.activeLayout.set(primary);
            this.activeSymbol.set(primary.active_symbol);
            this.activeTimeframe.set(primary.timeframe);
            this.loadHistoricalCandles();
            this.authMessage.set(`Loaded "${primary.name}"`);
          } else {
            this.authMessage.set('Signed in (no saved layouts yet).');
          }
        });
      },
      error: () => this.authMessage.set('Login failed. Check credentials.'),
    });
  }

  saveCurrentLayout(): void {
    const token = this.accessToken();
    const layout = this.activeLayout();
    if (!token || !layout) return;

    this.api
      .updateLayout(token, layout.id, {
        active_symbol: this.activeSymbol(),
        timeframe: this.activeTimeframe(),
      })
      .subscribe({
        next: (updated) => {
          this.activeLayout.set(updated);
          this.authMessage.set(`Saved ${updated.active_symbol} (${updated.timeframe})`);
        },
        error: () => this.authMessage.set('Failed to save layout.'),
      });
  }

  signOut(): void {
    this.accessToken.set(null);
    this.activeLayout.set(null);
    this.authMessage.set('');
  }

  private toChartPoint(bar: CandleBar): CandlestickData<UTCTimestamp> {
    return {
      time: Math.floor(bar.open_time / 1000) as UTCTimestamp,
      open: parseFloat(bar.open),
      high: parseFloat(bar.high),
      low: parseFloat(bar.low),
      close: parseFloat(bar.close),
    };
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.resizeObserver?.disconnect();
    this.chart?.remove();
  }
}