export interface Bar {
  time: number; // Unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = '1s' | '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h';
export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1s': 1, '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400,
};

export interface User {
  id: string;
  email: string;
  role: 'ADMIN' | 'TRADER';
  tier: 'FREE' | 'PRO';
  email_verified_at: string | null;
}

export interface Limits {
  tier: 'FREE' | 'PRO';
  limits: {
    timeframes: Timeframe[];
    drawings_per_symbol: number | null;
    indicators_per_chart: number | null;
    max_streams: number;
  };
}

/** API candle row: prices are strings (contract); chart wants numbers. */
export interface ApiCandle {
  open_time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface Quote {
  symbol: string;
  last: number;
  changePct: number;
  high24: number;
  low24: number;
  volume24: number;
  ts: number;
}

/** Gateway / REST quote (all strings) -> numbers. */
export const toQuote = (q: any, symbol = q.symbol): Quote => ({
  symbol,
  last: +q.last,
  changePct: +q.change_pct,
  high24: +q.high24,
  low24: +q.low24,
  volume24: +q.volume24,
  ts: +q.ts,
});

export const toBar =(c: ApiCandle): Bar => ({
  time: c.open_time,
  open: +c.open,
  high: +c.high,
  low: +c.low,
  close: +c.close,
  volume: +c.volume,
});
