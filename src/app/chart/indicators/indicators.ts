import { Bar } from '../../core/models';

export type IndicatorType = 'SMA' | 'EMA' | 'RSI';

/** Persisted shape (matches the API's layout `indicators` JSON). */
export interface IndicatorSpec {
  type: IndicatorType;
  period: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

/** Simple moving average; first `period-1` entries are null. */
export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Exponential moving average seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder's RSI. First value appears at index `period`. */
export function rsi(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = toRsi(avgGain, avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = toRsi(avgGain, avgLoss);
  }
  return out;
}

function toRsi(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100; // flat market -> neutral
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/** Compute an indicator over bars and drop the warm-up nulls, ready for a line series. */
export function computeIndicator(spec: IndicatorSpec, bars: Bar[]): LinePoint[] {
  const closes = bars.map((b) => b.close);
  const fn = spec.type === 'SMA' ? sma : spec.type === 'EMA' ? ema : rsi;
  const values = fn(closes, spec.period);
  const points: LinePoint[] = [];
  values.forEach((v, i) => {
    if (v !== null) points.push({ time: bars[i].time, value: v });
  });
  return points;
}

export const INDICATOR_LIMITS = { minPeriod: 1, maxPeriod: 500 };

export function isValidSpec(s: unknown): s is IndicatorSpec {
  const x = s as IndicatorSpec;
  return (
    !!x && ['SMA', 'EMA', 'RSI'].includes(x.type) && Number.isInteger(x.period) &&
    x.period >= INDICATOR_LIMITS.minPeriod && x.period <= INDICATOR_LIMITS.maxPeriod
  );
}

export const indicatorLabel = (s: IndicatorSpec) => `${s.type} ${s.period}`;
