import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ReferenceLap, SessionDetail as Session } from '@simracing/telemetry-core';
import { formatLapTime } from '../telemetry/format';
import { SessionsService } from './sessions.service';

@Component({
  selector: 'app-session-detail',
  imports: [RouterLink],
  template: `
    @if (loading()) {
      <p class="muted">Cargando…</p>
    } @else if (session(); as s) {
      <h1>{{ s.game }} · {{ s.trackId ?? 'pista desconocida' }}</h1>

      @if (s.trackId) {
        <a class="coach-link" [routerLink]="['/sessions', s.id, 'coach']"
          >Pedir plan de práctica</a
        >
      }

      <table>
        <thead>
          <tr>
            <th>Vuelta</th>
            <th>Tiempo</th>
            <th>Válida</th>
            <th></th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (lap of s.laps; track lap.lapNumber) {
            <tr [class.reference]="isReference(lap.lapNumber)">
              <td>{{ lap.lapNumber }}</td>
              <td class="digits">{{ formatLapTime(lap.lapTimeS) }}</td>
              <td>{{ lap.valid === false ? 'no' : 'sí' }}</td>
              <td>
                <a [routerLink]="['/sessions', s.id, 'laps', lap.lapNumber]"
                  >Ver delta</a
                >
              </td>
              <td>
                @if (isReference(lap.lapNumber)) {
                  <span class="muted">vuelta de referencia</span>
                } @else if (s.trackId) {
                  <button type="button" (click)="markReference(s, lap.lapNumber)">
                    Marcar como referencia
                  </button>
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    } @else {
      <p class="muted">Sesión no encontrada.</p>
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 60rem;
      margin: 2rem auto;
      padding: 0 1rem;
    }
    h1 {
      margin: 0 0 1rem;
      font-size: 1.3rem;
    }
    .muted {
      color: var(--muted);
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 0.5rem 0.75rem;
      text-align: left;
      border-bottom: 1px solid var(--track);
    }
    th {
      color: var(--muted);
      font-weight: 500;
    }
    tr.reference {
      background: color-mix(in srgb, var(--green) 12%, transparent);
    }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    .coach-link {
      display: inline-block;
      margin-bottom: 1rem;
    }
    .digits {
      font-family: var(--font-digits);
    }
    button {
      padding: 0.3rem 0.6rem;
      border: 1px solid var(--track);
      border-radius: 0.4rem;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDetailPage {
  private readonly sessionsService = inject(SessionsService);
  private readonly route = inject(ActivatedRoute);

  protected readonly formatLapTime = formatLapTime;
  protected readonly loading = signal(true);
  protected readonly session = signal<Session | null>(null);
  protected readonly reference = signal<ReferenceLap | null>(null);

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.loading.set(false);
      return;
    }
    void this.load(id);
  }

  private async load(id: string): Promise<void> {
    try {
      const session = await this.sessionsService.getSession(id);
      this.session.set(session);
      if (session.trackId) {
        this.reference.set(
          await this.sessionsService.getReferenceLap(session.trackId),
        );
      }
    } finally {
      this.loading.set(false);
    }
  }

  protected isReference(lapNumber: number): boolean {
    const ref = this.reference();
    const session = this.session();
    return (
      ref !== null &&
      session !== null &&
      ref.sessionId === session.id &&
      ref.lapNumber === lapNumber
    );
  }

  protected async markReference(session: Session, lapNumber: number): Promise<void> {
    if (!session.trackId) return;
    const reference: ReferenceLap = { sessionId: session.id, lapNumber };
    await this.sessionsService.setReferenceLap(session.trackId, reference);
    this.reference.set(reference);
  }
}
