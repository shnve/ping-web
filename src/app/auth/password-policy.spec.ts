import { FormControl } from '@angular/forms';
import { PASSWORD_PATTERN, passwordPolicyValidators } from './password-policy';

describe('password-policy', () => {
  const allowed = '!@#$%^&*()-_=+.,?'.split('');

  it('accepts each of the 17 allowed special characters', () => {
    expect(allowed.length).toBe(17);
    allowed.forEach(ch => expect(PASSWORD_PATTERN.test(`Abcdefgh1${ch}`)).withContext(ch).toBeTrue());
  });

  it('rejects excluded characters', () => {
    ['/', '\\', ' ', '"', '\'', '<', '>', ';', '|', 'ñ'].forEach(ch =>
      expect(PASSWORD_PATTERN.test(`Abcdefg1!${ch}`)).withContext(ch).toBeFalse());
  });

  it('requires lowercase, uppercase, digit and special', () => {
    expect(PASSWORD_PATTERN.test('ABCDEFGH1!')).toBeFalse();
    expect(PASSWORD_PATTERN.test('abcdefgh1!')).toBeFalse();
    expect(PASSWORD_PATTERN.test('Abcdefghi!')).toBeFalse();
    expect(PASSWORD_PATTERN.test('Abcdefgh12')).toBeFalse();
  });

  it('enforces length boundaries 9/10/128/129', () => {
    const make = (n: number) => 'Aa1!' + 'b'.repeat(n - 4);
    const control = (v: string) => new FormControl(v, passwordPolicyValidators);
    expect(control(make(9)).valid).toBeFalse();
    expect(control(make(10)).valid).toBeTrue();
    expect(control(make(128)).valid).toBeTrue();
    expect(control(make(129)).valid).toBeFalse();
  });
});
