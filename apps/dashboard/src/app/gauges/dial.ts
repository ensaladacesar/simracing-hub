import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { GaugeChart } from 'echarts/charts';
import { init, use, type ECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { buildDialSeries, type DialConfig } from './gauge-options';

// Only the gauge chart and canvas renderer, to keep the bundle small.
use([GaugeChart, CanvasRenderer]);

/** Needle dial rendered with ECharts. Content is projected over the hub. */
@Component({
  selector: 'app-dial',
  template: `<div class="chart"></div>
    <div class="overlay"><ng-content /></div>`,
  styles: `
    :host {
      position: relative;
      display: block;
      /* Square by width; capped by the panel's height when it has one. */
      width: 100%;
      max-height: 100%;
      aspect-ratio: 1;
    }
    .chart {
      position: absolute;
      inset: 0;
    }
    .overlay {
      position: absolute;
      inset: 0;
      container-type: size;
      display: grid;
      place-items: center;
      pointer-events: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dial {
  readonly config = input.required<DialConfig>();
  readonly value = input.required<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly chart = signal<ECharts | undefined>(undefined);

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement.querySelector<HTMLElement>('.chart');
      if (!el) return;
      const chart = init(el, null, { renderer: 'canvas' });
      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(el);
      this.chart.set(chart);
      this.destroyRef.onDestroy(() => {
        resize.disconnect();
        chart.dispose();
      });
    });

    // Full option only when the dial's scale changes.
    effect(() => {
      this.chart()?.setOption(
        { series: [buildDialSeries(this.config())] },
        true,
      );
    });

    // Per-frame: only the value.
    effect(() => {
      const chart = this.chart();
      const config = this.config();
      if (!chart) return;
      chart.setOption(
        {
          series: [{ data: [{ value: this.value(), name: config.unit }] }],
        },
        { lazyUpdate: true, silent: true },
      );
    });
  }
}
