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
    const bands = [...el.querySelectorAll('.tire')].map((t) =>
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
});
