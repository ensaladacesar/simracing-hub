import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { ReferenceLap, SessionDetail } from '@simracing/telemetry-core';
import { SessionDetailPage } from './session-detail';
import { SessionsService } from './sessions.service';

const session: SessionDetail = {
  id: 's1',
  game: 'forza-horizon',
  trackId: 'goliath',
  startedAt: '2026-12-01T00:00:00Z',
  lapCount: 2,
  laps: [
    { lapNumber: 1, lapTimeS: 95.2, completedAt: '2026-12-01T00:02:00Z' },
    {
      lapNumber: 2,
      lapTimeS: 94.1,
      completedAt: '2026-12-01T00:04:00Z',
      valid: false,
    },
  ],
};

function activatedRoute(id: string | null) {
  return {
    snapshot: { paramMap: convertToParamMap(id === null ? {} : { id }) },
  };
}

describe('SessionDetailPage', () => {
  let sessionsService: {
    getSession: ReturnType<typeof vi.fn>;
    getReferenceLap: ReturnType<typeof vi.fn>;
    setReferenceLap: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    sessionsService = {
      getSession: vi.fn(),
      getReferenceLap: vi.fn().mockResolvedValue(null),
      setReferenceLap: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionsService, useValue: sessionsService },
      ],
    });
  });

  async function render(id: string | null = 's1') {
    TestBed.overrideProvider(ActivatedRoute, { useValue: activatedRoute(id) });
    const fixture = TestBed.createComponent(SessionDetailPage);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('shows a loading state, then the session once it resolves', async () => {
    let resolve!: (s: SessionDetail) => void;
    sessionsService.getSession.mockReturnValue(
      new Promise((r) => (resolve = r)),
    );
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Cargando');

    resolve(session);
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('forza-horizon');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('shows "not found" when there is no :id in the route', async () => {
    const fixture = await render(null);
    expect(sessionsService.getSession).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'no encontrada',
    );
  });

  it('marks a lap as the reference lap and shows the badge for it', async () => {
    sessionsService.getSession.mockResolvedValue(session);
    const fixture = await render();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const markButtons = Array.from(el.querySelectorAll('button')).filter(
      (b) => b.textContent?.includes('Marcar como referencia'),
    );
    expect(markButtons).toHaveLength(2);

    markButtons[0].click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(sessionsService.setReferenceLap).toHaveBeenCalledWith('goliath', {
      sessionId: 's1',
      lapNumber: 1,
    } satisfies ReferenceLap);
    expect(el.textContent).toContain('vuelta de referencia');
  });
});
