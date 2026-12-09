import { ValidatorFn, Validators } from '@angular/forms';

/**
 * PISAC (V11-15): misma política estricta de contraseñas que ping-api (@ValidPassword) y Keycloak
 * (ver ping-api/db/keycloak-seguridad-sesion.sh):
 * - Entre 10 y 128 caracteres.
 * - Al menos una mayúscula (A-Z), una minúscula (a-z), un número (0-9) y un carácter especial permitido.
 * - Lista blanca cerrada de 17 caracteres especiales ASCII seguros: ! @ # $ % ^ & * ( ) - _ = + . , ?
 *   (excluye /, \, espacios, comillas, <, >, ;, | y caracteres no-ASCII).
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_ALLOWED_SPECIAL_CHARS = '! @ # $ % ^ & * ( ) - _ = + . , ?';
export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*\x28\x29_=+.,?-])[A-Za-z0-9!@#$%^&*\x28\x29_=+.,?-]{10,128}$/;

export const passwordPolicyValidators: ValidatorFn[] = [
  Validators.required,
  Validators.minLength(PASSWORD_MIN_LENGTH),
  Validators.maxLength(PASSWORD_MAX_LENGTH),
  Validators.pattern(PASSWORD_PATTERN)
];
