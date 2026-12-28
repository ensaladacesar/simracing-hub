import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { init, use, type ECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import type { LapComparison } from '@simracing/analysis';
import type { LapSample } from '@simracing/telemetry-core';
import { THEME_COLORS } from '../theme-colors';
import { formatDeltaS } from '../telemetry/format';
import { SessionsService } from './sessions.service';
import { buildTrackMap } from './track-map';

use([
  LineChart,
  GridComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

@Component({
  selector: 'app-lap-delta',
  imports: [RouterLink],
  template: `
    <a [routerLink]="['/sessions', sessionId]">&larr; volver a la sesión</a>

    @if (loading()) {
      <p class="muted">Cargando…</p>
    } @else if (error(); as e) {
      <p class="muted">{{ e }}</p>
    } @else if (comparison(); as c) {
      <h1>
        Vuelta {{ lapNumber }} vs. referencia ·
        <span [style.color]="c.deltaTotalS > 0 ? red : green">
          {{ formatDeltaS(c.deltaTotalS) }}
        </span>
      </h1>

      <div class="chart" #deltaChart></div>
      <div class="chart" #trackChart></div>

      <table>
        <thead>
          <tr>
            <th>Curva</th>
            <th>Frenada</th>
            <th>Vel. mínima</th>
            <th>Vel. salida</th>
            <th>Delta</th>
          </tr>
        </thead>
        <tbody>
          @for (corner of c.corners; track corner.corner.index) {
            <tr>
              <td>{{ corner.corner.index + 1 }} ({{ corner.corner.direction }})</td>
              <td>{{ brakeDeltaM(corner) }}</td>
              <td>{{ (corner.minSpeedMps - corner.refMinSpeedMps).toFixed(1) }} m/s</td>
              <td>{{ (corner.exitSpeedMps - corner.refExitSpeedMps).toFixed(1) }} m/s</td>
              <td [style.color]="corner.timeDeltaS > 0 ? red : green">
                {{ formatDeltaS(corner.timeDeltaS) }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 60rem;
      margin: 2rem auto;
      padding: 0 1rem;
    }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    h1 {
      font-size: 1.2rem;
    }
    .muted {
      color: var(--muted);
    }
    .chart {
      width: 100%;
      height: 22rem;
      margin: 1rem 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 0.4rem 0.6rem;
      text-align: left;
      border-bottom: 1px solid var(--track);
    }
    th {
      color: var(--muted);
      font-weight: 500;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LapDelta {
  private readonly sessionsService = inject(SessionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatDeltaS = formatDeltaS;
  protected readonly green = THEME_COLORS.green;
  protected readonly red = THEME_COLORS.red;

  protected readonly sessionId: string;
  protected readonly lapNumber: number;

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly comparison = signal<LapComparison | null>(null);
  private readonly samples = signal<LapSample[]>([]);

  private readonly deltaChartEl = viewChild<ElementRef<HTMLElement>>('deltaChart');
  private readonly trackChartEl = viewChild<ElementRef<HTMLElement>>('trackChart');
  private readonly deltaChart = signal<ECharts | undefined>(undefined);
  private readonly trackChart = signal<ECharts | undefined>(undefined);

  private readonly trackMap = computed(() => {
    const comparison = this.comparison();
    return comparison ? buildTrackMap(this.samples(), comparison) : [];
  });

  constructor() {
    this.sessionId = this.route.snapshot.paramMap.get('id') ?? '';
    this.lapNumber = Number(this.route.snapshot.paramMap.get('lap'));
    void this.load();

    // The chart <div>s only exist once the data has loaded (behind @if), so
    // initialising them reacts to the viewChild signal instead of firing
    // once on the first render (which would be too early to find them).
    this.initChartOnceRendered(this.deltaChartEl, this.deltaChart);
    this.initChartOnceRendered(this.trackChartEl, this.trackChart);

    effect(() => {
      const comparison = this.comparison();
      const chart = this.deltaChart();
      if (!comparison || !chart) return;
      chart.setOption({
        grid: { left: 50, right: 20, top: 20, bottom: 30 },
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'value', name: 'distancia (m)' },
        yAxis: { type: 'value', name: 'delta (s)' },
        series: [
          {
            type: 'line',
            showSymbol: false,
            data: comparison.deltaByDistance.map((d) => [d.distanceM, d.deltaS]),
            lineStyle: { color: THEME_COLORS.accent },
          },
        ],
      });
    });

    effect(() => {
      const points = this.trackMap();
      const chart = this.trackChart();
      if (points.length === 0 || !chart) return;
      const maxAbsDelta = Math.max(0.01, ...points.map((p) => Math.abs(p.deltaS)));
      chart.setOption({
        grid: { left: 10, right: 10, top: 10, bottom: 10 },
        tooltip: { show: false },
        xAxis: { type: 'value', show: false },
        yAxis: { type: 'value', show: false },
        visualMap: {
          show: false,
          dimension: 2,
          min: -maxAbsDelta,
          max: maxAbsDelta,
          seriesIndex: 0,
          inRange: {
            color: [THEME_COLORS.green, THEME_COLORS.muted, THEME_COLORS.red],
          },
        },
        series: [
          {
            type: 'line',
            showSymbol: false,
            data: points.map((p) => [p.x, p.z, p.deltaS]),
          },
        ],
      });
    });
  }

  /** Inits the chart the first time its `<div>` appears in the DOM. */
  private initChartOnceRendered(
    el: ReturnType<typeof viewChild<ElementRef<HTMLElement>>>,
    chart: ReturnType<typeof signal<ECharts | undefined>>,
  ): void {
    effect(() => {
      const ref = el();
      if (!ref || chart()) return;
      const instance = init(ref.nativeElement, null, { renderer: 'canvas' });
      const resize = new ResizeObserver(() => instance.resize());
      resize.observe(ref.nativeElement);
      chart.set(instance);
      this.destroyRef.onDestroy(() => {
        resize.disconnect();
        instance.dispose();
      });
    });
  }

  private async load(): Promise<void> {
    try {
      const [comparison, samples] = await Promise.all([
        this.sessionsService.compareLap(this.sessionId, this.lapNumber),
        this.sessionsService.getLapSamples(this.sessionId, this.lapNumber),
      ]);
      this.comparison.set(comparison);
      this.samples.set(samples);
    } catch {
      this.error.set(
        'No se pudo comparar esta vuelta: marca una vuelta de referencia para esta pista primero.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected brakeDeltaM(corner: LapComparison['corners'][number]): string {
    if (corner.brakePointM === null || corner.refBrakePointM === null) {
      return '–';
    }
    const diff = corner.brakePointM - corner.refBrakePointM;
    return `${diff > 0 ? '+' : ''}${diff.toFixed(0)} m`;
  }
}
