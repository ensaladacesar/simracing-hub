import { Route } from '@angular/router';
import { guestOnly, requireAuth } from './auth/guards';

export const appRoutes: Route[] = [
  {
    path: 'login',
    title: 'Entrar · SimRacing Hub',
    canActivate: [guestOnly],
    loadComponent: () => import('./auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'setup',
    title: 'Configuración inicial · SimRacing Hub',
    canActivate: [guestOnly],
    loadComponent: () => import('./auth/setup-page').then((m) => m.SetupPage),
  },
  {
    path: '',
    title: 'SimRacing Hub',
    canActivate: [requireAuth],
    loadComponent: () =>
      import('./live/live-dashboard').then((m) => m.LiveDashboard),
  },
  { path: '**', redirectTo: '' },
];
