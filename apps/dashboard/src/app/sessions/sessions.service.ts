import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { LapComparison } from '@simracing/analysis';
import {
  API_PREFIX,
  type LapSample,
  type ReferenceLap,
  type SessionDetail,
  type SessionSummary,
} from '@simracing/telemetry-core';
import { firstValueFrom } from 'rxjs';

/** REST calls for session history, lap samples and reference laps. */
@Injectable({ providedIn: 'root' })
export class SessionsService {
  private readonly http = inject(HttpClient);

  listSessions(): Promise<SessionSummary[]> {
    return firstValueFrom(
      this.http.get<SessionSummary[]>(`${API_PREFIX}/sessions`),
    );
  }

  getSession(id: string): Promise<SessionDetail> {
    return firstValueFrom(
      this.http.get<SessionDetail>(`${API_PREFIX}/sessions/${id}`),
    );
  }

  getLapSamples(sessionId: string, lapNumber: number): Promise<LapSample[]> {
    return firstValueFrom(
      this.http.get<LapSample[]>(
        `${API_PREFIX}/sessions/${sessionId}/laps/${lapNumber}/samples`,
      ),
    );
  }

  /** Omit `ref` to compare against the track's marked reference lap. */
  compareLap(
    sessionId: string,
    lapNumber: number,
    ref?: string,
  ): Promise<LapComparison> {
    const params: Record<string, string> = ref ? { ref } : {};
    return firstValueFrom(
      this.http.get<LapComparison>(
        `${API_PREFIX}/sessions/${sessionId}/laps/${lapNumber}/compare`,
        { params },
      ),
    );
  }

  async getReferenceLap(trackId: string): Promise<ReferenceLap | null> {
    try {
      return await firstValueFrom(
        this.http.get<ReferenceLap>(
          `${API_PREFIX}/tracks/${encodeURIComponent(trackId)}/reference-lap`,
        ),
      );
    } catch {
      return null;
    }
  }

  setReferenceLap(
    trackId: string,
    reference: ReferenceLap,
  ): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(
        `${API_PREFIX}/tracks/${encodeURIComponent(trackId)}/reference-lap`,
        reference,
      ),
    );
  }
}
