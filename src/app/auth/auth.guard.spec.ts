import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { firstValueFrom, Observable, of } from 'rxjs';
import { routes } from '../app.routes';
import { authGuard } from './auth.guard';
import { AuthState } from './auth.models';
import { AuthStore } from './auth.store';

describe('rotas protegidas', () => {
  it('protege as áreas com a guarda de filhos e exige o papel de cada rota', () => {
    const layout = routes.find(route => route.children);
    expect(routes.find(route => route.path === 'login')?.canActivate).toBeUndefined();
    expect(routes.find(route => route.path === 'register')?.canActivate).toBeUndefined();
    expect(layout?.canActivateChild).toEqual([authGuard]);
    expect(layout?.children?.find(route => route.path === 'dashboard')?.data?.['role']).toBe('USER');
    expect(layout?.children?.find(route => route.path === 'admin/usuarios')?.data?.['role']).toBe('ADMIN');
  });

  it('envia USER da rota administrativa para o dashboard', async () => {
    expect(await runGuard('ADMIN', { status: 'authenticated', username: 'u', canOperate: true, canAdminister: false }))
      .toBe('/dashboard');
  });

  it('envia ADMIN dedicado da carteira para a administração', async () => {
    expect(await runGuard('USER', { status: 'authenticated', username: 'a', canOperate: false, canAdminister: true }))
      .toBe('/admin/usuarios');
  });

  it('permite a rota administrativa para ADMIN com USER', async () => {
    expect(await runGuard('ADMIN', { status: 'authenticated', username: 'a', canOperate: true, canAdminister: true }))
      .toBe(true);
  });

  async function runGuard(role: 'USER' | 'ADMIN', state: AuthState): Promise<boolean | string> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthStore, useValue: { ensureSession: () => of(true), state: () => state } }],
    });
    const check = TestBed.runInInjectionContext(() => authGuard(
      { data: { role } } as unknown as ActivatedRouteSnapshot, { url: '/' } as RouterStateSnapshot,
    ));
    const result = await firstValueFrom(check as Observable<boolean | UrlTree>);
    return typeof result === 'boolean' ? result : TestBed.inject(Router).serializeUrl(result);
  }
});
