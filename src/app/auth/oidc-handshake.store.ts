import { Injectable } from '@angular/core';

/** Claves del handshake OIDC (Authorization Code + PKCE) del inicio de sesión interactivo. */
export const stateKey = '_state';
export const nonceKey = '_nonce';
/** PISAC: verificador PKCE del inicio de sesión en curso (se borra al canjear el código). */
export const pkceVerifierKey = '_pkce_verifier';

/**
 * PISAC (spec-003 §3.2): parámetros transitorios del handshake OIDC. Se guardan en `sessionStorage` (por pestaña),
 * en texto plano, y se borran en la misma operación que los lee. Reemplazan al antiguo cifrado AES con clave pública
 * sobre `localStorage`.
 */
@Injectable({
  providedIn: 'root'
})
export class OidcHandshakeStore {

  put(key: string, value: string): void {
    sessionStorage.setItem(key, value);
  }

  /** Lee y borra el valor (un solo uso). */
  take(key: string): string | null {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value;
  }

  discard(key: string): void {
    sessionStorage.removeItem(key);
  }
}
