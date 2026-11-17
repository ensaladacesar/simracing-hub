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
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { Router } from '@angular/router';
import { PASSWORD_MIN_LENGTH } from '@simracing/telemetry-core';
import { AuthService, authErrorMessage } from './auth.service';

const passwordsMatch = (group: AbstractControl): ValidationErrors | null =>
  group.get('password')?.value === group.get('confirm')?.value
    ? null
    : { mismatch: true };

/** First run: creates the admin account. */
@Component({
  selector: 'app-setup-page',
  imports: [ReactiveFormsModule],
  template: `
    <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
      <h1>Bienvenido</h1>
      <p class="auth-lead">
        Crea la cuenta de administrador. Después podrás invitar a otras
        personas.
      </p>

      <label>
        Nombre
        <input formControlName="displayName" autocomplete="name" />
      </label>
      <label>
        Email
        <input type="email" formControlName="email" autocomplete="username" />
      </label>
      <label>
        Contraseña (mínimo {{ minLength }} caracteres)
        <input
          type="password"
          formControlName="password"
          autocomplete="new-password"
        />
      </label>
      <label>
        Repite la contraseña
        <input
          type="password"
          formControlName="confirm"
          autocomplete="new-password"
        />
      </label>

      @if (form.hasError('mismatch') && form.controls.confirm.dirty) {
        <p class="auth-error">Las contraseñas no coinciden.</p>
      }
      @if (error()) {
        <p class="auth-error" role="alert">{{ error() }}</p>
      }
      <button type="submit" [disabled]="form.invalid || busy()">
        {{ busy() ? 'Creando…' : 'Crear cuenta' }}
      </button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly minLength = PASSWORD_MIN_LENGTH;
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      displayName: ['', [Validators.required, Validators.maxLength(60)]],
      email: ['', [Validators.required, Validators.email]],
      password: [
        '',
        [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH)],
      ],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    const { displayName, email, password } = this.form.getRawValue();
    try {
      await this.auth.setup({ displayName, email, password });
      await this.router.navigateByUrl('/');
    } catch (err) {
      this.error.set(authErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
