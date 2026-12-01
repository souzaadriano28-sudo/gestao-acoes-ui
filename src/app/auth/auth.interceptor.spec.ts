import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { authInterceptor, safeReturnUrl } from './auth.interceptor';
import { ACCESS_TOKEN_KEY, AuthService } from './auth.service';
import { AuthStore } from './auth.store';

describe('authInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  beforeEach(() => {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, 'opaque-token');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });
  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  });

  it('envia Bearer exclusivamente à API protegida, sem cookie ou CSRF', () => {
    const auth = TestBed.inject(AuthService);
    auth.fetchCsrf().subscribe();
    const csrf = http.expectOne('/api/auth/csrf');
    expect(csrf.request.headers.has('Authorization')).toBe(false);
    csrf.flush({ token: 'csrf', headerName: 'X-CSRF-TOKEN', parameterName: '_csrf' });
    client.post('/api/carteira/comprar', {}).subscribe();
    const own = http.expectOne('/api/carteira/comprar');
    expect(own.request.headers.get('Authorization')).toBe('Bearer opaque-token');
    expect(own.request.credentials).toBe('omit');
    expect(own.request.withCredentials).toBe(false);
    expect(own.request.headers.has('X-CSRF-TOKEN')).toBe(false);
    own.flush({});
    client.get('https://example.invalid/api/carteira').subscribe();
    const outside = http.expectOne('https://example.invalid/api/carteira');
    expect(outside.request.headers.has('Authorization')).toBe(false);
    outside.flush({});
  });

  it('limpa token e estado em 401 protegido, mas mantém a identidade em 403', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    client.get('/api/admin/usuarios').subscribe({ error: () => undefined });
    http.expectOne('/api/admin/usuarios').flush({}, { status: 403, statusText: 'Forbidden' });
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBe('opaque-token');
    client.get('/api/acoes').subscribe({ error: () => undefined });
    http.expectOne('/api/acoes').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(TestBed.inject(AuthStore).state().status).toBe('expired');
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'expired', returnUrl: '/dashboard' } });
  });

  it('aceita retornos apenas para rotas internas conhecidas', () => {
    expect(safeReturnUrl('/acoes?x=1')).toBe('/acoes?x=1');
    expect(safeReturnUrl('/admin/usuarios')).toBe('/admin/usuarios');
    expect(safeReturnUrl('https://evil.invalid')).toBe('/dashboard');
    expect(safeReturnUrl('//evil.invalid')).toBe('/dashboard');
    expect(safeReturnUrl('/login')).toBe('/dashboard');
  });
});
