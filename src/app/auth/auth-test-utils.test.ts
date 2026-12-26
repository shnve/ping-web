/** Utilidades de prueba para la autenticacion (spec-003). No se incluye en el bundle de la app. */

const b64url = (value: object): string =>
  btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** JWT sin firma valida (solo para decodificar en pruebas). */
export function makeJwt(claims: Record<string, unknown>): string {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(claims)}.sig`;
}

export function makeAccessToken(options: {
  realm?: 'ping-pro' | 'ping-public';
  expiresInSeconds?: number;
  roles?: string[];
  nonce?: string;
} = {}): string {
  const realm = options.realm ?? 'ping-pro';
  return makeJwt({
    exp: Math.floor(Date.now() / 1000) + (options.expiresInSeconds ?? 300),
    iss: `http://localhost/auth/realms/${realm}`,
    nonce: options.nonce,
    resource_access: { 'ping-api': { roles: options.roles ?? ['service-user'] } }
  });
}

/** Canal BroadcastChannel falso: registra lo publicado y permite inyectar mensajes entrantes. */
export class FakeBroadcastChannel {
  onmessage: ((event: MessageEvent) => void) | null = null;
  readonly posted: any[] = [];
  /** Si se define, se invoca en cada mensaje publicado y puede responder con `deliver`. */
  autoReply: ((message: any) => void) | null = null;

  postMessage(message: any): void {
    this.posted.push(message);
    this.autoReply?.(message);
  }

  deliver(message: any): void {
    this.onmessage?.({ data: message } as MessageEvent);
  }

  close(): void { /* sin recursos */ }
}