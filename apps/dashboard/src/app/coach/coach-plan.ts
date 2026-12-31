import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { PracticePlan, PracticePlanFocus } from '@simracing/telemetry-core';
import { coachErrorMessage, CoachService } from './coach.service';

type FocusGroup = ReturnType<typeof buildFocusGroup>;

function buildFocusGroup(fb: NonNullableFormBuilder, focus: PracticePlanFocus) {
  return fb.group({
    cornerIndex: [focus.cornerIndex],
    action: [focus.action, Validators.required],
  });
}

@Component({
  selector: 'app-coach-plan',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <a [routerLink]="['/sessions', sessionId]">&larr; volver a la sesión</a>

    @if (loading()) {
      <p class="muted">Generando tu plan de práctica…</p>
    } @else if (error(); as e) {
      <p class="error" role="alert">{{ e }}</p>
    } @else if (plan(); as p) {
      <h1>
        Plan de práctica · {{ p.trackId }}
        <span class="status" [class]="p.status">{{ statusLabel(p.status) }}</span>
      </h1>

      @if (editing()) {
        <form [formGroup]="editForm">
          <label>
            Resumen
            <textarea formControlName="summary" rows="2"></textarea>
          </label>
          <div formArrayName="focus">
            @for (group of editForm.controls.focus.controls; track $index) {
              <div class="focus-row" [formGroupName]="$index">
                <label>
                  Curva {{ group.controls.cornerIndex.value }}
                  <input
                    formControlName="action"
                    [attr.aria-label]="
                      'Acción para la curva ' + group.controls.cornerIndex.value
                    "
                  />
                </label>
              </div>
            }
          </div>
        </form>
        <div class="actions">
          <button type="button" (click)="cancelEditing()" [disabled]="busy()">
            Cancelar
          </button>
          <button
            type="button"
            (click)="saveAndAccept()"
            [disabled]="busy() || editForm.invalid"
          >
            {{ busy() ? 'Guardando…' : 'Guardar y aceptar' }}
          </button>
        </div>
      } @else {
        <p class="summary">{{ p.summary }}</p>
        <table>
          <thead>
            <tr>
              <th>Curva</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            @for (focus of p.focus; track focus.cornerIndex) {
              <tr>
                <td>{{ focus.cornerIndex }}</td>
                <td>{{ focus.action }}</td>
              </tr>
            }
          </tbody>
        </table>

        @if (p.status === 'proposed') {
          <div class="actions">
            <button type="button" (click)="startEditing(p)" [disabled]="busy()">
              Editar
            </button>
            <button type="button" (click)="accept()" [disabled]="busy()">
              {{ busy() ? 'Guardando…' : 'Aceptar' }}
            </button>
            <button type="button" (click)="reject()" [disabled]="busy()">
              {{ busy() ? 'Guardando…' : 'Rechazar' }}
            </button>
          </div>
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 60rem;
      margin: 2rem auto;
      padding: 0 1rem;
    }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    h1 {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      font-size: 1.2rem;
    }
    .muted {
      color: var(--muted);
    }
    .error {
      color: var(--red);
    }
    .status {
      font-size: 0.75rem;
      font-weight: 500;
      padding: 0.15rem 0.5rem;
      border-radius: 1rem;
      background: color-mix(in srgb, var(--muted) 20%, transparent);
      color: var(--muted);
    }
    .status.accepted {
      background: color-mix(in srgb, var(--green) 20%, transparent);
      color: var(--green);
    }
    .status.rejected {
      background: color-mix(in srgb, var(--red) 20%, transparent);
      color: var(--red);
    }
    .summary {
      font-size: 1rem;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 1rem;
    }
    th,
    td {
      padding: 0.4rem 0.6rem;
      text-align: left;
      border-bottom: 1px solid var(--track);
    }
    th {
      color: var(--muted);
      font-weight: 500;
    }
    form label {
      display: grid;
      gap: 0.3rem;
      font-size: 0.85rem;
      color: var(--muted);
      margin-bottom: 0.75rem;
    }
    textarea {
      width: 100%;
      font: inherit;
      background: var(--panel);
      color: var(--text);
      border: 1px solid var(--track);
      border-radius: 0.4rem;
      padding: 0.5rem;
      resize: vertical;
    }
    .focus-row {
      margin-bottom: 0.5rem;
    }
    .focus-row label {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .focus-row input {
      flex: 1;
      font: inherit;
      background: var(--panel);
      color: var(--text);
      border: 1px solid var(--track);
      border-radius: 0.4rem;
      padding: 0.4rem 0.6rem;
    }
    .actions {
      display: flex;
      gap: 0.5rem;
      margin-top: 1rem;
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
    button:disabled {
      opacity: 0.6;
      cursor: default;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachPlan {
  private readonly coachService = inject(CoachService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly sessionId: string;

  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly plan = signal<PracticePlan | null>(null);
  protected readonly editing = signal(false);

  protected readonly editForm = this.fb.group({
    summary: ['', Validators.required],
    focus: this.fb.array<FocusGroup>([]),
  });

  constructor() {
    this.sessionId = this.route.snapshot.paramMap.get('id') ?? '';
    void this.init();
  }

  private async init(): Promise<void> {
    const planId = this.route.snapshot.queryParamMap.get('plan');
    try {
      const plan = planId
        ? await this.coachService.getPlan(planId)
        : await this.coachService.requestPlan(this.sessionId);
      this.plan.set(plan);
      if (!planId) {
        // So reloading this page fetches the existing plan instead of
        // requesting (and paying for) a new one.
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { plan: plan.id },
          replaceUrl: true,
        });
      }
    } catch (err) {
      this.error.set(coachErrorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected statusLabel(status: PracticePlan['status']): string {
    if (status === 'accepted') return 'aceptado';
    if (status === 'rejected') return 'rechazado';
    return 'propuesto';
  }

  protected startEditing(plan: PracticePlan): void {
    this.editForm.setControl(
      'focus',
      this.fb.array(plan.focus.map((f) => buildFocusGroup(this.fb, f))),
    );
    this.editForm.patchValue({ summary: plan.summary });
    this.editing.set(true);
  }

  protected cancelEditing(): void {
    this.editing.set(false);
  }

  protected async accept(): Promise<void> {
    await this.decide({ status: 'accepted' });
  }

  protected async reject(): Promise<void> {
    await this.decide({ status: 'rejected' });
  }

  protected async saveAndAccept(): Promise<void> {
    if (this.editForm.invalid) return;
    const { summary, focus } = this.editForm.getRawValue();
    await this.decide({ status: 'accepted', summary, focus });
  }

  private async decide(decision: {
    status: 'accepted' | 'rejected';
    summary?: string;
    focus?: PracticePlanFocus[];
  }): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.plan.set(await this.coachService.decidePlan(plan.id, decision));
      this.editing.set(false);
    } catch (err) {
      this.error.set(coachErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
