import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PracticePlan } from '@simracing/telemetry-core';
import { CoachService } from './coach.service';

const plan: PracticePlan = {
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

describe('CoachService', () => {
  let service: CoachService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CoachService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('requestPlan posts to the session coach route', async () => {
    const result = service.requestPlan('session-1');
    const req = http.expectOne('/api/sessions/session-1/coach');
    expect(req.request.method).toBe('POST');
    req.flush(plan);
    expect(await result).toEqual(plan);
  });

  it('getPlan fetches by plan id', async () => {
    const result = service.getPlan('plan-1');
    const req = http.expectOne('/api/coach/plans/plan-1');
    expect(req.request.method).toBe('GET');
    req.flush(plan);
    expect(await result).toEqual(plan);
  });

  it('decidePlan puts the decision to the plan route', async () => {
    const result = service.decidePlan('plan-1', { status: 'accepted' });
    const req = http.expectOne('/api/coach/plans/plan-1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ status: 'accepted' });
    req.flush({ ...plan, status: 'accepted' });
    expect((await result).status).toBe('accepted');
  });
});
