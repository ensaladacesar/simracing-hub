import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SessionSummary } from '@simracing/telemetry-core';
import { formatLapTime } from '../telemetry/format';
import { SessionsService } from './sessions.service';

@Component({
  selector: 'app-session-list',
  imports: [DatePipe, RouterLink],
  template: `
    <h1>Sesiones</h1>
    @if (loading()) {
      <p class="muted">Cargando…</p>
    } @else if (sessions().length === 0) {
      <p class="muted">Todavía no hay sesiones guardadas.</p>
    } @else {
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Juego</th>
            <th>Pista</th>
            <th>Vueltas</th>
            <th>Mejor vuelta</th>
          </tr>
        </thead>
        <tbody>
          @for (s of sessions(); track s.id) {
            <tr>
              <td>
                <a [routerLink]="['/sessions', s.id]">{{
                  s.startedAt | date: 'short'
                }}</a>
              </td>
              <td>{{ s.game }}</td>
              <td>{{ s.trackId ?? '–' }}</td>
              <td>{{ s.lapCount }}</td>
              <td class="digits">{{ formatLapTime(s.bestLapS) }}</td>
            </tr>
          }
        </tbody>
      </table>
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
    a {
      color: var(--accent);
      text-decoration: none;
    }
    .digits {
      font-family: var(--font-digits);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionList {
  private readonly sessionsService = inject(SessionsService);
  protected readonly formatLapTime = formatLapTime;

  protected readonly loading = signal(true);
  protected readonly sessions = signal<SessionSummary[]>([]);

  constructor() {
    this.sessionsService
      .listSessions()
      .then((sessions) => this.sessions.set(sessions))
      .finally(() => this.loading.set(false));
  }
}
