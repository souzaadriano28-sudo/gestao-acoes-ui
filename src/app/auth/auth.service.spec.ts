import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ACCESS_TOKEN_KEY, AuthService } from './auth.service';

const csrf = { token: 'csrf', headerName: 'X-CSRF-TOKEN', parameterName: '_csrf' };

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  });

  it('usa CSRF no login e persiste somente o Bearer na sessão da aba', () => {
    service.login('atlas', 'test-password').subscribe(session => expect(session.username).toBe('atlas'));
    const initial = http.expectOne('/api/auth/csrf');
    expect(initial.request.credentials).toBe('include');
    initial.flush(csrf);
    const login = http.expectOne('/api/auth/login');
    expect(login.request.body).toEqual({ username: 'atlas', password: 'test-password' });
    expect(login.request.headers.get(csrf.headerName)).toBe(csrf.token);
    login.flush({ authenticated: true, username: 'atlas', tokenType: 'Bearer', accessToken: 'opaque-token' });
    expect(service.accessToken()).toBe('opaque-token');
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBe('opaque-token');
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
  });

  it('limpa o Bearer antes de solicitar o logout da sessão de compatibilidade', () => {
    service.login('atlas', 'test-password').subscribe();
    http.expectOne('/api/auth/csrf').flush(csrf);
    http.expectOne('/api/auth/login').flush({
      authenticated: true, username: 'atlas', tokenType: 'Bearer', accessToken: 'opaque-token',
    });
    service.logout().subscribe();
    expect(service.accessToken()).toBeNull();
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    http.expectOne('/api/auth/csrf').flush({ ...csrf, token: 'renewed' });
    const logout = http.expectOne('/api/auth/logout');
    expect(logout.request.credentials).toBe('include');
    expect(logout.request.headers.get(csrf.headerName)).toBe('renewed');
    logout.flush(null);
  });

  it('envia cadastro com CSRF e não trata a sessão retornada como Bearer', () => {
    const payload = {
      username: 'atlas', email: 'atlas@example.test', password: 'valid-test-password',
      passwordConfirmation: 'valid-test-password', termsAccepted: true,
    };
    service.register(payload).subscribe(session => expect(session.username).toBe('atlas'));
    http.expectOne('/api/auth/csrf').flush(csrf);
    const register = http.expectOne('/api/auth/register');
    expect(register.request.body).toEqual(payload);
    expect(register.request.headers.get(csrf.headerName)).toBe(csrf.token);
    register.flush({ authenticated: true, username: 'atlas' });
    expect(service.accessToken()).toBeNull();
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });
});
