import { OidcHandshakeStore, pkceVerifierKey, stateKey } from './oidc-handshake.store';

describe('OidcHandshakeStore', () => {
  const store = new OidcHandshakeStore();

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('guarda en sessionStorage y nunca en localStorage', () => {
    store.put(stateKey, 'abc');
    expect(sessionStorage.getItem(stateKey)).toBe('abc');
    expect(localStorage.getItem(stateKey)).toBeNull();
  });

  it('take() lee y borra en un solo paso', () => {
    store.put(pkceVerifierKey, 'verificador');
    expect(store.take(pkceVerifierKey)).toBe('verificador');
    expect(store.take(pkceVerifierKey)).toBeNull();
  });
});