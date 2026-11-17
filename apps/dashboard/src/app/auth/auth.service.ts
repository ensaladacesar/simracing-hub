import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  API_PREFIX,
  type AuthState,
  type AuthUser,
} from '@simracing/telemetry-core';
import { firstValueFrom } from 'rxjs';

/** Session state for the whole app; the cookie itself is httpOnly. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly _state = signal<AuthState | undefined>(undefined);
  /** undefined = not loaded yet, null = signed out. */
  private readonly _user = signal<AuthUser | null | undefined>(undefined);
  private loading?: Promise<void>;

  readonly state = this._state.asReadonly();
  readonly user = this._user.asReadonly();
  readonly enabled = computed(() => this._state()?.authEnabled ?? true);

  /** Loads the auth state and current user once; later calls reuse it. */
  ready(): Promise<void> {
    this.loading ??= this.load();
    return this.loading;
  }

  async login(email: string, password: string): Promise<void> {
    const user = await firstValueFrom(
      this.http.post<AuthUser>(`${API_PREFIX}/auth/login`, { email, password }),
    );
    this._user.set(user);
  }

  async setup(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<void> {
    const user = await firstValueFrom(
      this.http.post<AuthUser>(`${API_PREFIX}/auth/setup`, input),
    );
    this._state.update((s) => (s ? { ...s, needsSetup: false } : s));
    this._user.set(user);
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.http.post(`${API_PREFIX}/auth/logout`, {}));
    } finally {
      this._user.set(null);
    }
  }

  /** Re-checks the session with the server (e.g. after the socket drops). */
  async check(): Promise<boolean> {
    if (!this.enabled()) return true;
    this._user.set(await this.fetchUser());
    return this._user() !== null;
  }

  /** Called when any request comes back 401. */
  markSignedOut(): void {
    this._user.set(null);
  }

  private async load(): Promise<void> {
    const state = await firstValueFrom(
      this.http.get<AuthState>(`${API_PREFIX}/auth/state`),
    );
    this._state.set(state);
    this._user.set(
      state.authEnabled && !state.needsSetup ? await this.fetchUser() : null,
    );
  }

  private async fetchUser(): Promise<AuthUser | null> {
    try {
      return await firstValueFrom(
        this.http.get<AuthUser>(`${API_PREFIX}/auth/me`),
      );
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) return null;
      throw err;
    }
  }
}

/** Human message for a failed auth request. */
export function authErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 401) return 'Email o contraseña incorrectos.';
    if (err.status === 429) return 'Demasiados intentos. Espera unos minutos.';
    if (err.status === 400) return 'Revisa los datos del formulario.';
    if (err.status === 409) return 'La cuenta inicial ya fue creada.';
    if (err.status === 0) return 'No hay conexión con el servidor.';
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}
