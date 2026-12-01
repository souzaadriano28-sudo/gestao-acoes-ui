import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { ACCESS_TOKEN_KEY } from './auth.service';
import { AuthStore } from './auth.store';

describe('AuthStore', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  });

  it('recupera o token da aba e verifica permissões no servidor sem interpretar claims', () => {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, 'an-opaque-bearer-token');
    const store = TestBed.inject(AuthStore);
    store.ensureSession().subscribe(ok => expect(ok).toBe(true));
    expect(store.state().status).toBe('checking');
    const session = http.expectOne('/api/auth/session');
    expect(session.request.headers.get('Authorization')).toBe('Bearer an-opaque-bearer-token');
    session.flush({ authenticated: true, username: 'atlas' });
    http.expectOne('/api/admin/usuarios').flush({}, { status: 403, statusText: 'Forbidden' });
    http.expectOne('/api/carteira/posicoes/detalhadas?page=0&size=1').flush({ items: [] });
    expect(store.state()).toEqual({
      status: 'authenticated', username: 'atlas', canAdminister: false, canOperate: true,
    });
    http.expectNone('/api/auth/csrf');
  });

  it('apaga o token quando a confirmação da sessão responde 401', () => {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, 'expired-token');
    const store = TestBed.inject(AuthStore);
    store.ensureSession().subscribe(ok => expect(ok).toBe(false));
    http.expectOne('/api/auth/session').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(store.state()).toEqual({ status: 'expired', username: null });
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('não recupera a sessão por cookie quando não existe Bearer', () => {
    const store = TestBed.inject(AuthStore);
    store.ensureSession().subscribe(ok => expect(ok).toBe(false));
    expect(store.state().status).toBe('anonymous');
    http.expectNone('/api/auth/session');
  });
});
