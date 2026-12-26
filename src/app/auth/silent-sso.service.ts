import { Injectable } from '@angular/core';
import { UsersApi } from '@app/api/users.api';
import { environment } from '@env/environment';
import { JwtHelperService } from 'angular-jwt-updated';
import { nanoid } from 'nanoid';
import { createPkceChallenge, createPkceVerifier } from './pkce';

const helper = new JwtHelperService();

/** Resultado de la recuperación silenciosa de la sesión SSO. */
export type SilentSsoResult =
  | { status: 'success'; tokens: { accessToken: string; refreshToken: string; idToken: string }; realm: string }
  /** Keycloak confirmó que no hay sesión: hay que limpiar la bandera. */
  | { status: 'no-session' }
  /** Timeout, red, 5xx o 429: se conserva la bandera (spec-003 D-7). */
  | { status: 'transient' };

const NO_SESSION_ERRORS = ['login_required', 'interaction_required', 'consent_required', 'account_selection_required'];

/**
 * PISAC (spec-003 §3.5): `prompt=none` en un iframe oculto del mismo origen. El iframe usa `sandbox="allow-same-origin"`
 * sin `allow-scripts`: no ejecuta código de Keycloak y el origen se conserva para enviar la cookie SSO y leer la URL
 * final. `state`, `nonce` y verificador PKCE viven solo en memoria.
 */
@Injectable({
  providedIn: 'root'
})
export class SilentSsoService {

  constructor(private readonly usersApi: UsersApi) { }

  async attempt(realm: string): Promise<SilentSsoResult> {
    const isPublic = realm === environment.keycloak.publicRealm;
    const state = nanoid();
    const nonce = nanoid();
    const verifier = createPkceVerifier();
    const redirectUri = window.location.origin + environment.keycloak.silentRedirectPath;
    const url = environment.keycloak.urlSilentLogin
      .replace('{{root_url}}', environment.keycloak.rootUrl)
      .replace('{{realm}}', isPublic ? environment.keycloak.publicRealm : environment.keycloak.proRealm)
      .replace('{{state}}', state)
      .replace('{{nonce}}', nonce)
      .replace('{{redirect_uri}}', encodeURIComponent(redirectUri))
      .replace('{{code_challenge}}', createPkceChallenge(verifier));

    let params: URLSearchParams | null;
    try {
      params = await this.loadInIframe(url, redirectUri);
    } catch {
      return { status: 'transient' };
    }
    if (!params) {
      return { status: 'transient' };
    }

    const error = params.get('error');
    if (error) {
      return NO_SESSION_ERRORS.includes(error) ? { status: 'no-session' } : { status: 'transient' };
    }
    const code = params.get('code');
    if (!code || params.get('state') !== state) {
      return { status: 'transient' };
    }

    try {
      const token = await this.usersApi
        .authenticateUser(code, isPublic, state, nonce, redirectUri, verifier)
        .toPromise();
      const nonceFromToken = this.nonceOf(token.id_token) ?? this.nonceOf(token.access_token);
      if (!token?.access_token || nonceFromToken !== nonce) {
        return { status: 'transient' };
      }
      return {
        status: 'success',
        tokens: { accessToken: token.access_token, refreshToken: token.refresh_token, idToken: token.id_token },
        realm: isPublic ? environment.keycloak.publicRealm : environment.keycloak.proRealm
      };
    } catch {
      return { status: 'transient' };
    }
  }

  /** Carga la URL en un iframe oculto y devuelve los parámetros de la redirección final, o null si no llegó a tiempo. */
  private loadInIframe(url: string, redirectUri: string): Promise<URLSearchParams | null> {
    return new Promise(resolve => {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-same-origin');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.display = 'none';
      let finished = false;

      const finish = (value: URLSearchParams | null): void => {
        if (finished) {
          return;
        }
        finished = true;
        clearTimeout(timer);
        iframe.remove();
        resolve(value);
      };

      const timer = setTimeout(() => finish(null), environment.keycloak.silentSsoTimeoutMs);

      iframe.onload = () => {
        try {
          const href = iframe.contentWindow?.location?.href;
          if (href && href.startsWith(redirectUri)) {
            finish(new URL(href).searchParams);
          }
        } catch {
          // la página aún no es del mismo origen (pantalla intermedia de Keycloak): se sigue esperando
        }
      };
      iframe.onerror = () => finish(null);
      iframe.src = url;
      document.body.appendChild(iframe);
    });
  }

  private nonceOf(token: string): string | undefined {
    return token ? helper.decodeToken(token)?.nonce : undefined;
  }
}
