import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap, tap, throwError, timeout } from 'rxjs';
import { CsrfResponse, LoginResponse, RegistrationRequest, SessionResponse } from './auth.models';

export const ACCESS_TOKEN_KEY = 'atlas.access-token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly csrf = signal<CsrfResponse | null>(null);
  private readonly token = signal(this.readToken());
  readonly accessToken = this.token.asReadonly();

  fetchCsrf(): Observable<CsrfResponse> {
    return this.http.get<CsrfResponse>('/api/auth/csrf', { credentials: 'include' })
      .pipe(tap(value => this.csrf.set(value)));
  }

  login(username: string, password: string): Observable<LoginResponse> {
    return this.cookiePost<LoginResponse>('/api/auth/login', { username, password }).pipe(
      tap(response => {
        if (!response.authenticated || response.tokenType !== 'Bearer' || !response.accessToken) {
          throw new Error('O servidor não retornou um token de acesso.');
        }
        this.token.set(response.accessToken);
        try { this.document.defaultView?.sessionStorage.setItem(ACCESS_TOKEN_KEY, response.accessToken); }
        catch { /* Storage can be unavailable. Keep the token in memory for this page. */ }
      }),
    );
  }

  register(data: RegistrationRequest): Observable<SessionResponse> {
    return this.cookiePost<SessionResponse>('/api/auth/register', data);
  }

  session(): Observable<SessionResponse> {
    return this.http.get<SessionResponse>('/api/auth/session');
  }

  permissions() {
    return forkJoin({
      canAdminister: this.canAccess('/api/admin/usuarios'),
      canOperate: this.canAccess('/api/carteira/posicoes/detalhadas?page=0&size=1'),
    });
  }

  logout(): Observable<void> {
    this.clearCredentials();
    return this.cookiePost<void>('/api/auth/logout', {}).pipe(timeout(5000));
  }

  clearCredentials(): void {
    this.token.set(null);
    this.csrf.set(null);
    try { this.document.defaultView?.sessionStorage.removeItem(ACCESS_TOKEN_KEY); }
    catch { /* The in-memory credential is already cleared. */ }
  }

  private cookiePost<T>(url: string, body: object): Observable<T> {
    const cached = this.csrf();
    return (cached ? of(cached) : this.fetchCsrf()).pipe(
      switchMap(csrf => this.http.post<T>(url, body, {
        credentials: 'include',
        headers: { [csrf.headerName]: csrf.token },
      })),
      tap({ next: () => this.csrf.set(null), error: () => this.csrf.set(null) }),
    );
  }

  private canAccess(url: string): Observable<boolean> {
    return this.http.get<unknown>(url).pipe(
      map(() => true),
      catchError((error: unknown) => error instanceof HttpErrorResponse && error.status === 403
        ? of(false)
        : throwError(() => error)),
    );
  }

  private readToken(): string | null {
    try { return this.document.defaultView?.sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? null; }
    catch { return null; }
  }
}
