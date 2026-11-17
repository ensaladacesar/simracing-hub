import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-user-menu',
  template: `
    @if (auth.user(); as user) {
      <span class="name" [title]="user.email">{{ user.displayName }}</span>
      <button type="button" (click)="logout()">Salir</button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.9rem;
    }
    .name {
      color: var(--muted);
    }
    button {
      padding: 0.35rem 0.7rem;
      border: 1px solid var(--track);
      border-radius: 0.4rem;
      background: transparent;
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserMenu {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
