import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { Quote } from '../core/models';
import { QuoteSource } from '../core/quote.source';
import { WatchlistStore } from '../core/watchlist.store';

interface Row {
  quote: Quote | null;
  flash: '' | 'up' | 'down';
}

@Component({
  selector: 'app-watchlist-panel',
  imports: [FormsModule],
  templateUrl: './watchlist-panel.component.html',
  styleUrl: './watchlist-panel.component.scss',
})
export class WatchlistPanelComponent {
  readonly active = input<string>('');
  readonly pick = output<string>();

  readonly store = inject(WatchlistStore);
  private quotes = inject(QuoteSource);

  readonly rows = signal<Record<string, Row>>({});
  readonly results = signal<string[]>([]);
  readonly searching = signal(false);
  query = '';

  private subs = new Map<string, Subscription>();
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.store.load();
    // keep one live quote subscription per ticker in the list
    effect(() => {
      const wanted = new Set(this.store.tickers());
      for (const [t, sub] of this.subs) {
        if (!wanted.has(t)) {
          sub.unsubscribe();
          this.subs.delete(t);
          this.rows.update((r) => { const { [t]: _gone, ...rest } = r; return rest; });
        }
      }
      const fresh = [...wanted].filter((t) => !this.subs.has(t));
      if (fresh.length) void this.start(fresh);
    });
    inject(DestroyRef).onDestroy(() => this.subs.forEach((s) => s.unsubscribe()));
  }

  private async start(tickers: string[]) {
    for (const t of tickers) {
      this.rows.update((r) => ({ ...r, [t]: r[t] ?? { quote: null, flash: '' } }));
      this.subs.set(t, this.quotes.quote$(t).subscribe((q) => this.apply(q)));
    }
    try {
      const snap = await this.quotes.snapshot(tickers); // first paint, before the first live tick
      for (const [t, q] of Object.entries(snap)) {
        if (!this.rows()[t]?.quote) this.apply(q, false);
      }
    } catch { /* live quotes will fill it in */ }
  }

  private apply(q: Quote, flash = true) {
    const prev = this.rows()[q.symbol]?.quote;
    const dir: Row['flash'] = !flash || !prev || q.last === prev.last ? '' : q.last > prev.last ? 'up' : 'down';
    this.rows.update((r) => ({ ...r, [q.symbol]: { quote: q, flash: dir } }));
    if (dir) setTimeout(() => this.clearFlash(q.symbol), 450);
  }

  private clearFlash(t: string) {
    this.rows.update((r) => (r[t] ? { ...r, [t]: { ...r[t], flash: '' } } : r));
  }

  onQuery(v: string) {
    this.query = v;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (!v.trim()) return this.results.set([]);
    this.searchTimer = setTimeout(async () => {
      this.searching.set(true);
      try {
        this.results.set(await this.store.search(v));
      } catch {
        this.results.set([]);
      } finally {
        this.searching.set(false);
      }
    }, 200);
  }

  async add(t: string) {
    this.results.set([]);
    this.query = '';
    await this.store.add(t);
  }

  fmt(n: number | null | undefined) {
    if (n == null || Number.isNaN(n)) return '—'; // templates' `?.` yields null, not undefined
    return n >= 100 ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : n.toPrecision(5).replace(/\.?0+$/, '');
  }
}
