import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { TelemetryService } from '../telemetry/telemetry.service';

type Status = 'live' | 'idle' | 'connecting' | 'reconnecting';

const TEXT: Record<Status, string> = {
  live: 'En vivo',
  idle: 'Sin datos del juego',
  connecting: 'Conectando…',
  reconnecting: 'Reconectando…',
};

@Component({
  selector: 'app-connection-status',
  template: `
    <span class="dot" [attr.data-status]="status()"></span>
    <span>{{ text() }}</span>
    @if (status() === 'live') {
      <span class="hz">{{ telemetry.frameRate() }} Hz</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.9rem;
    }
    .dot {
      width: 0.7rem;
      height: 0.7rem;
      border-radius: 50%;
      background: var(--muted);
    }
    .dot[data-status='live'] {
      background: var(--green);
      box-shadow: 0 0 8px var(--green);
    }
    .dot[data-status='idle'] {
      background: var(--yellow);
    }
    .dot[data-status='reconnecting'] {
      background: var(--red);
    }
    .hz {
      font-family: var(--font-digits);
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionStatus {
  protected readonly telemetry = inject(TelemetryService);

  protected readonly status = computed<Status>(() => {
    const connection = this.telemetry.connection();
    if (connection !== 'open') return connection;
    return this.telemetry.stale() ? 'idle' : 'live';
  });
  protected readonly text = computed(() => TEXT[this.status()]);
}
