import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type { TelemetryFrame } from '@simracing/telemetry-core';
import { formatLapTime, percent } from '../telemetry/format';

@Component({
  selector: 'app-lap-info',
  template: `
    <dl>
      <div>
        <dt>Vuelta</dt>
        <dd>{{ frame()?.lapNumber ?? '–' }}</dd>
      </div>
      <div>
        <dt>Posición</dt>
        <dd>{{ frame()?.racePosition ?? '–' }}</dd>
      </div>
      <div class="wide">
        <dt>Actual</dt>
        <dd>{{ current() }}</dd>
      </div>
      <div class="wide">
        <dt>Última</dt>
        <dd>{{ last() }}</dd>
      </div>
      <div class="wide">
        <dt>Mejor</dt>
        <dd class="best">{{ best() }}</dd>
      </div>
      <div>
        <dt>Combustible</dt>
        <dd>{{ fuel() }}</dd>
      </div>
    </dl>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.6rem 1rem;
      margin: 0;
    }
    .wide {
      grid-column: span 2;
    }
    dt {
      font-size: 0.75rem;
      color: var(--muted);
      text-transform: uppercase;
    }
    dd {
      margin: 0;
      font: 700 1.4rem var(--font-digits);
    }
    .best {
      color: var(--purple);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LapInfo {
  readonly frame = input<TelemetryFrame>();

  protected readonly current = computed(() =>
    formatLapTime(this.frame()?.currentLapS),
  );
  protected readonly last = computed(() =>
    formatLapTime(this.frame()?.lastLapS),
  );
  protected readonly best = computed(() =>
    formatLapTime(this.frame()?.bestLapS),
  );
  protected readonly fuel = computed(() => {
    const fuel = this.frame()?.fuelNorm;
    return fuel === undefined ? '–' : `${percent(fuel)}%`;
  });
}
