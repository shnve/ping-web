import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { UsersApi } from '@app/api/users.api';
import { MaritimeServiceType } from '@app/models/maritime-service.model';
import { ProUserRole, ServiceRole } from '@app/models/pro-user.model';
import { AuthenticatedUser } from '@app/models/public-user.model';
import { PermissionsProvider } from '@app/privileges/permissions-provider';
import { SessionState } from '@app/states/session.state';
import { SCOPE } from '@app/types/scope';
import { MockProvider } from 'ng-mocks';
import { of } from 'rxjs';
import { AUTH_CHANNEL_FACTORY, AuthChannelService, HAS_SESSION_KEY, SESSION_REALM_KEY, SessionPayload } from './auth-channel.service';
import { AuthTokenStore } from './auth-token.store';
import { FakeBroadcastChannel, makeAccessToken } from './auth-test-utils.test';
import { AUTH_EPOCH_KEY, AuthService, LOGOUT_REASON_KEY } from './auth.service';
import { LAST_ACTIVITY_KEY, SessionActivityService } from './session-activity.service';
import { SilentSsoService } from './silent-sso.service';

const USER = { id: 'u1', title: 'MR', firstname: 'Ana', lastname: 'Perez', hasNotificationsSound: false, serviceRoles: [] } as any as AuthenticatedUser;

describe('AuthService', () => {
  let service: AuthService;
  let fake: FakeBroadcastChannel;
  let silent: jasmine.SpyObj<SilentSsoService>;
  let usersApi: jasmine.SpyObj<UsersApi>;
  let httpMock: HttpTestingController;
  let mockSessionState: SessionState;

  const create = (): AuthService => {
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    mockSessionState = TestBed.inject(SessionState);
    spyOn<any>(service, 'navigateTo');
    // Sin temporizadores de renovacion en segundo plano: dejarian el lock retenido en otras pruebas
    spyOn<any>(service, 'startRefresh');
    return service;
  };

  const tokens = (options: Parameters<typeof makeAccessToken>[0] = {}) =>
    ({ accessToken: makeAccessToken(options), refreshToken: 'refresh-1', idToken: 'id-1' });

  const offerPayload = (options: Parameters<typeof makeAccessToken>[0] = {}): SessionPayload => {
    const t = tokens(options);
    return { ...t, exp: Math.floor(Date.now() / 1000) + (options.expiresInSeconds ?? 300), user: USER, realm: options.realm ?? 'ping-pro' };
  };

  /** Una "pestana hermana" que responde a SESSION_REQUEST con la oferta indicada. */
  const siblingOffers = (payload: SessionPayload) => {
    fake.autoReply = message => {
      if (message.type === 'SESSION_REQUEST') {
        setTimeout(() => fake.deliver({ type: 'SESSION_OFFER', from: 'hermana', reqId: message.reqId, payload }), 0);
      }
    };
  };

  const markFlags = (realm = 'ping-pro', idleAgoMs = 1000) => {
    localStorage.setItem(HAS_SESSION_KEY, '1');
    localStorage.setItem(SESSION_REALM_KEY, realm);
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now() - idleAgoMs));
  };

  const nextTokenRequest = async (): Promise<TestRequest> => {
    for (let i = 0; i < 100; i++) {
      const found = httpMock.match(req => req.url.includes('/protocol/openid-connect/token'));
      if (found.length) {
        return found[0];
      }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('No se emitio la peticion de renovacion');
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fake = new FakeBroadcastChannel();
    silent = jasmine.createSpyObj<SilentSsoService>('SilentSsoService', ['attempt']);
    usersApi = jasmine.createSpyObj<UsersApi>('UsersApi', ['me']);
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      providers: [
        PermissionsProvider,
        MockProvider(SessionState),
        { provide: AUTH_CHANNEL_FACTORY, useValue: () => fake },
        { provide: SilentSsoService, useValue: silent },
        { provide: UsersApi, useValue: usersApi },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
      ]
    });
  });

  afterEach(() => {
    TestBed.inject(SessionActivityService).stop();
    // TestBed no destruye los servicios (destroyAfterEach: false): se libera el listener storage para que una
    // instancia conectada de esta suite no navegue cuando otras pruebas disparan eventos storage en window.
    TestBed.inject(AuthChannelService).ngOnDestroy();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('almacenamiento (spec-003, 2A.2)', () => {
    it('no deja tokens ni usuario en localStorage ni sessionStorage tras establecer la sesion', () => {
      create();
      const t = tokens();
      service.establishSession(t, USER);

      const dump = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      [t.accessToken, t.refreshToken, t.idToken, 'access_token', 'refresh_token', 'id_token', 'authenticated_user', 'U2FsdGVkX1', 'Perez']
        .forEach(sensitive => expect(dump).not.toContain(sensitive));
      expect(localStorage.getItem(HAS_SESSION_KEY)).toBe('1');
      expect(localStorage.getItem(SESSION_REALM_KEY)).toBe('ping-pro');
      expect(service.getToken()).toBe(t.accessToken);
      expect(service.isConnected).toBeTrue();
    });

    it('borra las claves heredadas de versiones anteriores en el primer arranque', () => {
      ['access_token', 'refresh_token', 'id_token', 'authenticated_user', '_state', '_nonce', '_pkce_verifier']
        .forEach(key => localStorage.setItem(key, 'U2FsdGVkX1-ejemplo'));
      create();
      ['access_token', 'refresh_token', 'id_token', 'authenticated_user', '_state', '_nonce', '_pkce_verifier']
        .forEach(key => expect(localStorage.getItem(key)).toBeNull());
    });

    it('el realm publico queda registrado en pisac_session_realm', () => {
      create();
      service.establishSession(tokens({ realm: 'ping-public', roles: [] }), USER);
      expect(localStorage.getItem(SESSION_REALM_KEY)).toBe('ping-public');
    });
  });

  describe('restoreSession (F5 / pestana nueva)', () => {
    it('visitante anonimo: resuelve de inmediato, sin canal ni peticiones a Keycloak', async () => {
      create();
      await service.restoreSession();
      expect(service.isConnected).toBeFalse();
      expect(fake.posted.length).toBe(0);
      expect(silent.attempt).not.toHaveBeenCalled();
      httpMock.expectNone(() => true);
    });

    it('con una pestana hermana: hidrata desde el canal sin llamar a Keycloak', async () => {
      create();
      markFlags();
      const payload = offerPayload();
      siblingOffers(payload);

      await service.restoreSession();

      expect(service.isConnected).toBeTrue();
      expect(service.getToken()).toBe(payload.accessToken);
      expect(service.getAuthenticatedUser()).toEqual(USER);
      expect(silent.attempt).not.toHaveBeenCalled();
      httpMock.expectNone(() => true);
    });

    it('sin hermanas: usa prompt=none con el realm guardado y establece la sesion', async () => {
      create();
      markFlags('ping-public');
      const t = tokens({ realm: 'ping-public', roles: [] });
      silent.attempt.and.resolveTo({ status: 'success', tokens: t, realm: 'ping-public' });
      usersApi.me.and.returnValue(of(USER));

      await service.restoreSession();

      expect(silent.attempt).toHaveBeenCalledWith('ping-public');
      expect(usersApi.me).toHaveBeenCalledWith(t.accessToken);
      expect(service.isConnected).toBeTrue();
      expect(service.getToken()).toBe(t.accessToken);
    });

    it('sin realm guardado asume ping-pro', async () => {
      create();
      localStorage.setItem(HAS_SESSION_KEY, '1');
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
      silent.attempt.and.resolveTo({ status: 'no-session' });

      await service.restoreSession();

      expect(silent.attempt).toHaveBeenCalledWith('ping-pro');
    });

    it('login_required: borra la bandera y el realm y continua como visitante', async () => {
      create();
      markFlags();
      silent.attempt.and.resolveTo({ status: 'no-session' });

      await service.restoreSession();

      expect(service.isConnected).toBeFalse();
      expect(localStorage.getItem(HAS_SESSION_KEY)).toBeNull();
      expect(localStorage.getItem(SESSION_REALM_KEY)).toBeNull();
    });

    it('error transitorio: conserva bandera y realm, sin tokens ni sesion (D-7)', async () => {
      create();
      markFlags('ping-public');
      silent.attempt.and.resolveTo({ status: 'transient' });
      spyOn(console, 'warn');

      await service.restoreSession();

      expect(service.isConnected).toBeFalse();
      expect(localStorage.getItem(HAS_SESSION_KEY)).toBe('1');
      expect(localStorage.getItem(SESSION_REALM_KEY)).toBe('ping-public');
      expect(service.getToken()).toBeNull();
    });

    it('inactividad vencida: no hidrata, limpia banderas y marca el motivo idle', async () => {
      create();
      markFlags('ping-pro', 11 * 60000);

      await service.restoreSession();

      expect(service.isConnected).toBeFalse();
      expect(localStorage.getItem(HAS_SESSION_KEY)).toBeNull();
      expect(sessionStorage.getItem(LOGOUT_REASON_KEY)).toBe('idle');
      expect(fake.posted.length).toBe(0);
      expect(silent.attempt).not.toHaveBeenCalled();
    });

    it('el realm publico tolera 30 min de inactividad', async () => {
      create();
      markFlags('ping-public', 20 * 60000);
      silent.attempt.and.resolveTo({ status: 'no-session' });

      await service.restoreSession();

      expect(silent.attempt).toHaveBeenCalledWith('ping-public');
      expect(sessionStorage.getItem(LOGOUT_REASON_KEY)).toBeNull();
    });

    it('es idempotente: una segunda llamada reutiliza la misma promesa', async () => {
      create();
      expect(service.restoreSession()).toBe(service.restoreSession());
    });
  });

  describe('cierre de sesion entre pestanas', () => {
    it('logout difunde LOGOUT, borra memoria y banderas y navega a Keycloak', () => {
      create();
      service.establishSession(tokens(), USER);

      service.logout('idle');

      expect(fake.posted.some(m => m.type === 'LOGOUT' && m.reason === 'idle')).toBeTrue();
      expect(service.getToken()).toBeNull();
      expect(service.isConnected).toBeFalse();
      [HAS_SESSION_KEY, SESSION_REALM_KEY, AUTH_EPOCH_KEY].forEach(key => expect(localStorage.getItem(key)).toBeNull());
      expect(localStorage.getItem(LOGOUT_REASON_KEY)).toBe('idle');
      expect((service as any).navigateTo).toHaveBeenCalledWith(jasmine.stringMatching(/openid-connect\/logout/));
    });

    it('al recibir LOGOUT de otra pestana limpia la memoria y vuelve a /', () => {
      create();
      service.establishSession(tokens(), USER);
      localStorage.setItem(LOGOUT_REASON_KEY, 'expired');

      fake.deliver({ type: 'LOGOUT', from: 'otra' });

      expect(service.getToken()).toBeNull();
      expect(service.isConnected).toBeFalse();
      expect(sessionStorage.getItem(LOGOUT_REASON_KEY)).toBe('expired');
      expect((service as any).navigateTo).toHaveBeenCalledWith('/');
    });

    it('un visitante no se redirige cuando otra pestana cierra sesion', () => {
      create();
      fake.deliver({ type: 'LOGOUT', from: 'otra' });
      expect((service as any).navigateTo).not.toHaveBeenCalled();
    });
  });

  describe('renovacion coordinada', () => {
    it('renueva en Keycloak, difunde TOKENS_UPDATED y escribe la epoca', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 20 }), USER);
      const emitted: string[] = [];
      service.tokensRefreshed$.subscribe(token => emitted.push(token));
      const renewed = makeAccessToken({ expiresInSeconds: 300 });

      const done = service.refreshAccessToken().toPromise();
      const request = await nextTokenRequest();
      expect(request.request.body.toString()).toContain('grant_type=refresh_token');
      request.flush({ access_token: renewed, refresh_token: 'refresh-2', id_token: 'id-2' });
      await done;

      expect(service.getToken()).toBe(renewed);
      expect(service.getRefreshToken()).toBe('refresh-2');
      const update = fake.posted.find(m => m.type === 'TOKENS_UPDATED');
      expect(update).toBeTruthy();
      expect(localStorage.getItem(AUTH_EPOCH_KEY)).toBe(String(update.payload.exp));
      expect(emitted).toEqual([renewed]);
    });

    it('con epoca mayor (otra pestana ya renovo) pide la sesion y no llama a Keycloak', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 20 }), USER);
      const newer = offerPayload({ expiresInSeconds: 300 });
      localStorage.setItem(AUTH_EPOCH_KEY, String(newer.exp));
      siblingOffers(newer);

      await service.refreshAccessToken().toPromise();

      expect(service.getToken()).toBe(newer.accessToken);
      httpMock.expectNone(req => req.url.includes('/protocol/openid-connect/token'));
    });

    it('invalid_grant: primero pide la sesion a las hermanas', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 20 }), USER);
      const newer = offerPayload({ expiresInSeconds: 300 });
      siblingOffers(newer);

      const done = service.refreshAccessToken().toPromise();
      (await nextTokenRequest()).flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
      await done;

      expect(service.getToken()).toBe(newer.accessToken);
      expect(silent.attempt).not.toHaveBeenCalled();
    });

    it('invalid_grant sin hermanas: recurre a prompt=none', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 20 }), USER);
      const recovered = tokens({ expiresInSeconds: 300 });
      silent.attempt.and.resolveTo({ status: 'success', tokens: recovered, realm: 'ping-pro' });

      const done = service.refreshAccessToken().toPromise();
      (await nextTokenRequest()).flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
      await done;

      expect(silent.attempt).toHaveBeenCalledWith('ping-pro');
      expect(service.getToken()).toBe(recovered.accessToken);
    });

    it('invalid_grant sin hermanas ni sesion SSO: propaga el error (el llamador cierra la sesion)', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 20 }), USER);
      silent.attempt.and.resolveTo({ status: 'no-session' });

      const done = service.refreshAccessToken().toPromise();
      (await nextTokenRequest()).flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });

      await expectAsync(done).toBeRejected();
    });

    it('N peticiones concurrentes con refresh fallido: un solo intento y un solo logout (M-2)', async () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 10 }), USER);
      silent.attempt.and.resolveTo({ status: 'no-session' });
      const logoutSpy = spyOn(service, 'logout').and.callThrough();

      const callers = [1, 2, 3, 4, 5].map(() => service.getValidAccessToken());
      (await nextTokenRequest()).flush({ error: 'invalid_grant' }, { status: 400, statusText: 'Bad Request' });
      await Promise.all(callers);

      httpMock.expectNone(req => req.url.includes('/protocol/openid-connect/token'));
      expect(silent.attempt).toHaveBeenCalledTimes(1);
      expect(logoutSpy).toHaveBeenCalledTimes(1);
      expect(logoutSpy).toHaveBeenCalledWith('expired');
      expect(service.getToken()).toBeNull();
      // tras el cierre de sesion, nuevos llamadores no reintentan
      expect(await service.getValidAccessToken()).toBeNull();
    });

    it('al recibir TOKENS_UPDATED con exp mayor actualiza la memoria y notifica', () => {
      create();
      service.establishSession(tokens({ expiresInSeconds: 60 }), USER);
      const emitted: string[] = [];
      service.tokensRefreshed$.subscribe(token => emitted.push(token));
      const newer = makeAccessToken({ expiresInSeconds: 600 });
      const exp = Math.floor(Date.now() / 1000) + 600;

      fake.deliver({ type: 'TOKENS_UPDATED', from: 'otra', payload: { accessToken: newer, refreshToken: 'r9', idToken: 'i9', exp } });

      expect(service.getToken()).toBe(newer);
      expect(emitted).toEqual([newer]);
    });

    it('ignora TOKENS_UPDATED con exp menor o igual', () => {
      create();
      const current = tokens({ expiresInSeconds: 600 });
      service.establishSession(current, USER);

      fake.deliver({ type: 'TOKENS_UPDATED', from: 'otra', payload: { accessToken: 'viejo', refreshToken: 'r', idToken: 'i', exp: 1 } });

      expect(service.getToken()).toBe(current.accessToken);
    });

    it('getValidAccessToken devuelve el token si le queda vigencia y null sin sesion', async () => {
      create();
      expect(await service.getValidAccessToken()).toBeNull();
      const t = tokens({ expiresInSeconds: 300 });
      service.establishSession(t, USER);
      expect(await service.getValidAccessToken()).toBe(t.accessToken);
    });
  });

  describe('transiciones de conexion', () => {
    it('connected$ emite solo en la transicion a conectado', () => {
      create();
      const emitted: boolean[] = [];
      service.getConnected$().subscribe(value => emitted.push(value));
      service.establishSession(tokens(), USER);
      service.establishSession(tokens(), USER);
      expect(emitted).toEqual([true]);
    });
  });

  describe('roles', () => {
    beforeEach(() => create());

    it('should isProUser true', () => {
      TestBed.inject(AuthTokenStore).setTokens({ accessToken: makeAccessToken({ roles: ['service-user'] }) });
      expect(service.isProUser()).toBeTrue();
    });

    it('un usuario publico no es profesional', () => {
      TestBed.inject(AuthTokenStore).setTokens({ accessToken: makeAccessToken({ realm: 'ping-public', roles: [] }) });
      expect(service.isProUser()).toBeFalse();
      expect(service.isPublicUser()).toBeTrue();
    });

    it('should isMaritimeNoticeProducer', done => {
      // Given
      spyOn(service, 'hasRoleServiceUser').and.returnValue(true);
      spyOn(service, 'getAuthenticatedUser').and.returnValue({
        serviceId: '69a6e75d-4b15-41e6-a65a-dc739f8e7d36',
        serviceRoles: [ServiceRole.SERVICE_OPERATOR],
        noticeProducer: true
      } as any as AuthenticatedUser);

      // When
      const result = service.isMaritimeNoticeProducer();

      // Then
      expect(result).toBeTrue();
      done();
    });

    it('should not isMaritimeNoticeProducer (1)', done => {
      // Given
      spyOn(service, 'hasRoleServiceUser').and.returnValue(true);
      spyOn(service, 'getAuthenticatedUser').and.returnValue({
        serviceId: '69a6e75d-4b15-41e6-a65a-dc739f8e7d36',
        serviceRoles: [ServiceRole.SERVICE_OPERATOR],
        noticeProducer: false
      } as any as AuthenticatedUser);

      // When
      const result = service.isMaritimeNoticeProducer();

      // Then
      expect(result).toBeFalse();
      done();
    });

    it('should not isMaritimeNoticeProducer (2)', done => {
      // Given
      spyOn(service, 'hasRoleServiceUser').and.returnValue(false);
      spyOn(service, 'getAuthenticatedUser').and.returnValue({
        serviceId: '69a6e75d-4b15-41e6-a65a-dc739f8e7d36',
        serviceRoles: [ServiceRole.SERVICE_OPERATOR],
        noticeProducer: true
      } as any as AuthenticatedUser);

      // When
      const result = service.isMaritimeNoticeProducer();

      // Then
      expect(result).toBeFalse();
      done();
    });

    it('should return true when calling isBri()', done => {
      // Given
      const user: AuthenticatedUser = {
        title: '',
        firstname: '',
        lastname: '',
        hasNotificationsSound: false,
        serviceRoles: [{
          serviceRole: ServiceRole.SERVICE_ADMIN,
          serviceId: 'service-id',
          type: MaritimeServiceType.BRI,
          surveyOwner: true,
          shomService: true,
          folderManager: false
        }]
      };
      spyOn(mockSessionState, 'getUserInfo').and.returnValue(user);
      spyOn(service, 'isLoggedIn').and.returnValue(true);

      // When
      const res = service.isBri();

      // Then
      expect(res).toBeTrue();

      done();
    });

    it('should return false when calling isBri()', done => {
      // Given
      const user: AuthenticatedUser = {
        title: '',
        firstname: '',
        lastname: '',
        hasNotificationsSound: false,
        serviceRoles: [{
          serviceRole: ServiceRole.SERVICE_ADMIN,
          serviceId: 'service-id',
          type: MaritimeServiceType.NAVAREA_COORDINATOR,
          surveyOwner: true,
          shomService: true,
          folderManager: false
        }]
      };
      spyOn(mockSessionState, 'getUserInfo').and.returnValue(user);
      spyOn(service, 'isLoggedIn').and.returnValue(true);

      // When
      const res = service.isBri();

      // Then
      expect(res).toBeFalse();

      done();
    });

    it('evalua hasAccess en suscriptores de connected$ tras cargar permissions.json despues de instanciar AuthService', async () => {
      // beforeEach ya instancio AuthService (y PrivilegesService) antes de PermissionsProvider.load(), igual que APP_INITIALIZER
      const permissionsProvider = TestBed.inject(PermissionsProvider);
      const loadPromise = permissionsProvider.load();
      httpMock.expectOne('assets/permissions.json').flush({
        permissions: [{
          scope: SCOPE.WARNING,
          access: { FUNCTIONAL_ADMIN: false, SERVICE_USER: true },
          actions: [{ mgmtRule: 'DPC_07', label: 'creation', access: { FUNCTIONAL_ADMIN: false, SERVICE_USER: true } }]
        }]
      });
      await loadPromise;

      const observedAccess: boolean[] = [];
      const sub = service.getConnected$().subscribe(connected => {
        if (connected) {
          observedAccess.push(service.hasAccess(SCOPE.WARNING));
        }
      });

      const functionalAdmin: AuthenticatedUser = {
        ...USER,
        role: ProUserRole.FUNCTIONAL_ADMIN,
        noticeProducer: false
      };
      expect(() => service.establishSession(tokens({ realm: 'ping-pro' }), functionalAdmin)).not.toThrow();
      expect(observedAccess).toEqual([false]);

      const serviceOperator: AuthenticatedUser = {
        ...USER,
        role: ProUserRole.SERVICE_USER,
        noticeProducer: true,
        serviceRoles: [{
          serviceRole: ServiceRole.SERVICE_OPERATOR,
          serviceId: 'shn',
          type: MaritimeServiceType.NAVAREA_COORDINATOR,
          surveyOwner: false,
          shomService: true,
          folderManager: false
        }]
      };
      service.establishSession(tokens({ realm: 'ping-pro' }), serviceOperator);
      expect(service.hasAccess(SCOPE.WARNING)).toBeTrue();
      expect(service.hasAccess(SCOPE.WARNING, 'creation')).toBeTrue();

      sub.unsubscribe();
    });
  });
});
