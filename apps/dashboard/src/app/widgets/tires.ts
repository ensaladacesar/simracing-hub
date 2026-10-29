import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {
  CORNERS,
  type Corner,
  type PerCorner,
  type SuspensionState,
  type TireState,
} from '@simracing/telemetry-core';
import { percent, tireTempBand } from '../telemetry/format';

const LABELS: Record<Corner, string> = {
  fl: 'DI',
  fr: 'DD',
  rl: 'TI',
  rr: 'TD',
};

/** Four tires seen from above: temperature color, plus wear and pressure when available. */
@Component({
  selector: 'app-tires',
  template: `
    @for (tire of view(); track tire.corner) {
      <div class="tire" [attr.data-band]="tire.band">
        <span class="corner">{{ tire.label }}</span>
        <span class="temp">{{ tire.temp }}</span>
        @if (tire.wear !== undefined) {
          <span class="extra">Desg {{ tire.wear }}%</span>
        }
        @if (tire.pressure !== undefined) {
          <span class="extra">{{ tire.pressure }} kPa</span>
        }
        <div class="susp" [style.height.%]="tire.suspension"></div>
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
    .tire {
      position: relative;
      display: grid;
      align-content: center;
      justify-items: center;
      width: 100%;
      height: 100%;
      min-height: 5rem;
      aspect-ratio: 3 / 4;
      border-radius: 0.8rem;
      background: var(--band);
      color: #0d0f12;
      overflow: hidden;
    }
    .tire[data-band='cold'] {
      --band: #4fc3f7;
    }
    .tire[data-band='cool'] {
      --band: #80deea;
    }
    .tire[data-band='optimal'] {
      --band: #69f0ae;
    }
    .tire[data-band='warm'] {
      --band: #ffd740;
    }
    .tire[data-band='hot'] {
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
    .extra {
      font-size: 0.75rem;
      font-weight: 600;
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
export class Tires {
  readonly tires = input<PerCorner<TireState>>();
  readonly suspension = input<PerCorner<SuspensionState>>();

  protected readonly view = computed(() =>
    CORNERS.map((corner) => {
      const tire = this.tires()?.[corner];
      const temp = tire?.tempC;
      return {
        corner,
        label: LABELS[corner],
        band: tireTempBand(temp),
        temp: temp === undefined ? '–' : `${Math.round(temp)}°`,
        wear: tire?.wearNorm === undefined ? undefined : percent(tire.wearNorm),
        pressure:
          tire?.pressureKpa === undefined
            ? undefined
            : Math.round(tire.pressureKpa),
        suspension: percent(this.suspension()?.[corner]?.travelNorm),
      };
    }),
  );
}
