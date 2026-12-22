import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  computed,
  inject,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { TelemetryFrame } from '@simracing/telemetry-core';
import { TelemetryService } from '../telemetry/telemetry.service';
import { speedKmh } from '../telemetry/format';
import {
  holdGearThroughShift,
  type GearDisplayState,
} from '../telemetry/gear-display';
import { ConnectionStatus } from '../widgets/connection-status';
import { GForce } from '../widgets/g-force';
import { GameSelector } from '../widgets/game-selector';
import { LapInfo } from '../widgets/lap-info';
import { Pedals } from '../widgets/pedals';
import { ShiftLights } from '../widgets/shift-lights';
import { Speedometer } from '../widgets/speedometer';
import { Tachometer } from '../widgets/tachometer';
import { Wheels } from '../widgets/wheels';
import { UserMenu } from '../widgets/user-menu';

const FALLBACK_RPM_MAX = 8000;

@Component({
  selector: 'app-live-dashboard',
  imports: [
    ConnectionStatus,
    GForce,
    GameSelector,
    LapInfo,
    Pedals,
    RouterLink,
    ShiftLights,
    Speedometer,
    Tachometer,
    Wheels,
    UserMenu,
  ],
  // One socket per visit to this page; closed when leaving it (or logging out).
  providers: [TelemetryService],
  templateUrl: './live-dashboard.html',
  styleUrl: './live-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveDashboard {
  protected readonly telemetry = inject(TelemetryService);
  protected readonly frame = this.telemetry.frame;

  protected readonly rpm = computed(() => this.frame()?.rpm ?? 0);
  protected readonly rpmMax = computed(() => {
    const max = this.frame()?.rpmMax;
    return max && max > 0 ? max : FALLBACK_RPM_MAX;
  });
  protected readonly kmh = computed(() => speedKmh(this.frame()?.speedMps));
  /** Gear for display, without the instant of neutral in every shift. */
  private readonly gearDisplay = linkedSignal<
    TelemetryFrame | undefined,
    GearDisplayState
  >({
    source: this.frame,
    computation: (frame, previous) =>
      holdGearThroughShift(
        previous?.value,
        frame?.gear,
        frame?.speedMps,
        frame?.receivedAt ?? 0,
      ),
  });
  protected readonly gear = computed(() => this.gearDisplay().shown);

  constructor() {
    keepScreenOn(inject(DOCUMENT), inject(DestroyRef));
  }
}

/**
 * Asks the browser to keep a tablet or phone screen awake while the dashboard
 * is open. Needs a secure context (HTTPS or localhost); elsewhere it is a no-op.
 */
function keepScreenOn(doc: Document, destroyRef: DestroyRef): void {
  const wakeLock = doc.defaultView?.navigator.wakeLock;
  if (!wakeLock) return;
  let sentinel: WakeLockSentinel | undefined;
  const request = () => {
    if (doc.visibilityState !== 'visible') return;
    wakeLock.request('screen').then(
      (s) => (sentinel = s),
      () => undefined,
    );
  };
  // The lock is released when the tab is hidden; take it again on return.
  doc.addEventListener('visibilitychange', request);
  request();
  destroyRef.onDestroy(() => {
    doc.removeEventListener('visibilitychange', request);
    void sentinel?.release();
  });
}
