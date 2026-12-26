import { NgZone } from '@angular/core';
import { AuthService } from '@app/auth/auth.service';
import { Subject, BehaviorSubject } from 'rxjs';
import { EventSourceService } from './eventsource.service';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public readonly path: string, public readonly headers: Record<string, string>) {
    FakeEventSource.instances.push(this);
  }
  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
}

describe('EventSourceService', () => {
  let service: EventSourceService;
  let tokensRefreshed$: Subject<string>;
  let connected$: BehaviorSubject<boolean>;
  let token: string | null;
  let restoreSession: jasmine.Spy;

  beforeEach(() => {
    jasmine.clock().install();
    FakeEventSource.instances = [];
    tokensRefreshed$ = new Subject<string>();
    connected$ = new BehaviorSubject<boolean>(true);
    token = 'token-1';
    restoreSession = jasmine.createSpy('restoreSession').and.callFake(() => Promise.resolve());
    const authService = {
      tokensRefreshed$,
      getConnected$: () => connected$.asObservable(),
      restoreSession,
      getValidAccessToken: () => Promise.resolve(token)
    } as unknown as AuthService;
    service = new EventSourceService(new NgZone({ enableLongStackTrace: false }), authService);
    spyOn(service, 'newEventSource').and.callFake(((path: string, headers: Record<string, string>) =>
      new FakeEventSource(path, headers) as unknown as EventSource) as any);
  });

  afterEach(() => jasmine.clock().uninstall());

  /** Con el reloj simulado solo se resuelven microtareas, por eso se hace un par de vueltas. */
  const settle = async () => { for (let i = 0; i < 5; i++) { await Promise.resolve(); } };

  it('espera a la hidratacion de la sesion y conecta con el token en memoria', async () => {
    const received: string[] = [];
    service.newObservable<string>('secured-api/events?userId=1').subscribe(value => received.push(value));
    await settle();

    expect(restoreSession).toHaveBeenCalled();
    expect(FakeEventSource.instances.length).toBe(1);
    expect(FakeEventSource.instances[0].headers['Authorization']).toBe('Bearer token-1');

    FakeEventSource.instances[0].onmessage?.({ data: '"hola"' });
    FakeEventSource.instances[0].onmessage?.({ data: 'heartbeat' });
    expect(received).toEqual(['"hola"']);
  });

  it('no conecta ni falla cuando no hay sesion', async () => {
    token = null;
    let completed = false;
    service.newObservable('secured-api/events').subscribe({ complete: () => completed = true });
    await settle();
    expect(FakeEventSource.instances.length).toBe(0);
    expect(completed).toBeTrue();
  });

  it('actualiza la cabecera Authorization tras una renovacion sin cerrar la conexion', async () => {
    service.newObservable('secured-api/events').subscribe();
    await settle();
    const source = FakeEventSource.instances[0];

    tokensRefreshed$.next('token-2');

    expect(source.headers['Authorization']).toBe('Bearer token-2');
    expect(source.closed).toBeFalse();
    expect(FakeEventSource.instances.length).toBe(1);
  });

  it('no actua ante errores de reconexion interna del polyfill (readyState CONNECTING)', async () => {
    service.newObservable('secured-api/events').subscribe();
    await settle();
    const source = FakeEventSource.instances[0];
    source.readyState = 0;
    source.onerror?.();
    jasmine.clock().tick(60000);
    await settle();
    expect(FakeEventSource.instances.length).toBe(1);
    expect(source.closed).toBeFalse();
  });

  it('si la conexion queda cerrada reconecta con backoff y el token vigente, sin propagar el error', async () => {
    let errored = false;
    service.newObservable('secured-api/events').subscribe({ error: () => errored = true });
    await settle();
    const first = FakeEventSource.instances[0];

    token = 'token-3';
    first.readyState = 2;
    first.onerror?.();
    expect(first.closed).toBeTrue();
    jasmine.clock().tick(999);
    await settle();
    expect(FakeEventSource.instances.length).toBe(1);
    jasmine.clock().tick(1);
    await settle();

    expect(FakeEventSource.instances.length).toBe(2);
    expect(FakeEventSource.instances[1].headers['Authorization']).toBe('Bearer token-3');
    expect(errored).toBeFalse();
  });

  it('el backoff crece (1 s, 2 s) y se reinicia al abrir la conexion', async () => {
    service.newObservable('secured-api/events').subscribe();
    await settle();

    FakeEventSource.instances[0].readyState = 2;
    FakeEventSource.instances[0].onerror?.();
    jasmine.clock().tick(1000);
    await settle();
    FakeEventSource.instances[1].readyState = 2;
    FakeEventSource.instances[1].onerror?.();
    jasmine.clock().tick(1999);
    await settle();
    expect(FakeEventSource.instances.length).toBe(2);
    jasmine.clock().tick(1);
    await settle();
    expect(FakeEventSource.instances.length).toBe(3);

    FakeEventSource.instances[2].onopen?.();
    FakeEventSource.instances[2].readyState = 2;
    FakeEventSource.instances[2].onerror?.();
    jasmine.clock().tick(1000);
    await settle();
    expect(FakeEventSource.instances.length).toBe(4);
  });

  it('si la instanciacion del polyfill lanza, reintenta con backoff sin propagar el error (L-3)', async () => {
    const spy = service.newEventSource as jasmine.Spy;
    spy.and.throwError('boom');
    let errored = false;
    service.newObservable('secured-api/events').subscribe({ error: () => errored = true });
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);

    spy.and.callFake(((path: string, headers: Record<string, string>) =>
      new FakeEventSource(path, headers) as unknown as EventSource) as any);
    jasmine.clock().tick(1000);
    await settle();

    expect(FakeEventSource.instances.length).toBe(1);
    expect(errored).toBeFalse();
  });

  it('cierra la conexion y completa el flujo al cerrar sesion', async () => {
    let completed = false;
    service.newObservable('secured-api/events').subscribe({ complete: () => completed = true });
    await settle();
    const source = FakeEventSource.instances[0];

    connected$.next(false);

    expect(source.closed).toBeTrue();
    expect(completed).toBeTrue();
  });

  it('cierra la conexion al cancelar la suscripcion y no reconecta', async () => {
    const subscription = service.newObservable('secured-api/events').subscribe();
    await settle();
    const source = FakeEventSource.instances[0];
    source.readyState = 2;
    source.onerror?.();

    subscription.unsubscribe();
    jasmine.clock().tick(60000);
    await settle();

    expect(source.closed).toBeTrue();
    expect(FakeEventSource.instances.length).toBe(1);
  });
});