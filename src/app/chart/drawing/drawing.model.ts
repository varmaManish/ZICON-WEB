export type DrawingTool = 'CURSOR' | 'HORIZONTAL_LINE' | 'TREND_LINE' | 'FIB_RETRACEMENT';

/** A chart-space point: Unix seconds + price. Independent of pixels so drawings survive zoom/scroll. */
export interface ChartPoint {
  time: number;
  price: number;
}

export interface DrawingStyle {
  color: string;
  width: number;
}

export interface Drawing {
  id: string;
  tool: Exclude<DrawingTool, 'CURSOR'>;
  points: ChartPoint[];
  style: DrawingStyle;
}

/** Points each tool needs before it is complete (matches API validation: points count per tool_type). */
export const TOOL_POINTS: Record<Exclude<DrawingTool, 'CURSOR'>, number> = {
  HORIZONTAL_LINE: 1,
  TREND_LINE: 2,
  FIB_RETRACEMENT: 2,
};

export const DEFAULT_STYLE: DrawingStyle = { color: '#14b8a6', width: 2 };
