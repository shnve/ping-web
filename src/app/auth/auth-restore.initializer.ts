import { AuthService } from '@app/auth/auth.service';

/**
 * PISAC (spec-003 3.4): APP_INITIALIZER que espera a que la sesion (F5 / pestana nueva) quede hidratada en memoria
 * antes de resolver rutas y guardas. Nunca rechaza: ante cualquier fallo se continua como visitante.
 */
export function authRestoreFactory(authService: AuthService): () => Promise<void> {
  return () => authService.restoreSession();
}