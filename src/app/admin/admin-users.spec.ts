import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminUsersComponent } from './admin-users';

describe('AdminUsersComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AdminUsersComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lista somente os campos públicos e envia o conjunto de papéis escolhido', () => {
    const fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();
    http.expectOne('/api/admin/usuarios').flush([
      { id: 5, username: 'ana', enabled: true, roles: ['USER'], passwordHash: 'private-placeholder' },
    ]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('ana');
    expect(fixture.componentInstance.users()[0]).toEqual({ id: 5, username: 'ana', enabled: true, roles: ['USER'] });
    const adminCheckbox = host.querySelectorAll('input[type=checkbox]')[1] as HTMLInputElement;
    adminCheckbox.click();
    fixture.detectChanges();
    (host.querySelector('button[aria-label="Salvar papéis de ana"]') as HTMLButtonElement).click();
    const update = http.expectOne('/api/admin/usuarios/5/papeis');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({ roles: ['USER', 'ADMIN'] });
    update.flush({ id: 5, username: 'ana', enabled: true, roles: ['USER', 'ADMIN'] });
    expect(fixture.componentInstance.notice()).toBe('Conta ana atualizada.');
  });

  it('usa PATCH para mudar o estado e explica o conflito do último ADMIN', () => {
    const fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();
    http.expectOne('/api/admin/usuarios').flush([{ id: 5, username: 'ana', enabled: true, roles: ['ADMIN'] }]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('button[aria-label="Desativar ana"]') as HTMLButtonElement).click();
    const first = http.expectOne('/api/admin/usuarios/5/status');
    expect(first.request.method).toBe('PATCH');
    expect(first.request.body).toEqual({ enabled: false });
    first.flush({ code: 'LAST_ACTIVE_ADMIN' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('Mantenha pelo menos um administrador ativo.');
    expect(fixture.componentInstance.users()[0].enabled).toBe(true);
  });
});
