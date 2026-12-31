import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import type { PracticePlan } from '@simracing/telemetry-core';
import { CoachPlan } from './coach-plan';
import { CoachService } from './coach.service';

const proposed: PracticePlan = {
  id: 'plan-1',
  userId: 'user-1',
  trackId: 'monza',
  sessionId: 'session-1',
  status: 'proposed',
  summary: 'Enfócate en la curva 3.',
  focus: [{ cornerIndex: 3, action: 'Frena 10 metros antes.' }],
  proposedAt: '2026-12-01T00:00:00Z',
  edited: false,
};

function activatedRoute(sessionId: string, planId?: string) {
  return {
    snapshot: {
      paramMap: convertToParamMap({ id: sessionId }),
      queryParamMap: convertToParamMap(planId ? { plan: planId } : {}),
    },
  };
}

describe('CoachPlan', () => {
  let coachService: {
    requestPlan: ReturnType<typeof vi.fn>;
    getPlan: ReturnType<typeof vi.fn>;
    decidePlan: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    coachService = {
      requestPlan: vi.fn(),
      getPlan: vi.fn(),
      decidePlan: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CoachService, useValue: coachService },
      ],
    });
  });

  async function render(sessionId = 'session-1', planId?: string) {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: activatedRoute(sessionId, planId),
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const fixture = TestBed.createComponent(CoachPlan);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, navigate, el: fixture.nativeElement as HTMLElement };
  }

  it('requests a new plan when the route has no ?plan, then pins it in the URL', async () => {
    coachService.requestPlan.mockResolvedValue(proposed);
    const { fixture, navigate, el } = await render('session-1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(coachService.requestPlan).toHaveBeenCalledWith('session-1');
    expect(coachService.getPlan).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { plan: 'plan-1' },
        replaceUrl: true,
      }),
    );
    expect(el.textContent).toContain('Enfócate en la curva 3.');
  });

  it('fetches the existing plan when ?plan is present, without requesting a new one', async () => {
    coachService.getPlan.mockResolvedValue(proposed);
    const { fixture, el } = await render('session-1', 'plan-1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(coachService.getPlan).toHaveBeenCalledWith('plan-1');
    expect(coachService.requestPlan).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enfócate en la curva 3.');
  });

  it('shows a mapped error message when the request fails', async () => {
    coachService.requestPlan.mockRejectedValue(
      new HttpErrorResponse({ status: 422 }),
    );
    const { fixture, el } = await render('session-1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('no tiene pista asociada');
  });

  it('accepts a plan as proposed', async () => {
    coachService.getPlan.mockResolvedValue(proposed);
    coachService.decidePlan.mockResolvedValue({
      ...proposed,
      status: 'accepted',
    });
    const { fixture, el } = await render('session-1', 'plan-1');
    await fixture.whenStable();
    fixture.detectChanges();

    const accept = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Aceptar'),
    );
    accept?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(coachService.decidePlan).toHaveBeenCalledWith('plan-1', {
      status: 'accepted',
    });
    expect(el.textContent).toContain('aceptado');
    expect(el.querySelectorAll('.actions button')).toHaveLength(0);
  });

  it('rejects a plan as proposed', async () => {
    coachService.getPlan.mockResolvedValue(proposed);
    coachService.decidePlan.mockResolvedValue({
      ...proposed,
      status: 'rejected',
    });
    const { fixture, el } = await render('session-1', 'plan-1');
    await fixture.whenStable();
    fixture.detectChanges();

    const reject = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Rechazar'),
    );
    reject?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(coachService.decidePlan).toHaveBeenCalledWith('plan-1', {
      status: 'rejected',
    });
    expect(el.textContent).toContain('rechazado');
  });

  it('lets the driver edit the focus before accepting', async () => {
    coachService.getPlan.mockResolvedValue(proposed);
    coachService.decidePlan.mockResolvedValue({
      ...proposed,
      status: 'accepted',
      summary: 'Resumen editado.',
      focus: [{ cornerIndex: 3, action: 'Acción editada.' }],
      edited: true,
    });
    const { fixture, el } = await render('session-1', 'plan-1');
    await fixture.whenStable();
    fixture.detectChanges();

    const edit = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Editar'),
    );
    edit?.click();
    fixture.detectChanges();

    const actionInput = el.querySelector(
      '.focus-row input',
    ) as HTMLInputElement;
    actionInput.value = 'Acción editada.';
    actionInput.dispatchEvent(new Event('input'));
    const summaryInput = el.querySelector('textarea') as HTMLTextAreaElement;
    summaryInput.value = 'Resumen editado.';
    summaryInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const save = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Guardar y aceptar'),
    );
    save?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(coachService.decidePlan).toHaveBeenCalledWith('plan-1', {
      status: 'accepted',
      summary: 'Resumen editado.',
      focus: [{ cornerIndex: 3, action: 'Acción editada.' }],
    });
    expect(el.textContent).toContain('Resumen editado.');
  });
});
