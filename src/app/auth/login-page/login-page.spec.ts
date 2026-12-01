import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { LoginPageComponent } from './login-page';

describe('LoginPageComponent',()=>{
  let http:HttpTestingController;
  beforeEach(async()=>{await TestBed.configureTestingModule({imports:[LoginPageComponent],providers:[provideRouter([]),provideHttpClient(),provideHttpClientTesting()]}).compileComponents();http=TestBed.inject(HttpTestingController);});afterEach(()=>http.verify());
  it('é acessível, não oferece fluxos fora do escopo e alterna a senha preservando valor e foco',()=>{const fixture=TestBed.createComponent(LoginPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});fixture.detectChanges();const root=fixture.nativeElement as HTMLElement;expect(root.querySelector('label[for=usuario]')).toBeTruthy();expect(root.querySelector('label[for=senha]')).toBeTruthy();expect(root.textContent).not.toMatch(/cadastre-se|esqueci minha senha|google|facebook/i);const password=root.querySelector('#senha') as HTMLInputElement;password.focus();password.value='preserved';password.dispatchEvent(new Event('input'));const button=root.querySelector('.reveal') as HTMLButtonElement;button.click();fixture.detectChanges();expect((root.querySelector('#senha') as HTMLInputElement).type).toBe('text');expect((root.querySelector('#senha') as HTMLInputElement).value).toBe('preserved');expect(button.getAttribute('aria-label')).toBe('Ocultar senha');});
  it('mostra validação local e bloqueia envio duplicado',()=>{const fixture=TestBed.createComponent(LoginPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});const component=fixture.componentInstance;component.submit();fixture.detectChanges();expect(component.message()).toContain('Informe usuário');component.form.setValue({username:'atlas',password:'valid-test-password'});component.submit();component.submit();const login=http.expectOne('/api/auth/login');login.flush({code:'AUTHENTICATION_FAILED',message:'generic'},{status:401,statusText:'Unauthorized'});expect(component.form.controls.password.value).toBe('');expect(component.message()).not.toContain('atlas');});
  it('prioriza acesso e mantém segurança e finalidade acadêmica sob texto conciso',()=>{const fixture=TestBed.createComponent(LoginPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});fixture.detectChanges();const root=fixture.nativeElement as HTMLElement;expect(root.querySelector('#acesso form')).toBeTruthy();expect(root.querySelector('.security-details')?.textContent).toContain('cookie HttpOnly');expect(root.querySelector('.notice')?.textContent).toContain('Finalidade acadêmica');expect(root.querySelectorAll('.signal')).toHaveLength(0);});
  it('respeita o limite de 64 caracteres do identificador de login',()=>{
    const fixture=TestBed.createComponent(LoginPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});fixture.detectChanges();
    const root=fixture.nativeElement as HTMLElement;expect(root.querySelector('label[for=usuario]')?.textContent).toContain('e-mail');
    const control=root.querySelector('#usuario') as HTMLInputElement;control.value=`${'a'.repeat(240)}@example.test`;control.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.form.controls.username.hasError('maxlength')).toBe(true);
  });
});
