import {
  HttpErrorResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { API_PREFIX } from '@simracing/telemetry-core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Pages that need a signed-in user (or auth disabled in development). */
export const requireAuth: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready();
  if (!auth.enabled()) return true;
  if (auth.state()?.needsSetup) return router.parseUrl('/setup');
  if (auth.user()) return true;
  return router.createUrlTree(['/login'], {
    queryParams: state.url !== '/' ? { next: state.url } : {},
  });
};

/** Login and setup pages: skip them when already signed in. */
export const guestOnly: CanActivateFn = async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready();
  if (!auth.enabled() || auth.user()) return router.parseUrl('/');
  const needsSetup = auth.state()?.needsSetup ?? false;
  const onSetup = route.routeConfig?.path === 'setup';
  if (needsSetup && !onSetup) return router.parseUrl('/setup');
  if (!needsSetup && onSetup) return router.parseUrl('/login');
  return true;
};

/** Any 401 from the API (outside the auth endpoints) sends the user to login. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        !req.url.startsWith(`${API_PREFIX}/auth/`)
      ) {
        auth.markSignedOut();
        void router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};
