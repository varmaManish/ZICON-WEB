import { ChartPoint } from './drawing.model';

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export interface FibLevel {
  ratio: number;
  price: number;
}

/** Retracement from p1 (0%) to p2 (100%). */
export function fibLevels(p1: ChartPoint, p2: ChartPoint): FibLevel[] {
  return FIB_LEVELS.map((ratio) => ({ ratio, price: p1.price + (p2.price - p1.price) * ratio }));
}

export interface Px {
  x: number;
  y: number;
}

/** Shortest pixel distance from point p to segment a-b. */
export function distanceToSegment(p: Px, a: Px, b: Px): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export const HIT_TOLERANCE_PX = 6;

/**
 * Chart time (unix seconds) -> logical bar index, interpolating between bars.
 * A drawing made on 1m candles has times that match no 5m candle; this lets it show on every timeframe,
 * and extends past the first/last bar using the neighbouring interval.
 */
export function timeToLogical(times: readonly number[], t: number): number | null {
  const n = times.length;
  if (n < 2) return null;
  if (t <= times[0]) return (t - times[0]) / (times[1] - times[0]);
  if (t >= times[n - 1]) return n - 1 + (t - times[n - 1]) / (times[n - 1] - times[n - 2]);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - times[lo]) / (times[lo + 1] - times[lo]);
}

/** Inverse of timeToLogical (also valid in the empty space right of the last bar). */
export function logicalToTime(times: readonly number[], l: number): number | null {
  const n = times.length;
  if (n < 2) return null;
  if (l <= 0) return Math.round(times[0] + l * (times[1] - times[0]));
  if (l >= n - 1) return Math.round(times[n - 1] + (l - (n - 1)) * (times[n - 1] - times[n - 2]));
  const i = Math.floor(l);
  return Math.round(times[i] + (l - i) * (times[i + 1] - times[i]));
}
