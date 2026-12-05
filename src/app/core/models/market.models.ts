export type Timeframe = '1s' | '1m' | '5m' | '15m' | '1h';

export interface MarketSymbol {
  ticker: string;
  base_asset: string;
  quote_asset: string;
  exchange: string;
  tick_size: string;
  price_precision: number;
  min_qty: string;
  is_active: boolean;
}

export interface SymbolQuote {
  symbol: string;
  exchange: string;
  price: string;
  open_time: number | null;
  volume: string;
  event_time_ms?: number;
  source: 'redis_live' | 'postgres_fallback' | 'uninitialized';
}

export interface CandleBar {
  symbol: string;
  exchange: string;
  timeframe: Timeframe;
  open_time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  is_closed: boolean;
  event_time_ms?: number;
}

export interface CandleHistoryResponse {
  symbol: string;
  exchange: string;
  timeframe: Timeframe;
  count: number;
  candles: CandleBar[];
}

export interface WsGatewayMessage {
  type: 'welcome' | 'subscribed' | 'unsubscribed' | 'quote' | 'tick' | 'pong' | 'error';
  data?: SymbolQuote | CandleBar;
  symbols?: string[];
  timeframes?: string[];
  detail?: string;
}