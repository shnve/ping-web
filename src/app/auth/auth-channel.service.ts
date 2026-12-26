import { Injectable, InjectionToken, Inject, Optional, OnDestroy } from '@angular/core';
import { AuthenticatedUser } from '@app/models/public-user.model';
import { Observable, Subject } from 'rxjs';

export const AUTH_CHANNEL_NAME = 'pisac-auth-v1';
/** Bandera no sensible: existe una sesión SSO que se puede recuperar en silencio. */
export const HAS_SESSION_KEY = 'pisac_has_session';
/** Realm de la sesión (`ping-pro` | `ping-public`); no sensible. */
export const SESSION_REALM_KEY = 'pisac_session_realm';

export type AuthChannelMessage =
  | { type: 'SESSION_REQUEST'; from: string; reqId: string }
  | { type: 'SESSION_OFFER'; from: string; reqId: string; payload: SessionPayload }
  | { type: 'TOKENS_UPDATED'; from: string; payload: TokensPayload }
  | { type: 'USER_UPDATED'; from: string; user: AuthenticatedUser }
  | { type: 'LOGOUT'; from: string; reason?: string };

/** Omit distributivo: conserva cada variante de la union al quitar rom. */
type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

export interface TokensPayload {
  accessToken: string;
  refreshToken: string;
  idToken: string;
  exp: number;
}

export interface SessionPayload extends TokensPayload {
  user: AuthenticatedUser;
  realm: string;
}

/** Fábrica inyectable del canal (permite sustituirlo en las pruebas). */
export const AUTH_CHANNEL_FACTORY = new InjectionToken<(name: string) => BroadcastChannel | null>('AUTH_CHANNEL_FACTORY', {
  providedIn: 'root',
  factory: () => (name: string) => (typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(name) : null)
});

/**
 * PISAC (spec-003 §3.3): coordinación entre pestañas con `BroadcastChannel`. Nunca se registran cargas útiles en
 * consola. El `LOGOUT` tiene respaldo con el evento `storage` sobre {@link HAS_SESSION_KEY}.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthChannelService implements OnDestroy {
  readonly tabId = Math.random().toString(36).slice(2) + Date.now().toString(36);

  private readonly channel: BroadcastChannel | null;
  private readonly messagesSubject = new Subject<AuthChannelMessage>();
  private readonly storageListener = (event: StorageEvent): void => {
    // Respaldo de LOGOUT: otra pestaña borró la bandera de sesión
    if (event.key === HAS_SESSION_KEY && !event.newValue && event.oldValue) {
      this.messagesSubject.next({ type: 'LOGOUT', from: 'storage' });
    }
  };

  constructor(@Optional() @Inject(AUTH_CHANNEL_FACTORY) factory?: (name: string) => BroadcastChannel | null) {
    this.channel = factory ? factory(AUTH_CHANNEL_NAME) : null;
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<AuthChannelMessage>) => {
        const message = event.data;
        if (message && typeof message === 'object' && message.from !== this.tabId) {
          this.messagesSubject.next(message);
        }
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.storageListener);
    }
  }

  get messages$(): Observable<AuthChannelMessage> {
    return this.messagesSubject.asObservable();
  }

  newRequestId(): string {
    return Math.random().toString(36).slice(2);
  }

  post(message: DistributiveOmit<AuthChannelMessage, 'from'>): void {
    try {
      this.channel?.postMessage({ ...message, from: this.tabId });
    } catch {
      // canal cerrado o no clonable: se ignora (sin registrar datos)
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
    }
    this.channel?.close();
    this.messagesSubject.complete();
  }
}
