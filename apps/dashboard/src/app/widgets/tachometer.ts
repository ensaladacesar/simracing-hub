import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { Dial } from '../gauges/dial';
import { niceMax, type DialConfig } from '../gauges/gauge-options';
import { formatGear } from '../telemetry/format';

/** RPM dial with the gear in the middle. */
@Component({
  selector: 'app-tachometer',
  imports: [Dial],
  template: `
    <app-dial [config]="config()" [value]="rpm()">
      <div class="gear" [class.limiter]="nearLimiter()">{{ gearLabel() }}</div>
    </app-dial>
  `,
  styles: `
    .gear {
      margin-top: 44cqh;
      font: 800 16cqh / 1 var(--font-digits);
      color: var(--text);
    }
    .limiter {
      color: var(--red);
    }
    :host {
      display: block;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tachometer {
  readonly rpm = input.required<number>();
  readonly rpmMax = input.required<number>();
  readonly gear = input<number>();

  protected readonly gearLabel = computed(() => formatGear(this.gear()));
  protected readonly nearLimiter = computed(
    () => this.rpm() >= this.rpmMax() * 0.97,
  );
  protected readonly config = computed<DialConfig>(() => {
    const max = niceMax(this.rpmMax(), 1000);
    return {
      max,
      divisions: max / 1000,
      redFrom: this.rpmMax() * 0.9,
      unit: 'x1000 rpm',
      labelDivisor: 1000,
    };
  });
}
