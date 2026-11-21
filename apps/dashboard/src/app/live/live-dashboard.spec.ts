import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import type { TelemetryFrame } from '@simracing/telemetry-core';
import { Dial } from '../gauges/dial';
import { TelemetryService } from '../telemetry/telemetry.service';
import { LiveDashboard } from './live-dashboard';

describe('LiveDashboard', () => {
  const frame = signal<TelemetryFrame | undefined>(undefined);

  beforeEach(() => {
    const telemetry = {
      frame,
      connection: signal('open'),
      stale: signal(false),
      frameRate: signal(60),
      games: signal(['forza-horizon']),
      activeGame: signal('forza-horizon'),
      selectedGame: signal(null),
      sources: signal([]),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { user: signal({ displayName: 'Ana', email: 'a@b.c' }) },
        },
      ],
    });
    // The live page provides its own TelemetryService: replace it there.
    TestBed.overrideComponent(LiveDashboard, {
      set: { providers: [{ provide: TelemetryService, useValue: telemetry }] },
    });
    // jsdom has no canvas: without the .chart element ECharts never starts.
    TestBed.overrideComponent(Dial, { set: { template: '<ng-content />' } });
  });

  async function render() {
    const fixture = TestBed.createComponent(LiveDashboard);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders placeholders before any frame arrives', async () => {
    frame.set(undefined);
    const el = await render();
    expect(el.querySelector('app-tachometer')?.textContent).toContain('–');
    expect(el.textContent).toContain('–:––.–––');
    expect(el.textContent).toContain('En vivo');
  });

  it('renders the live frame', async () => {
    frame.set({
      game: 'forza-horizon',
      receivedAt: 0,
      isRaceOn: true,
      rpm: 6500,
      rpmMax: 8000,
      gear: 3,
      speedMps: 50,
      throttle: 1,
      brake: 0.25,
      lapNumber: 2,
      lastLapS: 83.456,
      fuelNorm: 0.5,
      tires: {
        fl: { tempC: 90 },
        fr: { tempC: 50 },
        rl: { tempC: 120 },
        rr: { tempC: 105 },
      },
    });
    const el = await render();
    expect(el.querySelector('app-tachometer')?.textContent?.trim()).toBe('3');
    expect(el.textContent).toContain('1:23.456');
    expect(el.textContent).toContain('50%');
    const bands = [...el.querySelectorAll('.wheel')].map((t) =>
      t.getAttribute('data-band'),
    );
    expect(bands).toEqual(['optimal', 'cold', 'hot', 'warm']);
    const pedals = el.querySelectorAll('app-pedals .value');
    expect([...pedals].map((p) => p.textContent?.trim())).toEqual([
      '0',
      '25',
      '100',
      '0',
    ]);
  });

  it('shows brakes, slip and suspension for a game without tyre data (WRC)', async () => {
    frame.set({
      game: 'ea-wrc',
      receivedAt: 0,
      isRaceOn: true,
      rpm: 6000,
      rpmMax: 8000,
      gear: 4,
      speedMps: 25,
      wheels: {
        fl: { brakeTempC: 455, slip: -0.8 },
        fr: { brakeTempC: 440, slip: 0 },
        rl: { brakeTempC: 210, slip: 0.4 },
        rr: { brakeTempC: 205, slip: 0 },
      },
      suspension: {
        fl: { travelM: 0.02 },
        fr: { travelM: 0.01 },
        rl: { travelM: 0 },
        rr: { travelM: 0.03 },
      },
    });
    const el = await render();
    const wheels = [...el.querySelectorAll('.wheel')];
    expect(wheels.map((w) => w.getAttribute('data-band'))).toEqual([
      'none',
      'none',
      'none',
      'none',
    ]);
    expect(wheels[0].textContent).toContain('Freno 455°');
    expect(wheels[0].querySelector('.slip')?.textContent?.trim()).toBe(
      'Bloquea',
    );
    expect(wheels[2].querySelector('.slip')?.textContent?.trim()).toBe(
      'Patina',
    );
    expect(wheels[1].querySelector('.slip')).toBeNull();
    expect(el.querySelector('.wheel .temp')).toBeNull();
  });
});
