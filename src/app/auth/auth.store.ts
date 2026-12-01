import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, shareReplay, switchMap } from 'rxjs';
import { AuthState } from './auth.models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly stateValue = signal<AuthState>({ status: 'initial', username: null });
  readonly state = this.stateValue.asReadonly();
  private sessionRequest?: { token: string; request: Observable<boolean> };

  constructor(private readonly auth: AuthService) {}

  ensureSession(): Observable<boolean> {
    const token = this.auth.accessToken();
    if (!token) {
      if (this.state().status !== 'expired') this.setAnonymous();
      return of(false);
    }
    if (this.sessionRequest?.token === token) return this.sessionRequest.request;
    if (this.state().status !== 'authenticated') this.stateValue.set({ status: 'checking', username: null });

    const request = this.auth.session().pipe(
      switchMap(session => this.auth.permissions().pipe(map(permissions => ({ session, permissions })))),
      map(({ session, permissions }) => {
        if (this.auth.accessToken() !== token) return false;
        this.stateValue.set({ status: 'authenticated', username: session.username, ...permissions });
        return true;
      }),
      catchError((error: unknown) => {
        if (this.auth.accessToken() === token) {
          if (error instanceof HttpErrorResponse && error.status === 401) this.setExpired();
          else this.stateValue.set({ status: 'unavailable', username: null });
        }
        return of(false);
      }),
      finalize(() => {
        if (this.sessionRequest?.token === token) this.sessionRequest = undefined;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.sessionRequest = { token, request };
    return request;
  }

  setAnonymous(): void {
    this.stateValue.set({ status: 'anonymous', username: null });
  }

  setExpired(): void {
    this.auth.clearCredentials();
    this.stateValue.set({ status: 'expired', username: null });
  }
}
