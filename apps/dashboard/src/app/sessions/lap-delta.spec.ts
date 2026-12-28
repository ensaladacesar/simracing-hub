import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { LapDelta } from './lap-delta';
import { SessionsService } from './sessions.service';

function activatedRoute(id: string, lap: string) {
  return { snapshot: { paramMap: convertToParamMap({ id, lap }) } };
}

describe('LapDelta', () => {
  let sessionsService: {
    compareLap: ReturnType<typeof vi.fn>;
    getLapSamples: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    sessionsService = { compareLap: vi.fn(), getLapSamples: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionsService, useValue: sessionsService },
        {
          provide: ActivatedRoute,
          useValue: activatedRoute('s1', '2'),
        },
      ],
    });
  });

  // jsdom has no canvas, so the comparison-found branch (which renders the
  // ECharts delta/track-map charts) isn't covered here — only the states
  // that render before any chart div appears.

  it('shows a loading state while the comparison is pending', async () => {
    sessionsService.compareLap.mockReturnValue(
      new Promise(() => {
        /* never resolves: keeps the component in its loading state */
      }),
    );
    sessionsService.getLapSamples.mockReturnValue(
      new Promise(() => {
        /* never resolves: keeps the component in its loading state */
      }),
    );
    const fixture = TestBed.createComponent(LapDelta);
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Cargando',
    );
  });

  it('shows an error message when the comparison fails (e.g. no reference lap yet)', async () => {
    sessionsService.compareLap.mockRejectedValue(new Error('404'));
    sessionsService.getLapSamples.mockResolvedValue([]);
    const fixture = TestBed.createComponent(LapDelta);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No se pudo comparar esta vuelta');
    expect(el.textContent).toContain('volver a la sesión');
  });

  it('always shows the back-to-session link', async () => {
    sessionsService.compareLap.mockReturnValue(
      new Promise(() => {
        /* never resolves: keeps the component in its loading state */
      }),
    );
    sessionsService.getLapSamples.mockReturnValue(
      new Promise(() => {
        /* never resolves: keeps the component in its loading state */
      }),
    );
    const fixture = TestBed.createComponent(LapDelta);
    await fixture.whenStable();
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a');
    expect(link?.getAttribute('href')).toBe('/sessions/s1');
  });
});
