import { HttpClient } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-home',
  imports: [RouterLink, FormsModule],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  private http = inject(HttpClient);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private io?: IntersectionObserver;
  private platformId = inject(PLATFORM_ID);

  ngAfterViewInit(): void {
    // Prerendering runs on the server: nothing to observe there, and the HTML must stay fully visible.
    if (!isPlatformBrowser(this.platformId)) return;
    const els = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.reveal'));
    if (typeof IntersectionObserver === 'undefined') { els.forEach((e) => e.classList.add('in')); return; }
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); this.io?.unobserve(e.target); }
    }, { threshold: 0.18 });
    els.forEach((e) => this.io!.observe(e));
  }

  ngOnDestroy(): void { this.io?.disconnect(); }


  readonly features = [
    { icon: 'LIVE', title: 'Candles that move with the market', text: 'Watch each candle form in real time and scroll back through recent history without leaving the chart.', ready: true, chips: [] as string[], wide: true },
    { icon: 'DRAW', title: 'Mark up your levels', text: 'Draw horizontal lines, trend lines and Fibonacci retracements. Drag to adjust, undo a mistake, pick your own colors.', ready: true, chips: [] as string[], wide: false },
    { icon: 'TIME', title: 'Switch timeframes in a click', text: 'Move from a quick scalp view to the bigger picture.', ready: true, chips: ['1m', '3m', '5m', '15m', '30m', '1h', '2h Pro', '4h Pro', '1s Pro'], wide: false },
    { icon: 'STUDY', title: 'Indicators on the chart', text: 'Overlay SMA and EMA, or add an RSI strip underneath. Stack as many as your plan allows.', ready: true, chips: ['SMA', 'EMA', 'RSI'], wide: false },
    { icon: 'WATCH', title: 'A watchlist that flashes', text: 'Keep your pairs in one list. Prices flash green or red as they tick, and one click opens the chart.', ready: true, chips: [] as string[], wide: false },
    { icon: 'SAVE', title: 'Pick up where you left off', text: 'Your symbol, timeframe, indicators and drawings are waiting the next time you sign in.', ready: true, chips: [] as string[], wide: false },
    { icon: 'SAFE', title: 'Private to you', text: 'Sign in with a verified email. Your watchlists, layouts and drawings are visible only to you.', ready: true, chips: [] as string[], wide: false },
  ];

  /** Hero plot: deterministic candles so the drawing is identical on every load. */
  readonly candles = (() => {
    const closes = [118, 124, 121, 130, 127, 136, 132, 141, 138, 149, 144, 153, 150, 161, 156, 168, 163, 176];
    let prev = 120;
    return closes.map((c, i) => {
      const o = prev; prev = c;
      const hi = Math.max(o, c) + 5 + (i * 7) % 6, lo = Math.min(o, c) - 5 - (i * 5) % 6;
      const y = (v: number) => 330 - (v - 100) * 3.6;
      return { x: 38 + i * 38, up: c >= o, top: y(Math.max(o, c)), h: Math.max(4, Math.abs(y(o) - y(c))), wt: y(hi), wb: y(lo), i };
    });
  })();

  readonly pipeline = ['Binance', 'Ingestor', 'Redis', 'Live gateway', 'Your browser'];

  readonly plans = [
    { name: 'Free', price: '$0', note: '', rows: ['1 watchlist · 10 symbols', '1 saved layout', '5 drawings per symbol', 'Timeframes 1m, 3m, 5m, 15m, 30m, 1h', '3 live chart streams', '2 indicators per chart'] },
    { name: 'Pro', price: '$5', note: 'Negotiable. Contact us.', rows: ['10 watchlists · 100 symbols each', 'Unlimited layouts', 'Unlimited drawings', 'All timeframes incl. 2h, 4h and 1s', '25 live chart streams', 'Unlimited indicators'] },
  ];

  readonly honest = [
    { ok: true, text: 'Live data goes exchange → browser without passing through the web API, so it stays fast.' },
    { ok: true, text: 'Small, bounded database: only the last 24 hours of candles are stored, which keeps costs and load low.' },
    { ok: true, text: 'Plan limits are enforced on the server, not just hidden in the UI.' },
    { ok: false, text: 'Short history: charts only look back about 24 hours (so 4h charts show few bars).' },
    { ok: false, text: 'Crypto only for now (Binance). Indian equities need an exchange data licence.' },
    { ok: false, text: 'No order placement or broker connection. Charts only.' },
    { ok: false, text: 'No price alerts, paper trading or multi-chart layouts yet.' },
  ];

  form = { name: '', email: '', subject: '', message: '', website: '' };
  readonly status = signal<'idle' | 'sending' | 'sent' | 'error'>('idle');
  readonly error = signal('');

  async send() {
    const f = this.form;
    const missing: string[] = [];
    if (!f.name.trim()) missing.push('your name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) missing.push('a valid email');
    if (f.message.trim().length < 10) missing.push('a message of at least 10 characters');
    if (missing.length) {
      this.error.set('Please add ' + missing.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.');
      this.status.set('error');
      return;
    }
    this.status.set('sending');
    try {
      await firstValueFrom(this.http.post(`${environment.apiUrl}/contact/`, this.form));
      this.status.set('sent');
      this.form = { name: '', email: '', subject: '', message: '', website: '' };
    } catch (e: any) {
      const d = e?.error?.details;
      const field = d && typeof d === 'object' ? Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v[0] : v}`)[0] : '';
      this.error.set(
        e?.status === 0 ? 'Cannot reach the server. Check your connection and try again.'
          : e?.status === 429 ? 'You have sent several messages recently. Please wait a while and try again.'
          : field || e?.error?.message || 'Could not send. Please check the form and try again.');
      this.status.set('error');
    }
  }
}
