import type { GaugeSeriesOption } from 'echarts/charts';
import { THEME_COLORS } from '../theme-colors';

export interface DialConfig {
  max: number;
  /** Number of major divisions. */
  divisions: number;
  /** Start of the red zone, in dial units. Omit for no red zone. */
  redFrom?: number;
  /** Scale label under the hub, e.g. "km/h" or "x1000 rpm". */
  unit: string;
  /** Divides tick labels, e.g. 1000 to show rpm in thousands. */
  labelDivisor?: number;
  /** Shows the value as digits under the hub. */
  showDigits?: boolean;
}

// Dial chrome (ring/tick/needle/hub) is this gauge's own palette, not drawn
// from styles.scss's tokens. `label` and `muted` do coincide with
// --text/--muted there, so they come from the shared mirror to stay in sync.
const COLORS = {
  ring: '#3a3f47',
  tick: '#c9ced6',
  label: THEME_COLORS.text,
  red: '#e53935',
  needle: '#ff5722',
  hub: '#1b1e23',
  muted: THEME_COLORS.muted,
};

/** Classic 270° car dial: ticks, red zone, needle and digital readout. */
export function buildDialSeries(config: DialConfig): GaugeSeriesOption {
  const redStart =
    config.redFrom !== undefined ? config.redFrom / config.max : 1;
  return {
    type: 'gauge',
    min: 0,
    max: config.max,
    splitNumber: config.divisions,
    startAngle: 225,
    endAngle: -45,
    radius: '96%',
    animation: false,
    axisLine: {
      lineStyle: {
        width: 10,
        color: [
          [redStart, COLORS.ring],
          [1, COLORS.red],
        ],
      },
    },
    splitLine: {
      distance: 0,
      length: 16,
      lineStyle: { color: COLORS.tick, width: 3 },
    },
    axisTick: {
      distance: 0,
      length: 8,
      splitNumber: 5,
      lineStyle: { color: COLORS.tick, width: 1 },
    },
    axisLabel: {
      distance: 22,
      color: COLORS.label,
      fontSize: 15,
      fontWeight: 'bold',
      formatter: (value: number) =>
        String(Math.round(value / (config.labelDivisor ?? 1))),
    },
    pointer: {
      length: '78%',
      width: 6,
      offsetCenter: [0, 0],
      itemStyle: { color: COLORS.needle },
    },
    anchor: {
      show: true,
      size: 22,
      itemStyle: {
        color: COLORS.hub,
        borderColor: COLORS.needle,
        borderWidth: 3,
      },
    },
    title: {
      offsetCenter: [0, '72%'],
      color: COLORS.muted,
      fontSize: 13,
    },
    detail: {
      show: config.showDigits ?? false,
      offsetCenter: [0, '42%'],
      valueAnimation: false,
      color: COLORS.label,
      fontSize: 30,
      fontWeight: 'bold',
      fontFamily: 'monospace',
      formatter: (value: number) => String(Math.round(value)),
    },
    data: [{ value: 0, name: config.unit }],
  };
}

/** Rounds a max value up to a whole number of `step`s. */
export function niceMax(value: number, step: number): number {
  return Math.max(step, Math.ceil(value / step) * step);
}
