import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { GAME_LABELS, isGameId } from '@simracing/telemetry-core';
import { TelemetryService } from '../telemetry/telemetry.service';

const AUTO = 'auto';

@Component({
  selector: 'app-game-selector',
  template: `
    <label>
      <span class="sr-only">Juego</span>
      <select
        [value]="telemetry.selectedGame() ?? auto"
        (change)="select($event)"
      >
        <option [value]="auto">Automático{{ autoSuffix() }}</option>
        @for (game of telemetry.games(); track game) {
          <option [value]="game">{{ labels[game] }}</option>
        }
      </select>
    </label>
  `,
  styles: `
    select {
      padding: 0.4rem 0.6rem;
      border: 1px solid var(--track);
      border-radius: 0.4rem;
      background: var(--panel);
      color: var(--text);
      font: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameSelector {
  protected readonly telemetry = inject(TelemetryService);
  protected readonly labels = GAME_LABELS;
  protected readonly auto = AUTO;
  protected readonly autoSuffix = computed(() => {
    const game = this.telemetry.activeGame();
    return game ? ` · ${GAME_LABELS[game]}` : '';
  });

  protected select(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.telemetry.selectedGame.set(isGameId(value) ? value : null);
  }
}
