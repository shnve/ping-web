import { UsersApi } from '@app/api/users.api';
import { of, throwError } from 'rxjs';
import { makeJwt } from './auth-test-utils.test';
import { SilentSsoService } from './silent-sso.service';

describe('SilentSsoService', () => {
  let usersApi: jasmine.SpyObj<UsersApi>;
  let service: SilentSsoService;

  /** Simula la redireccion final del iframe devolviendo los parametros que Keycloak anadiria a la URL. */
  const respondWith = (build: (sent: URLSearchParams) => Record<string, string> | null) =>
    spyOn<any>(service, 'loadInIframe').and.callFake((url: string) => {
      const sent = new URL(url).searchParams;
      const result = build(sent);
      return Promise.resolve(result ? new URLSearchParams(result) : null);
    });

  beforeEach(() => {
    usersApi = jasmine.createSpyObj<UsersApi>('UsersApi', ['authenticateUser']);
    service = new SilentSsoService(usersApi);
  });

  it('construye prompt=none con PKCE S256 y redirect al html estatico del mismo origen', async () => {
    const spy = respondWith(() => ({ error: 'login_required' }));
    await service.attempt('ping-pro');
    const url = new URL(spy.calls.mostRecent().args[0] as string);
    expect(url.searchParams.get('prompt')).toBe('none');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(window.location.origin + '/assets/auth/silent-check-sso.html');
    expect(url.pathname).toContain('/realms/ping-pro/');
  });

  it('usa el realm publico cuando se solicita', async () => {
    const spy = respondWith(() => ({ error: 'login_required' }));
    await service.attempt('ping-public');
    expect(new URL(spy.calls.mostRecent().args[0] as string).pathname).toContain('/realms/ping-public/');
  });

  ['login_required', 'interaction_required', 'consent_required', 'account_selection_required'].forEach(error => {
    it(`clasifica ${error} como sin sesion`, async () => {
      respondWith(() => ({ error }));
      expect((await service.attempt('ping-pro')).status).toBe('no-session');
    });
  });

  it('clasifica otros errores de Keycloak como transitorios', async () => {
    respondWith(() => ({ error: 'temporarily_unavailable' }));
    expect((await service.attempt('ping-pro')).status).toBe('transient');
  });

  it('el timeout del iframe (sin redireccion) es transitorio', async () => {
    respondWith(() => null);
    expect((await service.attempt('ping-pro')).status).toBe('transient');
    expect(usersApi.authenticateUser).not.toHaveBeenCalled();
  });

  it('rechaza un state distinto al enviado', async () => {
    respondWith(() => ({ code: 'abc', state: 'otro-state' }));
    expect((await service.attempt('ping-pro')).status).toBe('transient');
    expect(usersApi.authenticateUser).not.toHaveBeenCalled();
  });

  it('canjea el codigo con PKCE y devuelve los tokens cuando el nonce coincide', async () => {
    respondWith(sent => ({ code: 'codigo-1', state: sent.get('state') }));
    usersApi.authenticateUser.and.callFake(((_code: string, _pub: boolean, _state: string, nonce: string) => of({
      access_token: 'acc', refresh_token: 'ref', id_token: makeJwt({ nonce })
    })) as any);

    const result = await service.attempt('ping-pro');

    expect(result.status).toBe('success');
    const args = usersApi.authenticateUser.calls.mostRecent().args;
    expect(args[0]).toBe('codigo-1');
    expect(args[4]).toBe(window.location.origin + '/assets/auth/silent-check-sso.html');
    expect(args[5]).toBeTruthy(); // code_verifier
    if (result.status === 'success') {
      expect(result.tokens.accessToken).toBe('acc');
      expect(result.realm).toBe('ping-pro');
    }
  });

  it('descarta la respuesta si el nonce del id_token no coincide', async () => {
    respondWith(sent => ({ code: 'c', state: sent.get('state') }));
    usersApi.authenticateUser.and.returnValue(of({ access_token: 'acc', refresh_token: 'r', id_token: makeJwt({ nonce: 'ajeno' }) }) as any);
    expect((await service.attempt('ping-pro')).status).toBe('transient');
  });

  it('un fallo de red en el canje es transitorio', async () => {
    respondWith(sent => ({ code: 'c', state: sent.get('state') }));
    usersApi.authenticateUser.and.returnValue(throwError(() => ({ status: 503 })));
    expect((await service.attempt('ping-pro')).status).toBe('transient');
  });

  it('no deja iframes ni tokens en el almacenamiento tras fallar', async () => {
    respondWith(() => null);
    await service.attempt('ping-pro');
    expect(document.querySelectorAll('iframe[aria-hidden="true"]').length).toBe(0);
    expect(localStorage.length === 0 || !Object.keys(localStorage).some(k => /token|verifier/i.test(k))).toBeTrue();
  });
});