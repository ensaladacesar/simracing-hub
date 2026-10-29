import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';
import type { Vec3 } from '@simracing/telemetry-core';

const G = 9.80665;
const MAX_G = 3;
const TRAIL = 30;
/** SVG radius for MAX_G. */
const R = 90;

export interface GPoint {
  /** Lateral g, positive to the right. */
  lat: number;
  /** Longitudinal g, positive when accelerating. */
  long: number;
}

export function toGPoint(accel: Vec3 | undefined): GPoint {
  return accel ? { lat: accel.x / G, long: accel.z / G } : { lat: 0, long: 0 };
}

/** Maps g to SVG coordinates: lateral on x, acceleration up, braking down. */
export function gToSvg({ lat, long }: GPoint): { x: number; y: number } {
  const clampG = (v: number) => Math.max(-MAX_G, Math.min(MAX_G, v));
  return { x: (clampG(lat) / MAX_G) * R, y: (-clampG(long) / MAX_G) * R };
}

@Component({
  selector: 'app-g-force',
  template: `
    <svg viewBox="-100 -100 200 200" role="img" aria-label="Círculo de G">
      @for (g of rings; track g) {
        <circle [attr.r]="(g / maxG) * radius" class="ring" />
        <text [attr.x]="3" [attr.y]="-(g / maxG) * radius - 2" class="tick">
          {{ g }}g
        </text>
      }
      <line x1="-95" y1="0" x2="95" y2="0" class="axis" />
      <line x1="0" y1="-95" x2="0" y2="95" class="axis" />
      <polyline [attr.points]="trailPoints()" class="trail" />
      <circle [attr.cx]="dot().x" [attr.cy]="dot().y" r="6" class="dot" />
    </svg>
    <div class="readout">
      <span>Lat {{ point().lat.toFixed(2) }}</span>
      <span>Long {{ point().long.toFixed(2) }}</span>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      gap: 0.25rem;
      justify-items: center;
      height: 100%;
    }
    svg {
      width: 100%;
      height: 100%;
      max-width: 16rem;
    }
    .ring {
      fill: none;
      stroke: var(--track);
      stroke-width: 1.5;
    }
    .axis {
      stroke: var(--track);
    }
    .tick {
      fill: var(--muted);
      font-size: 8px;
    }
    .trail {
      fill: none;
      stroke: var(--accent);
      stroke-opacity: 0.45;
      stroke-width: 2;
    }
    .dot {
      fill: var(--accent);
    }
    .readout {
      display: flex;
      gap: 1rem;
      font: 0.85rem var(--font-digits);
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GForce {
  readonly accel = input<Vec3>();

  protected readonly rings = [1, 2, 3];
  protected readonly maxG = MAX_G;
  protected readonly radius = R;

  protected readonly point = computed(() => toGPoint(this.accel()));
  protected readonly dot = computed(() => gToSvg(this.point()));

  private readonly trail = linkedSignal<{ x: number; y: number }, string[]>({
    source: this.dot,
    computation: (dot, previous) => {
      const points = previous?.value ?? [];
      return [
        ...points.slice(-(TRAIL - 1)),
        `${dot.x.toFixed(1)},${dot.y.toFixed(1)}`,
      ];
    },
  });
  protected readonly trailPoints = computed(() => this.trail().join(' '));
}
