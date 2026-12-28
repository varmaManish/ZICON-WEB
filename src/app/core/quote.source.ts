import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom, interval, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { LiveFeed } from './live-feed.service';
import { Quote, toQuote } from './models';

export abstract class QuoteSource {
  /** One-shot snapshot used for the first paint before live quotes arrive. */
  abstract snapshot(symbols: string[]): Promise<Record<string, Quote>>;
  abstract quote$(symbol: string): Observable<Quote>;
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Random-walk quotes per symbol so the panel is alive with no backend. */
@Injectable()
export class MockQuoteSource extends QuoteSource {
  private state = new Map<string, Quote>();

  private ensure(symbol: string): Quote {
    let q = this.state.get(symbol);
    if (!q) {
      const base = 20 + (hash(symbol) % 90_000) / 3;
      q = { symbol, last: base, changePct: 0, high24: base * 1.03, low24: base * 0.97, volume24: 1000, ts: Date.now() };
      this.state.set(symbol, q);
    }
    return q;
  }

  async snapshot(symbols: string[]) {
    return Object.fromEntries(symbols.map((s) => [s, { ...this.ensure(s) }]));
  }

  quote$(symbol: string): Observable<Quote> {
    const open = this.ensure(symbol).last;
    return interval(1000).pipe(
      map(() => {
        const q = this.ensure(symbol);
        const last = q.last * (1 + (Math.random() - 0.5) * 0.004);
        const next = { ...q, last, changePct: ((last - open) / open) * 100, ts: Date.now() };
        this.state.set(symbol, next);
        return next;
      }),
    );
  }
}

@Injectable()
export class ApiQuoteSource extends QuoteSource {
  private http = inject(HttpClient);
  private feed = inject(LiveFeed);

  async snapshot(symbols: string[]) {
    if (!symbols.length) return {};
    const raw = await firstValueFrom(
      this.http.get<Record<string, any>>(`${environment.apiUrl}/symbols/quotes/`, {
        params: { symbols: symbols.join(',') },
      }),
    );
    return Object.fromEntries(
      Object.entries(raw).filter(([, q]) => q && q['last']).map(([s, q]) => [s, toQuote(q, s)]),
    );
  }

  quote$(symbol: string) {
    return this.feed.quote$(symbol);
  }
}
