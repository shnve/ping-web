import { Injectable } from '@angular/core';
import { AuthenticatedUser } from '@app/models/public-user.model';
import { BehaviorSubject, Observable } from 'rxjs';

/** Tokens OIDC de la sesión actual. Viven solo en memoria RAM: nunca se persisten (spec-003, `2A.2`). */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  idToken: string;
}

export interface AuthSnapshot extends AuthTokens {
  user: AuthenticatedUser | null;
}

const EMPTY: AuthSnapshot = { accessToken: null, refreshToken: null, idToken: null, user: null };

/**
 * PISAC (spec-003 §3.1): almacén en memoria de la sesión. Sin dependencias para que el interceptor HTTP lo consulte
 * sin ciclos de inyección. No usa localStorage, sessionStorage ni cookies.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthTokenStore {
  private current: AuthSnapshot = { ...EMPTY };
  private readonly changesSubject = new BehaviorSubject<AuthSnapshot>(this.current);

  get changes$(): Observable<AuthSnapshot> {
    return this.changesSubject.asObservable();
  }

  snapshot(): AuthSnapshot {
    return this.current;
  }

  get accessToken(): string | null {
    return this.current.accessToken;
  }

  get refreshToken(): string | null {
    return this.current.refreshToken;
  }

  get idToken(): string | null {
    return this.current.idToken;
  }

  get user(): AuthenticatedUser | null {
    return this.current.user;
  }

  setTokens(tokens: Partial<AuthTokens>): void {
    this.update({ ...this.current, ...tokens });
  }

  setUser(user: AuthenticatedUser | null): void {
    this.update({ ...this.current, user });
  }

  clear(): void {
    this.update({ ...EMPTY });
  }

  private update(next: AuthSnapshot): void {
    this.current = next;
    this.changesSubject.next(next);
  }
}
