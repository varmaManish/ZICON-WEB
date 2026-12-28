import type { IChartApi, ISeriesApi, Time } from 'lightweight-charts';
import { Bar } from '../../core/models';
import { IndicatorSpec, computeIndicator, indicatorLabel } from './indicators';

const COLORS = ['#f5a623', '#ab47bc', '#29b6f6', '#66bb6a', '#ec407a'];

/** Owns the indicator line series on a chart. RSI lives in a strip at the bottom of the pane. */
export class IndicatorManager {
  private series: { spec: IndicatorSpec; api: ISeriesApi<'Line'> }[] = [];

  constructor(
    private chart: IChartApi,
    private candles: ISeriesApi<'Candlestick'>,
  ) {}

  /** Replace the active indicators; call `setBars` afterwards to fill them. */
  set(specs: IndicatorSpec[]) {
    this.series.forEach((s) => this.chart.removeSeries(s.api));
    this.series = specs.map((spec, i) => ({ spec, api: this.create(spec, i) }));
    const hasRsi = specs.some((s) => s.type === 'RSI');
    this.candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: hasRsi ? 0.28 : 0.1 } });
  }

  setBars(bars: Bar[]) {
    for (const s of this.series) {
      s.api.setData(computeIndicator(s.spec, bars).map((p) => ({ time: p.time as Time, value: p.value })));
    }
  }

  /** Cheap enough to recompute fully on every live tick (a few hundred bars). */
  update(bars: Bar[]) {
    this.setBars(bars);
  }

  destroy() {
    this.series.forEach((s) => this.chart.removeSeries(s.api));
    this.series = [];
  }

  private create(spec: IndicatorSpec, index: number): ISeriesApi<'Line'> {
    const color = COLORS[index % COLORS.length];
    if (spec.type !== 'RSI') {
      return this.chart.addLineSeries({
        color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
        title: indicatorLabel(spec), crosshairMarkerVisible: false,
      });
    }
    const api = this.chart.addLineSeries({
      color, lineWidth: 2, priceScaleId: 'rsi', priceLineVisible: false,
      title: indicatorLabel(spec), crosshairMarkerVisible: false,
    });
    this.chart.priceScale('rsi').applyOptions({ scaleMargins: { top: 0.76, bottom: 0.02 } });
    for (const price of [30, 70]) {
      api.createPriceLine({ price, color: '#5d6270', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
    }
    return api;
  }
}
