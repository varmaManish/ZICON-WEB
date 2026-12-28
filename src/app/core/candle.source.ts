import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, interval, map, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { LiveFeed } from './live-feed.service';
import { ApiCandle, Bar, TIMEFRAME_SECONDS, Timeframe, toBar } from './models';

export interface CandlePage {
  bars: Bar[];
  hasMore: boolean;
}

export abstract class CandleSource {
  abstract history(symbol: string, tf: Timeframe, before?: number, limit?: number): Promise<CandlePage>;
  abstract live(symbol: string, tf: Timeframe): Observable<Bar>;
  /** Fires after a dropped connection is restored: the chart refetches history to fill the gap. */
  get reconnected$(): Observable<void> {
    return EMPTY;
  }
}

/** Deterministic-ish random walk so charts and drawings work with no backend. */
@Injectable()
export class MockCandleSource extends CandleSource {
  private last = new Map<string, Bar>();

  async history(symbol: string, tf: Timeframe, before?: number, limit = 300): Promise<CandlePage> {
    const step = TIMEFRAME_SECONDS[tf];
    const end = (before ?? Math.floor(Date.now() / 1000)) - (before ? step : 0);
    const bars: Bar[] = [];
    let price = 20 + ([...symbol].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 90_000) / 3;
    const start = Math.floor(end / step) * step - (limit - 1) * step;
    for (let i = 0; i < limit; i++) {
      const open = price;
      const close = open + (Math.sin(i / 9) * 30 + (Math.random() - 0.5) * 120);
      bars.push({
        time: start + i * step,
        open, close,
        high: Math.max(open, close) + Math.random() * 40,
        low: Math.min(open, close) - Math.random() * 40,
        volume: 5 + Math.random() * 20,
      });
      price = close;
    }
    this.last.set(`${symbol}:${tf}`, bars[bars.length - 1]);
    return { bars, hasMore: !before };
  }

  live(symbol: string, tf: Timeframe): Observable<Bar> {
    const step = TIMEFRAME_SECONDS[tf];
    return interval(500).pipe(
      map(() => {
        const key = `${symbol}:${tf}`;
        const now = Math.floor(Date.now() / 1000);
        const slot = Math.floor(now / step) * step;
        let bar = this.last.get(key)!;
        const price = bar.close + (Math.random() - 0.5) * 40;
        bar = slot > bar.time
          ? { time: slot, open: bar.close, high: price, low: price, close: price, volume: 1 }
          : { ...bar, high: Math.max(bar.high, price), low: Math.min(bar.low, price), close: price };
        this.last.set(key, bar);
        return bar;
      }),
    );
  }
}

@Injectable()
export class ApiCandleSource extends CandleSource {
  private http = inject(HttpClient);

  async history(symbol: string, tf: Timeframe, before?: number, limit = 300): Promise<CandlePage> {
    const params: Record<string, string> = { symbol, tf, limit: String(limit) };
    if (before) params['before'] = String(before);
    const r = await firstValueFrom(
      this.http.get<{ results: ApiCandle[]; has_more: boolean }>(`${environment.apiUrl}/candles/`, { params }),
    );
    return { bars: r.results.map(toBar), hasMore: r.has_more };
  }

  private feed = inject(LiveFeed);

  override get reconnected$() {
    return this.feed.reconnected$.asObservable();
  }

  live(symbol: string, tf: Timeframe): Observable<Bar> {
    return this.feed.stream$(`${symbol}@${tf}`);
  }
}
