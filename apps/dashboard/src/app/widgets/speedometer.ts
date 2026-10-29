import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';
import { Dial } from '../gauges/dial';
import { niceMax, type DialConfig } from '../gauges/gauge-options';

const DEFAULT_MAX_KMH = 320;
const STEP_KMH = 40;

/** km/h dial; the scale grows (never shrinks) if the car goes faster. */
@Component({
  selector: 'app-speedometer',
  imports: [Dial],
  template: `<app-dial [config]="config()" [value]="kmh()" />`,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Speedometer {
  readonly kmh = input.required<number>();

  private readonly scaleMax = linkedSignal<number, number>({
    source: this.kmh,
    computation: (kmh, previous) => {
      const current = previous?.value ?? DEFAULT_MAX_KMH;
      return kmh > current ? niceMax(kmh, STEP_KMH) : current;
    },
  });

  protected readonly config = computed<DialConfig>(() => {
    const max = this.scaleMax();
    return {
      max,
      divisions: max / STEP_KMH,
      unit: 'km/h',
      showDigits: true,
    };
  });
}
