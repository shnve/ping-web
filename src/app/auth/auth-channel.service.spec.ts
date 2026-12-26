import { AuthChannelMessage, AuthChannelService, HAS_SESSION_KEY } from './auth-channel.service';
import { FakeBroadcastChannel } from './auth-test-utils.test';

describe('AuthChannelService', () => {
  let fake: FakeBroadcastChannel;
  let service: AuthChannelService;
  let received: AuthChannelMessage[];

  beforeEach(() => {
    fake = new FakeBroadcastChannel();
    service = new AuthChannelService(() => fake as unknown as BroadcastChannel);
    received = [];
    service.messages$.subscribe(message => received.push(message));
  });

  afterEach(() => {
    service.ngOnDestroy();
    localStorage.clear();
  });

  it('publica con el identificador de la pestana', () => {
    service.post({ type: 'LOGOUT', reason: 'idle' });
    expect(fake.posted.length).toBe(1);
    expect(fake.posted[0]).toEqual({ type: 'LOGOUT', reason: 'idle', from: service.tabId });
  });

  it('ignora los mensajes propios y entrega los de otras pestanas', () => {
    fake.deliver({ type: 'SESSION_REQUEST', from: service.tabId, reqId: '1' });
    fake.deliver({ type: 'SESSION_REQUEST', from: 'otra-pestana', reqId: '2' });
    expect(received.length).toBe(1);
    expect((received[0] as any).reqId).toBe('2');
  });

  it('usa el evento storage como respaldo del LOGOUT cuando se borra la bandera de sesion', () => {
    window.dispatchEvent(new StorageEvent('storage', { key: HAS_SESSION_KEY, oldValue: '1', newValue: null }));
    expect(received.map(m => m.type)).toEqual(['LOGOUT']);
  });

  it('no emite LOGOUT por otros cambios de almacenamiento', () => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'lang', oldValue: 'es', newValue: 'en' }));
    window.dispatchEvent(new StorageEvent('storage', { key: HAS_SESSION_KEY, oldValue: null, newValue: '1' }));
    expect(received.length).toBe(0);
  });

  it('funciona sin BroadcastChannel (fabrica nula)', () => {
    const sinCanal = new AuthChannelService(() => null);
    expect(() => sinCanal.post({ type: 'LOGOUT' })).not.toThrow();
    sinCanal.ngOnDestroy();
  });
});