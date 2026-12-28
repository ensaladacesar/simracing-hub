import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';
import {
  CORNERS,
  type Corner,
  type PerCorner,
  type SuspensionState,
  type TireState,
  type WheelState,
} from '@simracing/telemetry-core';
import {
  brakeTempBand,
  percent,
  slipState,
  tireTempBand,
} from '../telemetry/format';

const LABELS: Record<Corner, string> = {
  fl: 'DI',
  fr: 'DD',
  rl: 'TI',
  rr: 'TD',
};

type Range = { min: number; max: number };

/**
 * Suspension shown as 0..100 %. Games that report it normalised (Forza) are
 * used as is; metres (WRC) are scaled to the range seen so far per corner.
 */
export function suspensionPercent(
  s: SuspensionState | undefined,
  range: Range | undefined,
): number | undefined {
  if (s?.travelNorm !== undefined) return percent(s.travelNorm);
  if (s?.travelM === undefined || !range || range.max - range.min < 0.005) {
    return undefined;
  }
  return percent((s.travelM - range.min) / (range.max - range.min));
}

/**
 * One card per wheel, showing only what the game provides: tyre temperature,
 * pressure and wear, brake temperature, suspension and wheelspin or locking.
 * The card is coloured by tyre temperature, or neutral when there is none.
 */
@Component({
  selector: 'app-wheels',
  template: `
    @for (w of view(); track w.corner) {
      <div class="wheel" [attr.data-band]="w.band">
        <span class="corner">{{ w.label }}</span>
        @if (w.temp !== undefined) {
          <span class="temp">{{ w.temp }}°</span>
        }
        @if (w.pressure !== undefined) {
          <span class="extra">{{ w.pressure }} kPa</span>
        }
        @if (w.wear !== undefined) {
          <span class="extra">Desg {{ w.wear }}%</span>
        }
        @if (w.brake !== undefined) {
          <span class="brake" [attr.data-band]="w.brakeBand">
            Freno {{ w.brake }}°
          </span>
        }
        @if (w.slip) {
          <span class="slip" [attr.data-slip]="w.slip">
            {{ w.slip === 'spin' ? 'Patina' : 'Bloquea' }}
          </span>
        }
        @if (w.suspension !== undefined) {
          <div class="susp" [style.height.%]="w.suspension"></div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 7rem));
      grid-template-rows: repeat(2, minmax(0, 1fr));
      justify-content: center;
      gap: 1rem 2.5rem;
      height: 100%;
    }
    .wheel {
      position: relative;
      display: grid;
      align-content: center;
      justify-items: center;
      gap: 0.15rem;
      width: 100%;
      height: 100%;
      min-height: 5rem;
      aspect-ratio: 3 / 4;
      border-radius: 0.8rem;
      background: var(--band, var(--track));
      color: var(--ink, var(--text));
      overflow: hidden;
    }
    .wheel:not([data-band='none']) {
      --ink: var(--bg);
    }
    [data-band='cold'] {
      --band: #4fc3f7;
    }
    [data-band='cool'] {
      --band: #80deea;
    }
    [data-band='optimal'] {
      --band: #69f0ae;
    }
    [data-band='warm'] {
      --band: #ffd740;
    }
    [data-band='hot'] {
      --band: #ff5252;
    }
    .corner {
      font-size: 0.75rem;
      font-weight: 700;
      opacity: 0.7;
    }
    .temp {
      font: 800 1.6rem var(--font-digits);
    }
    .extra,
    .brake {
      font-size: 0.75rem;
      font-weight: 600;
    }
    .brake {
      padding: 0.05rem 0.4rem;
      border-radius: 0.3rem;
      background: var(--band, transparent);
      color: var(--bg);
    }
    .brake[data-band='none'] {
      color: inherit;
    }
    .slip {
      padding: 0.05rem 0.4rem;
      border-radius: 0.3rem;
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      color: #fff;
      background: var(--red);
    }
    .slip[data-slip='spin'] {
      background: var(--blue);
    }
    .susp {
      position: absolute;
      left: 0;
      bottom: 0;
      width: 5px;
      background: rgb(0 0 0 / 0.45);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Wheels {
  readonly tires = input<PerCorner<TireState>>();
  readonly wheels = input<PerCorner<WheelState>>();
  readonly suspension = input<PerCorner<SuspensionState>>();

  /** Suspension range seen so far, per corner, for games that report metres. */
  private readonly ranges = linkedSignal<
    PerCorner<SuspensionState> | undefined,
    Partial<PerCorner<Range>>
  >({
    source: this.suspension,
    computation: (suspension, previous) => {
      const ranges = { ...(previous?.value ?? {}) };
      for (const corner of CORNERS) {
        const m = suspension?.[corner]?.travelM;
        if (m === undefined) continue;
        const r = ranges[corner];
        ranges[corner] = r
          ? { min: Math.min(r.min, m), max: Math.max(r.max, m) }
          : { min: m, max: m };
      }
      return ranges;
    },
  });

  protected readonly view = computed(() =>
    CORNERS.map((corner) => {
      const tire = this.tires()?.[corner];
      const wheel = this.wheels()?.[corner];
      const temp = tire?.tempC;
      return {
        corner,
        label: LABELS[corner],
        band: tireTempBand(temp),
        temp: temp === undefined ? undefined : Math.round(temp),
        pressure:
          tire?.pressureKpa === undefined
            ? undefined
            : Math.round(tire.pressureKpa),
        wear: tire?.wearNorm === undefined ? undefined : percent(tire.wearNorm),
        brake:
          wheel?.brakeTempC === undefined
            ? undefined
            : Math.round(wheel.brakeTempC),
        brakeBand: brakeTempBand(wheel?.brakeTempC),
        slip: slipState(wheel?.slip),
        suspension: suspensionPercent(
          this.suspension()?.[corner],
          this.ranges()[corner],
        ),
      };
    }),
  );
}
