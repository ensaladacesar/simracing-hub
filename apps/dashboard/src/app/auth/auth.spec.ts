import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { authInterceptor, guestOnly, requireAuth } from './guards';
import { LoginPage } from './login-page';

@Component({ selector: 'app-test-home', template: 'home' })
class Home {}
@Component({ selector: 'app-test-setup', template: 'setup' })
class Setup {}

const user = { id: 'u1', email: 'a@b.c', displayName: 'Ana', role: 'admin' };

describe('authentication (dashboard)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Home, canActivate: [requireAuth] },
          { path: 'x', component: Home, canActivate: [requireAuth] },
          { path: 'login', component: LoginPage, canActivate: [guestOnly] },
          { path: 'setup', component: Setup, canActivate: [guestOnly] },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  /** Waits until a request for `url` has been made, then returns it. */
  async function nextRequest(url: string) {
    for (let i = 0; i < 50; i++) {
      const found = http.match(url);
      if (found.length) return found[0];
      await new Promise((r) => setTimeout(r, 0));
    }
    return http.expectOne(url); // fails with a clear message
  }

  /** Answers the requests AuthService.ready() makes. */
  async function answerState(
    state: { authEnabled: boolean; needsSetup: boolean },
    me?: typeof user | 401,
  ) {
    (await nextRequest('/api/auth/state')).flush(state);
    if (me !== undefined) {
      const req = await nextRequest('/api/auth/me');
      if (me === 401) {
        req.flush({}, { status: 401, statusText: 'Unauthorized' });
      } else {
        req.flush(me);
      }
    }
  }

  async function navigate(url: string) {
    const harness = await RouterTestingHarness.create();
    const done = harness.navigateByUrl(url);
    return { harness, done };
  }

  it('sends signed-out users to /login, keeping where they were going', async () => {
    const { done } = await navigate('/');
    await answerState({ authEnabled: true, needsSetup: false }, 401);
    await done;
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('sends everyone to /setup before the first account exists', async () => {
    const { done } = await navigate('/');
    await answerState({ authEnabled: true, needsSetup: true });
    await done;
    expect(TestBed.inject(Router).url).toBe('/setup');
  });

  it('keeps the originally requested page as ?next= when redirecting to login', async () => {
    const { done } = await navigate('/x');
    await answerState({ authEnabled: true, needsSetup: false }, 401);
    await done;
    expect(decodeURIComponent(TestBed.inject(Router).url)).toBe(
      '/login?next=/x',
    );
  });

  it('sends a signed-out visitor on /login to /setup while setup is still needed', async () => {
    const { done } = await navigate('/login');
    // needsSetup:true means AuthService never calls /auth/me (nothing to check).
    await answerState({ authEnabled: true, needsSetup: true });
    await done;
    expect(TestBed.inject(Router).url).toBe('/setup');
  });

  it('sends a signed-out visitor on /setup to /login once setup is done', async () => {
    const { done } = await navigate('/setup');
    await answerState({ authEnabled: true, needsSetup: false }, 401);
    await done;
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('lets signed-in users in and keeps them out of /login', async () => {
    const { done } = await navigate('/login');
    await answerState({ authEnabled: true, needsSetup: false }, user);
    await done;
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('opens everything when auth is disabled (development)', async () => {
    const { done } = await navigate('/');
    await answerState({ authEnabled: false, needsSetup: false });
    await done;
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('logs in from the login page and goes to the requested page', async () => {
    const { harness, done } = await navigate('/login?next=/');
    await answerState({ authEnabled: true, needsSetup: false }, 401);
    await done;
    const el = harness.routeNativeElement as HTMLElement;
    const [email, password] = Array.from(el.querySelectorAll('input'));
    email.value = 'a@b.c';
    email.dispatchEvent(new Event('input'));
    password.value = 'secret password';
    password.dispatchEvent(new Event('input'));
    harness.detectChanges();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));

    const login = await nextRequest('/api/auth/login');
    expect(login.request.body).toEqual({
      email: 'a@b.c',
      password: 'secret password',
    });
    login.flush(user);
    await harness.fixture.whenStable();
    expect(TestBed.inject(AuthService).user()).toEqual(user);
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('shows an error for wrong credentials', async () => {
    const { harness, done } = await navigate('/login');
    await answerState({ authEnabled: true, needsSetup: false }, 401);
    await done;
    const el = harness.routeNativeElement as HTMLElement;
    const [email, password] = Array.from(el.querySelectorAll('input'));
    email.value = 'a@b.c';
    email.dispatchEvent(new Event('input'));
    password.value = 'wrong';
    password.dispatchEvent(new Event('input'));
    harness.detectChanges();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    (await nextRequest('/api/auth/login')).flush(
      {},
      { status: 401, statusText: 'Unauthorized' },
    );
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(
      'incorrectos',
    );
  });

  it('signs the user out when any API call returns 401', async () => {
    const auth = TestBed.inject(AuthService);
    const ready = auth.ready();
    await answerState({ authEnabled: true, needsSetup: false }, user);
    await ready;
    expect(auth.user()).toEqual(user);

    const call = firstValueFrom(
      TestBed.inject(HttpClient).get('/api/sessions'),
    );
    http
      .expectOne('/api/sessions')
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toBeTruthy();
    expect(auth.user()).toBeNull();
  });
});
