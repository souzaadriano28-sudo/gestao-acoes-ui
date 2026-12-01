export interface CsrfResponse { token: string; headerName: string; parameterName: string; }
export interface SessionResponse { authenticated: true; username: string; }
export interface LoginResponse extends SessionResponse { accessToken: string; tokenType: 'Bearer'; }
export interface RegistrationRequest {
  username: string;
  email: string;
  password: string;
  passwordConfirmation: string;
  termsAccepted: boolean;
}
export type AuthState =
  | { status: 'initial' | 'checking' | 'anonymous' | 'expired' | 'unavailable'; username: null }
  | { status: 'authenticated'; username: string; canOperate: boolean; canAdminister: boolean };
export interface AuthFailure { code?: string; message?: string; }
