import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../auth.service';
import { AuthStore } from '../auth.store';
import { ProtectedLayoutComponent } from './protected-layout';
import { NotFoundComponent } from '../../shared/pages/not-found/not-found';

describe('ProtectedLayoutComponent', () => {
  const auth = { logout: vi.fn(() => of({ token: 'next', headerName: 'X-CSRF-TOKEN', parameterName: '_csrf' })) };
  const store = { state: vi.fn(), setAnonymous: vi.fn() };

  beforeEach(async () => {
    auth.logout.mockClear();
    store.setAnonymous.mockClear();
    store.state.mockReturnValue({ status: 'authenticated', username: 'atlas', canOperate: true, canAdminister: false });
    await TestBed.configureTestingModule({
      imports: [ProtectedLayoutComponent],
      providers: [provideRouter([{ path: 'dashboard', component: NotFoundComponent }, { path: 'login', component: NotFoundComponent }]), { provide: AuthService, useValue: auth }, { provide: AuthStore, useValue: store }]
    }).compileComponents();
  });

  it('oferece as cinco rotas por rail e barra móvel, skip link e aviso persistente', () => {
    const fixture = TestBed.createComponent(ProtectedLayoutComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.skip-link')?.getAttribute('href')).toBe('#conteudo');
    expect(root.querySelectorAll('.side-navigation a')).toHaveLength(5);
    expect(root.querySelectorAll('.mobile-navigation a')).toHaveLength(5);
    expect(root.querySelectorAll('.side-navigation app-atlas-icon')).toHaveLength(5);
    expect(root.querySelector('.side-navigation a')?.textContent).toContain('Visão geral');
    expect(root.querySelector('.rail')).toBeTruthy();
    expect(root.querySelector('.mobile-navigation')).toBeTruthy();
    const disclaimer = root.querySelector('.academic-disclaimer')?.textContent?.toLocaleLowerCase('pt-BR') ?? '';
    expect(disclaimer).toContain('acompanhamento da carteira');
    expect(disclaimer).toContain('nenhuma ordem é enviada ao mercado');
    expect(root.querySelectorAll('.academic-disclaimer')).toHaveLength(1);
    (root.querySelector('.skip-link') as HTMLAnchorElement).click();
    expect(document.activeElement).toBe(root.querySelector('#conteudo'));
    const firstLink = root.querySelector('.side-navigation a') as HTMLAnchorElement;
    firstLink.focus();
    expect(document.activeElement).toBe(firstLink);
  });

  it('mostra apenas contas para ADMIN dedicado', () => {
    store.state.mockReturnValue({ status: 'authenticated', username: 'atlas', canOperate: false, canAdminister: true });
    const fixture = TestBed.createComponent(ProtectedLayoutComponent);
    fixture.detectChanges();
    const links = (fixture.nativeElement as HTMLElement).querySelectorAll('.side-navigation a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/admin/usuarios');
  });

  it('mantém logout delegado ao serviço e limpa o estado autenticado', () => {
    const fixture = TestBed.createComponent(ProtectedLayoutComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.account button') as HTMLButtonElement).click();
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(store.setAnonymous).toHaveBeenCalledTimes(1);
  });

  it('configura semântica de rota atual nos links', async () => {
    const fixture = TestBed.createComponent(ProtectedLayoutComponent);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.side-navigation a.active')?.getAttribute('aria-current')).toBe('page');
  });
});
