import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { percent } from '../telemetry/format';

interface Bar {
  label: string;
  value: number;
  color: string;
}

/** Vertical bars for clutch, brake, throttle and handbrake. */
@Component({
  selector: 'app-pedals',
  template: `
    @for (bar of bars(); track bar.label) {
      <div class="pedal">
        <span class="value">{{ bar.value }}</span>
        <div class="track">
          <div
            class="fill"
            [style.height.%]="bar.value"
            [style.background]="bar.color"
          ></div>
        </div>
        <span class="label">{{ bar.label }}</span>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.75rem;
      height: 100%;
    }
    .pedal {
      display: grid;
      grid-template-rows: auto 1fr auto;
      justify-items: center;
      gap: 0.35rem;
      min-height: 8rem;
    }
    .track {
      position: relative;
      width: min(100%, 2.5rem);
      border-radius: 0.4rem;
      background: var(--track);
      overflow: hidden;
    }
    .fill {
      position: absolute;
      inset: auto 0 0;
    }
    .value {
      font: 700 1rem var(--font-digits);
    }
    .label {
      font-size: 0.75rem;
      color: var(--muted);
      text-transform: uppercase;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pedals {
  readonly throttle = input<number>();
  readonly brake = input<number>();
  readonly clutch = input<number>();
  readonly handbrake = input<number>();

  protected readonly bars = computed<Bar[]>(() => [
    { label: 'Emb', value: percent(this.clutch()), color: 'var(--blue)' },
    { label: 'Freno', value: percent(this.brake()), color: 'var(--red)' },
    { label: 'Acel', value: percent(this.throttle()), color: 'var(--green)' },
    { label: 'Mano', value: percent(this.handbrake()), color: 'var(--yellow)' },
  ]);
}
