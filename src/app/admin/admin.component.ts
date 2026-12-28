import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagerComponent } from './pager.component';

interface AdminUser { id: string; email: string; role: string; tier: string }
interface AdminSymbol {
  id: number; ticker: string; base_asset: string; quote_asset: string; exchange: string;
  tick_size: string; price_precision: number; is_active: boolean; delisted_at: string | null;
}
interface ContactMsg { id: number; name: string; email: string; subject: string; message: string; handled: boolean; created_at: string }
interface Health {
  redis_ok: boolean; ingestor_leader: string | null; redis_memory: string | null;
  heartbeats: Record<string, string>; rows: { symbols: number; users: number; candles: number };
}
interface AuditRow { id: number; actor: string; action: string; target_id: string; created_at: string }
interface Paged<T> { count: number; results: T[] }
interface Pg { page: number; size: number; count: number }
type PgKey = 'symbols' | 'users' | 'messages' | 'audit';

interface CatalogItem { symbol: string; base: string; quote: string; tick: string; prec: number }
/** Public, key-less Binance market-data host (also reachable where api.binance.com is blocked). */
const BINANCE_INFO = 'https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT';

const QUOTES = ['USDT', 'USDC', 'BUSD', 'FDUSD', 'BTC', 'ETH', 'BNB'];

/** BTCUSDT -> {base: 'BTC', quote: 'USDT'} (best effort, editable by the admin). */
export function splitTicker(t: string): { base: string; quote: string } | null {
  const q = QUOTES.find((x) => t.length > x.length + 1 && t.endsWith(x));
  return q ? { base: t.slice(0, -q.length), quote: q } : null;
}

@Component({
  selector: 'app-admin',
  imports: [RouterLink, FormsModule, PagerComponent],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent implements OnInit {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin`;

  readonly health = signal<Health | null>(null);
  readonly users = signal<AdminUser[]>([]);
  readonly symbols = signal<AdminSymbol[]>([]);
  readonly messages = signal<ContactMsg[]>([]);
  readonly audit = signal<AuditRow[]>([]);
  /** Every symbol ticker (not just the visible page), so the add-symbol picker can hide ones you already have. */
  readonly knownTickers = signal<Set<string>>(new Set());
  readonly pg: Record<PgKey, ReturnType<typeof signal<Pg>>> = {
    symbols: signal<Pg>({ page: 1, size: 10, count: 0 }),
    users: signal<Pg>({ page: 1, size: 10, count: 0 }),
    messages: signal<Pg>({ page: 1, size: 10, count: 0 }),
    audit: signal<Pg>({ page: 1, size: 10, count: 0 }),
  };
  readonly msg = signal('');
  readonly err = signal('');
  readonly onlyOpen = signal(true);
  readonly openMessage = signal<number | null>(null);

  form = { ticker: '', base_asset: '', quote_asset: '', tick_size: '0.01', price_precision: 2 };

  ngOnInit() {
    void this.refresh();
  }

  private get<T>(p: string, params: Record<string, string> = {}) {
    return firstValueFrom(this.http.get<T>(`${this.base}/${p}`, { params }));
  }

  async refresh() {
    try {
      const [h, all] = await Promise.all([
        this.get<Health>('system-health/'),
        this.get<Paged<AdminSymbol>>('symbols/', { limit: '200' }),
        this.load('symbols'), this.load('users'), this.load('messages'), this.load('audit'),
      ]);
      this.health.set(h);
      this.knownTickers.set(new Set(all.results.map((x) => x.ticker)));
    } catch {
      this.fail('Could not load admin data.');
    }
  }

  private endpoint: Record<PgKey, string> = { symbols: 'symbols/', users: 'users/', messages: 'contact-messages/', audit: 'audit-log/' };

  /** Loads one table's current page. If the page no longer exists (rows were deleted), steps back to the last one. */
  async load(key: PgKey): Promise<void> {
    const st = this.pg[key]();
    const params: Record<string, string> = { page: String(st.page), limit: String(st.size) };
    if (key === 'messages' && this.onlyOpen()) params['handled'] = 'false';
    let r: Paged<any>;
    try {
      r = await this.get<Paged<any>>(this.endpoint[key], params);
    } catch (e: any) {
      if (e?.status === 404 && st.page > 1) { this.pg[key].set({ ...st, page: 1 }); return this.load(key); }
      throw e;
    }
    const last = Math.max(1, Math.ceil(r.count / st.size));
    if (st.page > last) { this.pg[key].set({ ...st, page: last }); return this.load(key); }
    this.pg[key].set({ ...st, count: r.count });
    ({ symbols: this.symbols, users: this.users, messages: this.messages, audit: this.audit } as Record<PgKey, any>)[key].set(r.results);
  }

  async setPage(key: PgKey, page: number) {
    this.pg[key].update((s) => ({ ...s, page }));
    try { await this.load(key); } catch { this.fail('Could not load that page.'); }
  }

  async setSize(key: PgKey, size: number) {
    this.pg[key].update((s) => ({ ...s, size, page: 1 }));
    try { await this.load(key); } catch { this.fail('Could not load that page.'); }
  }

  private ok(text: string) { this.msg.set(text); this.err.set(''); }
  private fail(text: string) { this.err.set(text); this.msg.set(''); }
  private apiError(e: any, fallback: string) {
    const d = e?.error?.details;
    const first = d && typeof d === 'object' ? Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v[0] : v}`)[0] : '';
    return first || e?.error?.message || fallback;
  }

  // ---- users / system ------------------------------------------------------
  async setTier(u: AdminUser, tier: string) {
    try {
      await firstValueFrom(this.http.patch(`${this.base}/users/${u.id}/tier/`, { tier }));
      this.ok(`${u.email} is now ${tier}. Their live connections were refreshed.`);
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Could not change the plan.')); }
  }

  async purge() {
    try {
      const r = await firstValueFrom(this.http.post<{ deleted: number; redis_keys: number }>(`${this.base}/purge-now/`, {}));
      this.ok(`Purged ${r.deleted} expired candle rows and ${r.redis_keys} stale Redis keys.`);
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Purge failed.')); }
  }

  // ---- symbols ---------------------------------------------------------------
  /** In-page jump. A plain #hash link would resolve against <base href="/"> and reload the app away from /admin. */
  scrollTo(id: string, ev: Event) {
    ev.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  catalog = signal<CatalogItem[]>([]);
  catalogState = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  quoteFilter = signal('USDT');
  readonly quoteChoices = ['USDT', 'USDC', 'FDUSD', 'BTC', 'ETH', 'BNB'];

  /** Binance pairs not yet added, for the chosen quote asset. */
  options = computed(() => {
    const have = this.knownTickers();
    const q = this.quoteFilter();
    return this.catalog().filter((c) => c.quote === q && !have.has(c.symbol));
  });

  /** Uses fetch (not HttpClient) so the admin's login token is never sent to Binance. */
  async loadCatalog() {
    if (this.catalogState() === 'loading' || this.catalogState() === 'ready') return;
    this.catalogState.set('loading');
    try {
      const r = await fetch(BINANCE_INFO);
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const items: CatalogItem[] = (j.symbols ?? [])
        .filter((x: any) => x.status === 'TRADING' && x.isSpotTradingAllowed)
        .map((x: any) => {
          const pf = (x.filters ?? []).find((f: any) => f.filterType === 'PRICE_FILTER');
          const tick = String(parseFloat(pf?.tickSize ?? '0.01'));
          const prec = tick.includes('e-') ? Number(tick.split('e-')[1]) : (tick.split('.')[1] ?? '').length;
          return { symbol: x.symbol, base: x.baseAsset, quote: x.quoteAsset, tick: parseFloat(pf?.tickSize ?? '0.01').toFixed(prec), prec };
        })
        .sort((a: CatalogItem, b: CatalogItem) => a.symbol.localeCompare(b.symbol));
      this.catalog.set(items);
      this.catalogState.set('ready');
    } catch {
      this.catalogState.set('failed');
    }
  }

  onTicker(v: string) {
    this.form.ticker = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const hit = this.catalog().find((c) => c.symbol === this.form.ticker);
    if (hit) {
      this.form.base_asset = hit.base; this.form.quote_asset = hit.quote;
      this.form.tick_size = hit.tick; this.form.price_precision = hit.prec;
      return;
    }
    const parts = splitTicker(this.form.ticker);
    if (parts) { this.form.base_asset = parts.base; this.form.quote_asset = parts.quote; }
  }

  async addSymbol() {
    try {
      const s = await firstValueFrom(this.http.post<AdminSymbol>(`${this.base}/symbols/`, { ...this.form, exchange: 'BINANCE' }));
      this.ok(`${s.ticker} added and activated. The ingestor is backfilling it now.`);
      this.form = { ticker: '', base_asset: '', quote_asset: '', tick_size: '0.01', price_precision: 2 };
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Could not add the symbol.')); }
  }

  async toggleSymbol(s: AdminSymbol) {
    try {
      await firstValueFrom(this.http.patch(`${this.base}/symbols/${s.id}/`, { is_active: !s.is_active }));
      this.ok(`${s.ticker} ${s.is_active ? 'disabled' : 'enabled'}.`);
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Could not update the symbol.')); }
  }

  async delist(s: AdminSymbol) {
    if (!window.confirm(`Delist ${s.ticker}? The ingestor stops following it and users see it as delisted. This cannot be undone here.`)) return;
    try {
      await firstValueFrom(this.http.patch(`${this.base}/symbols/${s.id}/`, { delisted: true }));
      this.ok(`${s.ticker} delisted.`);
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Could not delist the symbol.')); }
  }

  // ---- contact inbox -----------------------------------------------------------
  async setFilter(onlyOpen: boolean) {
    this.onlyOpen.set(onlyOpen);
    this.pg.messages.update((x) => ({ ...x, page: 1 }));
    try { await this.load('messages'); } catch { this.fail('Could not load messages.'); }
  }

  async markHandled(m: ContactMsg, handled: boolean) {
    try {
      await firstValueFrom(this.http.patch(`${this.base}/contact-messages/${m.id}/`, { handled }));
      await this.refresh();
    } catch (e) { this.fail(this.apiError(e, 'Could not update the message.')); }
  }

  toggleMessage(id: number) {
    this.openMessage.set(this.openMessage() === id ? null : id);
  }
}
