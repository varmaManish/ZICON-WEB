import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CandleBar,
  SymbolQuote,
  Timeframe,
  WsGatewayMessage,
} from '../models/market.models';

@Injectable({ providedIn: 'root' })
export class MarketWsService implements OnDestroy {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private subscribedSymbols = new Set<string>();
  private subscribedTimeframes = new Set<Timeframe>();
  private manuallyClosed = false;

  readonly connected$ = new BehaviorSubject<boolean>(false);
  readonly quotes$ = new Subject<SymbolQuote>();
  readonly ticks$ = new Subject<CandleBar>();

  connect(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.manuallyClosed = false;
    this.ws = new WebSocket(environment.wsMarketUrl);

    this.ws.onopen = () => {
      this.connected$.next(true);
      this.sendSubscribe();
    };

    this.ws.onmessage = (event: MessageEvent<string>) => {
      try {
        const msg: WsGatewayMessage = JSON.parse(event.data);
        if (msg.type === 'quote' && msg.data) {
          this.quotes$.next(msg.data as SymbolQuote);
        } else if (msg.type === 'tick' && msg.data) {
          this.ticks$.next(msg.data as CandleBar);
        }
      } catch {
        // Ignore malformed frames
      }
    };

    this.ws.onclose = () => {
      this.connected$.next(false);
      this.ws = null;
      if (!this.manuallyClosed) {
        this.reconnectTimer = setTimeout(() => this.connect(), 2000);
      }
    };
  }

  subscribe(symbols: string[], timeframes: Timeframe[]): void {
    symbols.forEach((s) => this.subscribedSymbols.add(s.toUpperCase()));
    this.subscribedTimeframes = new Set(timeframes);
    this.sendSubscribe();
  }

  private sendSubscribe(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.subscribedSymbols.size === 0) {
      return;
    }
    this.ws.send(
      JSON.stringify({
        action: 'subscribe',
        symbols: Array.from(this.subscribedSymbols),
        timeframes: Array.from(this.subscribedTimeframes),
      })
    );
  }

  ngOnDestroy(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    this.ws?.close();
  }
}