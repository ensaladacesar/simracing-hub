import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

export interface ShiftLightState {
  lit: number;
  /** All lights flash when it is time to shift. */
  flash: boolean;
}

/** Lights start at `startFrac` of max rpm and are all on at `shiftFrac`. */
export function shiftLightState(
  rpm: number,
  rpmMax: number,
  count: number,
  startFrac = 0.75,
  shiftFrac = 0.95,
): ShiftLightState {
  if (rpmMax <= 0) return { lit: 0, flash: false };
  const frac = rpm / rpmMax;
  if (frac >= shiftFrac) return { lit: count, flash: true };
  const progress = (frac - startFrac) / (shiftFrac - startFrac);
  return {
    lit: Math.max(0, Math.min(count, Math.ceil(progress * count))),
    flash: false,
  };
}

/** Uses the game's shift point: all lights flash at 1 (optimal shift). */
export function shiftLightsFromFraction(
  fraction: number,
  count: number,
): ShiftLightState {
  if (fraction >= 1) return { lit: count, flash: true };
  return { lit: Math.max(0, Math.ceil(fraction * count)), flash: false };
}

const COUNT = 12;

@Component({
  selector: 'app-shift-lights',
  template: `
    @for (color of colors; track $index) {
      <span
        class="led"
        [class.on]="$index < state().lit"
        [class.flash]="state().flash"
        [style.--led]="color"
      ></span>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(12, 1fr);
      gap: 0.3rem;
      justify-items: center;
    }
    .led {
      width: min(100%, 1.8rem);
      aspect-ratio: 1;
      border-radius: 50%;
      background: #22262c;
      box-shadow: inset 0 0 0 2px #2e333a;
    }
    .on {
      background: var(--led);
      box-shadow: 0 0 12px var(--led);
    }
    .flash {
      background: var(--blue);
      box-shadow: 0 0 14px var(--blue);
      animation: blink 0.12s steps(1) infinite alternate;
    }
    @keyframes blink {
      to {
        opacity: 0.2;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShiftLights {
  readonly rpm = input.required<number>();
  readonly rpmMax = input.required<number>();
  /** The game's own shift-light progress (0..1), when it provides one. */
  readonly fraction = input<number>();

  protected readonly colors = Array.from({ length: COUNT }, (_, i) =>
    i < COUNT * 0.4
      ? 'var(--green)'
      : i < COUNT * 0.75
        ? 'var(--yellow)'
        : 'var(--red)',
  );
  protected readonly state = computed(() => {
    const fraction = this.fraction();
    return fraction === undefined
      ? shiftLightState(this.rpm(), this.rpmMax(), COUNT)
      : shiftLightsFromFraction(fraction, COUNT);
  });
}
