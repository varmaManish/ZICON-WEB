import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export abstract class WatchlistStore {
  readonly tickers = signal<string[]>([]);
  readonly error = signal('');
  readonly ready = signal(false);
  abstract load(): Promise<void>;
  abstract add(ticker: string): Promise<void>;
  abstract remove(ticker: string): Promise<void>;
  /** Move one position up (-1) or down (+1). */
  abstract move(ticker: string, delta: -1 | 1): Promise<void>;
  abstract search(query: string): Promise<string[]>;

  protected reordered(ticker: string, delta: -1 | 1): string[] | null {
    const list = [...this.tickers()];
    const i = list.indexOf(ticker);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return null;
    [list[i], list[j]] = [list[j], list[i]];
    return list;
  }
}

const MOCK_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT'];

@Injectable()
export class MockWatchlistStore extends WatchlistStore {
  private key = 'zicon.watchlist';

  async load() {
    try {
      this.tickers.set(JSON.parse(localStorage.getItem(this.key) ?? 'null') ?? ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    } catch {
      this.tickers.set(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    }
    this.ready.set(true);
  }

  private save(list: string[]) {
    this.tickers.set(list);
    try { localStorage.setItem(this.key, JSON.stringify(list)); } catch { /* storage blocked */ }
  }

  async add(t: string) {
    this.error.set('');
    if (this.tickers().includes(t)) return this.error.set(`${t} is already in your watchlist.`);
    this.save([...this.tickers(), t]);
  }

  async remove(t: string) {
    this.save(this.tickers().filter((x) => x !== t));
  }

  async move(t: string, d: -1 | 1) {
    const list = this.reordered(t, d);
    if (list) this.save(list);
  }

  async search(q: string) {
    const needle = q.trim().toUpperCase();
    return MOCK_SYMBOLS.filter((s) => s.includes(needle) && !this.tickers().includes(s)).slice(0, 8);
  }
}

@Injectable()
export class ApiWatchlistStore extends WatchlistStore {
  private http = inject(HttpClient);
  private base = environment.apiUrl;
  private id: string | null = null;

  async load() {
    this.error.set('');
    try {
      let lists = await firstValueFrom(this.http.get<any[]>(`${this.base}/watchlists/`));
      if (!lists.length) lists = [await firstValueFrom(this.http.post<any>(`${this.base}/watchlists/`, { name: 'Main' }))];
      this.id = lists[0].id;
      this.tickers.set(lists[0].items.map((i: any) => i.ticker));
    } catch (e) {
      this.fail(e, 'Could not load your watchlist.');
    }
    this.ready.set(true);
  }

  async add(ticker: string) {
    await this.run(async () => {
      const wl = await firstValueFrom(
        this.http.post<any>(`${this.base}/watchlists/${this.id}/items/`, { symbol: ticker }));
      this.tickers.set(wl.items.map((i: any) => i.ticker));
    }, 'Could not add the symbol.');
  }

  async remove(ticker: string) {
    const before = this.tickers();
    this.tickers.set(before.filter((t) => t !== ticker)); // optimistic
    await this.run(
      () => firstValueFrom(this.http.delete(`${this.base}/watchlists/${this.id}/items/${ticker}/`)),
      'Could not remove the symbol.',
      () => this.tickers.set(before),
    );
  }

  async move(ticker: string, delta: -1 | 1) {
    const before = this.tickers();
    const list = this.reordered(ticker, delta);
    if (!list) return;
    this.tickers.set(list);
    await this.run(
      () => firstValueFrom(this.http.put(`${this.base}/watchlists/${this.id}/order/`, { tickers: list })),
      'Could not reorder.',
      () => this.tickers.set(before),
    );
  }

  async search(q: string) {
    if (!q.trim()) return [];
    const r = await firstValueFrom(
      this.http.get<{ results: { ticker: string }[] }>(`${this.base}/symbols/`, { params: { search: q.trim(), limit: '8' } }));
    const have = new Set(this.tickers());
    return r.results.map((s) => s.ticker).filter((t) => !have.has(t));
  }

  private async run(fn: () => Promise<unknown>, fallback: string, rollback?: () => void) {
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      rollback?.();
      this.fail(e, fallback);
    }
  }

  private fail(e: any, fallback: string) {
    this.error.set(e?.error?.message || fallback);
  }
}
