import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RegisterPageComponent } from './register-page';
import { ACCESS_TOKEN_KEY } from '../auth.service';

describe('RegisterPageComponent',()=>{
  let http:HttpTestingController;
  beforeEach(async()=>{await TestBed.configureTestingModule({imports:[RegisterPageComponent],providers:[provideRouter([]),provideHttpClient(),provideHttpClientTesting()]}).compileComponents();http=TestBed.inject(HttpTestingController);});
  afterEach(()=>{http.verify();sessionStorage.removeItem(ACCESS_TOKEN_KEY);});
  it('exige o aceite dos termos antes de enviar o cadastro',()=>{
    const fixture=TestBed.createComponent(RegisterPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});
    const component=fixture.componentInstance;component.form.setValue({username:'atlas',email:'atlas@example.test',password:'valid-test-password',passwordConfirmation:'valid-test-password',termsAccepted:false});component.submit();
    expect(component.message()).toContain('Preencha');http.expectNone('/api/auth/register');
  });
  it('obtém o Bearer por login com CSRF renovado após cadastrar', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(RegisterPageComponent);
    fixture.detectChanges();
    http.expectOne('/api/auth/csrf').flush({ token: 'first', headerName: 'X-CSRF-TOKEN', parameterName: '_csrf' });
    fixture.componentInstance.form.setValue({ username: 'atlas', email: 'atlas@example.test',
      password: 'valid-test-password', passwordConfirmation: 'valid-test-password', termsAccepted: true });
    fixture.componentInstance.submit();
    http.expectOne('/api/auth/register').flush({ authenticated: true, username: 'atlas' });
    http.expectOne('/api/auth/csrf').flush({ token: 'renewed', headerName: 'X-CSRF-TOKEN', parameterName: '_csrf' });
    const login = http.expectOne('/api/auth/login');
    expect(login.request.headers.get('X-CSRF-TOKEN')).toBe('renewed');
    login.flush({ authenticated: true, username: 'atlas', tokenType: 'Bearer', accessToken: 'opaque' });
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBe('opaque');
    expect(navigate).toHaveBeenCalledWith('/dashboard');
    expect(fixture.componentInstance.form.controls.password.value).toBe('');
  });

  it('envia cadastro protegido por CSRF e apresenta erro generico',()=>{
    const fixture=TestBed.createComponent(RegisterPageComponent);fixture.detectChanges();http.expectOne('/api/auth/csrf').flush({token:'x',headerName:'X-CSRF-TOKEN',parameterName:'_csrf'});
    const component=fixture.componentInstance;component.form.setValue({username:'atlas',email:'atlas@example.test',password:'valid-test-password',passwordConfirmation:'valid-test-password',termsAccepted:true});component.submit();
    const register=http.expectOne('/api/auth/register');expect(register.request.body).toEqual(component.form.getRawValue());register.flush({code:'AUTHENTICATION_FAILED',message:'generic'},{status:401,statusText:'Unauthorized'});
    expect(component.message()).toBe('generic');expect(component.form.controls.password.value).toBe('');expect(component.form.controls.passwordConfirmation.value).toBe('');
  });
});
