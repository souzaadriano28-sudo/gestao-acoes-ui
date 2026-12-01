import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { AuthStore } from './auth.store';

const COOKIE_PATHS = new Set(['/api/auth/csrf', '/api/auth/login', '/api/auth/register', '/api/auth/logout']);

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const path = request.url.split(/[?#]/, 1)[0];
  if (!path.startsWith('/api/') || COOKIE_PATHS.has(path)) return next(request);

  const auth = inject(AuthService);
  const store = inject(AuthStore);
  const router = inject(Router);
  const token = auth.accessToken();
  const secured = request.clone({
    credentials: 'omit',
    withCredentials: false,
    redirect: 'error',
    ...(token ? { setHeaders: { Authorization: `Bearer ${token}` } } : {}),
  });

  return next(secured).pipe(catchError((error: unknown) => {
    if (error instanceof HttpErrorResponse && error.status === 401 && token && auth.accessToken() === token) {
      store.setExpired();
      if (path !== '/api/auth/session' && !router.url.startsWith('/login')) {
        void router.navigate(['/login'], { queryParams: { reason: 'expired', returnUrl: safeReturnUrl(router.url) } });
      }
    }
    return throwError(() => error);
  }));
};

export function safeReturnUrl(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('://') || value.includes('\\')) {
    return '/dashboard';
  }
  const path = value.split(/[?#]/, 1)[0];
  return ['/dashboard', '/carteira', '/corretoras', '/acoes', '/operacoes', '/admin/usuarios'].includes(path)
    ? value : '/dashboard';
}
