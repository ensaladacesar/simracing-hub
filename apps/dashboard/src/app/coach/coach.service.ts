import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  API_PREFIX,
  type PracticePlan,
  type PracticePlanFocus,
} from '@simracing/telemetry-core';
import { firstValueFrom } from 'rxjs';

export interface DecidePracticePlan {
  status: 'accepted' | 'rejected';
  /** Present when the driver edited the plan before accepting it. */
  summary?: string;
  focus?: PracticePlanFocus[];
}

/** REST calls for the AI coach's practice plans. */
@Injectable({ providedIn: 'root' })
export class CoachService {
  private readonly http = inject(HttpClient);

  requestPlan(sessionId: string): Promise<PracticePlan> {
    return firstValueFrom(
      this.http.post<PracticePlan>(
        `${API_PREFIX}/sessions/${sessionId}/coach`,
        {},
      ),
    );
  }

  getPlan(id: string): Promise<PracticePlan> {
    return firstValueFrom(
      this.http.get<PracticePlan>(`${API_PREFIX}/coach/plans/${id}`),
    );
  }

  decidePlan(id: string, decision: DecidePracticePlan): Promise<PracticePlan> {
    return firstValueFrom(
      this.http.put<PracticePlan>(`${API_PREFIX}/coach/plans/${id}`, decision),
    );
  }
}

export function coachErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 503) {
      return 'El coach de IA no está disponible en este servidor.';
    }
    if (err.status === 429) {
      return 'Se alcanzó el límite mensual de IA para tu cuenta.';
    }
    if (err.status === 422) {
      return 'Esta sesión no tiene pista asociada: no se puede generar un plan.';
    }
    if (err.status === 404) return 'No se encontró el plan de práctica.';
    if (err.status === 409) return 'Este plan ya había sido decidido.';
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}
