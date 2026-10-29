import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  {
    path: '',
    title: 'SimRacing Hub',
    loadComponent: () =>
      import('./live/live-dashboard').then((m) => m.LiveDashboard),
  },
  { path: '**', redirectTo: '' },
];
