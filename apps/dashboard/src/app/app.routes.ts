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
  {
    path: 'sessions',
    title: 'Sesiones · SimRacing Hub',
    canActivate: [requireAuth],
    loadComponent: () =>
      import('./sessions/session-list').then((m) => m.SessionList),
  },
  {
    path: 'sessions/:id',
    title: 'Sesión · SimRacing Hub',
    canActivate: [requireAuth],
    loadComponent: () =>
      import('./sessions/session-detail').then((m) => m.SessionDetailPage),
  },
  {
    path: 'sessions/:id/laps/:lap',
    title: 'Delta de vuelta · SimRacing Hub',
    canActivate: [requireAuth],
    loadComponent: () => import('./sessions/lap-delta').then((m) => m.LapDelta),
  },
  {
    path: 'sessions/:id/coach',
    title: 'Plan de práctica · SimRacing Hub',
    canActivate: [requireAuth],
    loadComponent: () => import('./coach/coach-plan').then((m) => m.CoachPlan),
  },
  { path: '**', redirectTo: '' },
];
