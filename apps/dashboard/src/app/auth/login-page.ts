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
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, authErrorMessage } from './auth.service';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule],
  template: `
    <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
      <h1>SimRacing Hub</h1>
      <p class="auth-lead">Inicia sesión para ver tu telemetría.</p>

      <label>
        Email
        <input type="email" formControlName="email" autocomplete="username" />
      </label>
      <label>
        Contraseña
        <input
          type="password"
          formControlName="password"
          autocomplete="current-password"
        />
      </label>

      @if (error()) {
        <p class="auth-error" role="alert">{{ error() }}</p>
      }
      <button type="submit" [disabled]="form.invalid || busy()">
        {{ busy() ? 'Entrando…' : 'Entrar' }}
      </button>
      <p class="auth-hint">
        ¿Olvidaste la contraseña? Pídele al administrador que la restablezca.
      </p>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    const { email, password } = this.form.getRawValue();
    try {
      await this.auth.login(email, password);
      const next = this.route.snapshot.queryParamMap.get('next');
      // Only same-app paths, never an external URL.
      await this.router.navigateByUrl(next?.startsWith('/') ? next : '/');
    } catch (err) {
      this.error.set(authErrorMessage(err));
      this.form.controls.password.reset();
    } finally {
      this.busy.set(false);
    }
  }
}
