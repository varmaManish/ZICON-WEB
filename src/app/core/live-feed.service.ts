import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { Observable, Subject, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Bar, Quote, toQuote } from './models';

export interface SocketLike {
  readyState: number;
  onopen: ((e?: unknown) => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  send(data: string): void;
  close(code?: number): void;
}
export const SOCKET_FACTORY = new InjectionToken<(url: string) => SocketLike>('SOCKET_FACTORY', {
  providedIn: 'root',
  factory: () => (url: string) => new WebSocket(url) as unknown as SocketLike,
});

const NO_RETRY = new Set([4001, 4003]); // bad ticket / origin: a retry loop would not help
const OPEN = 1;

/**
 * One shared gateway connection. Streams are ref-counted; on reconnect everything is
 * re-subscribed and `reconnected$` fires so charts can refetch history to fill the gap.
 */
@Injectable({ providedIn: 'root' })
export class LiveFeed {
  private http = inject(HttpClient);
  private makeSocket = inject(SOCKET_FACTORY);
  private ws: SocketLike | null = null;
  private connecting = false;
  private everConnected = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private subjects = new Map<string, Subject<any>>();
  private refs = new Map<string, number>();

  readonly reconnected$ = new Subject<void>();
  readonly errors$ = new Subject<{ code: string; message: string }>();

  /** Watchlist quote stream (`SYMBOL@ticker`), batched by the gateway to 1/s. */
  quote$(symbol: string): Observable<Quote> {
    return this.stream$<Quote>(`${symbol}@ticker`);
  }

  stream$<T = Bar>(stream: string): Observable<T> {
    return new Observable<T>((sub) => {
      const subject = this.subjects.get(stream) ?? new Subject<T>();
      this.subjects.set(stream, subject);
      const inner = subject.subscribe(sub);
      this.addRef(stream);
      return () => {
        inner.unsubscribe();
        this.dropRef(stream);
      };
    });
  }

  private addRef(stream: string) {
    const n = (this.refs.get(stream) ?? 0) + 1;
    this.refs.set(stream, n);
    if (n === 1) this.sendAction('SUBSCRIBE', [stream]);
    void this.ensureConnected();
  }

  private dropRef(stream: string) {
    const n = (this.refs.get(stream) ?? 1) - 1;
    if (n > 0) {
      this.refs.set(stream, n);
      return;
    }
    this.refs.delete(stream);
    this.subjects.delete(stream);
    this.sendAction('UNSUBSCRIBE', [stream]);
  }

  private sendAction(action: string, streams: string[]) {
    if (this.ws?.readyState === OPEN) this.ws.send(JSON.stringify({ action, streams }));
  }

  private async ensureConnected() {
    // A pending retry timer means we are backing off (e.g. rate limited): do not ask for tickets again.
    if (this.ws || this.connecting || this.retryTimer || !this.refs.size) return;
    this.connecting = true;
    try {
      const t = await firstValueFrom(
        this.http.post<{ ticket: string; ws_url: string }>(`${environment.apiUrl}/auth/ws-ticket/`, {}),
      );
      const ws = this.makeSocket(`${t.ws_url}?ticket=${encodeURIComponent(t.ticket)}`);
      this.ws = ws;
      ws.onopen = () => {
        this.attempt = 0;
        if (this.refs.size) this.sendAction('SUBSCRIBE', [...this.refs.keys()]);
        if (this.everConnected) this.reconnected$.next();
        this.everConnected = true;
      };
      ws.onmessage = (e) => this.onMessage(e.data);
      ws.onclose = (e) => {
        this.ws = null;
        if (!NO_RETRY.has(e.code)) this.scheduleReconnect(e.code === 4008 ? 10_000 : 0);
      };
    } catch {
      this.scheduleReconnect(0);
    } finally {
      this.connecting = false;
    }
  }

  private scheduleReconnect(minMs: number) {
    if (this.retryTimer || !this.refs.size) return;
    const backoff = Math.min(1000 * 2 ** this.attempt++, 15_000);
    const delay = Math.max(minMs, backoff) * (0.5 + Math.random() * 0.5); // jitter
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.ensureConnected();
    }, delay);
  }

  private onMessage(raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    switch (msg.type) {
      case 'CANDLE_UPDATE': {
        const d = msg.data;
        this.subjects.get(`${d.symbol}@${d.timeframe}`)?.next({
          time: d.open_time, open: +d.open, high: +d.high, low: +d.low, close: +d.close, volume: +d.volume,
        });
        break;
      }
      case 'QUOTE_UPDATE':
        for (const q of msg.data ?? []) this.subjects.get(`${q.symbol}@ticker`)?.next(toQuote(q));
        break;
      case 'PING':
        this.ws?.send(JSON.stringify({ action: 'PONG' }));
        break;
      case 'ERROR':
        this.errors$.next({ code: msg.code, message: msg.message });
        break;
    }
  }
}
