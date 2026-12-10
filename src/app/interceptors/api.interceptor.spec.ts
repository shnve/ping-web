import { HttpClient, provideHttpClient, withInterceptorsFromDi, HTTP_INTERCEPTORS } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthTokenStore } from '@app/auth/auth-token.store';
import { makeAccessToken } from '@app/auth/auth-test-utils.test';
import { AuthService } from '@app/auth/auth.service';
import { environment } from '@env/environment';
import { ApiInterceptor } from './api.interceptor';

describe('ApiInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let store: AuthTokenStore;
  let authService: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    authService = jasmine.createSpyObj<AuthService>('AuthService', ['getValidAccessToken']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: HTTP_INTERCEPTORS, useClass: ApiInterceptor, multi: true },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    store = TestBed.inject(AuthTokenStore);
    expect(TestBed.inject(Injector)).toBeTruthy();
  });

  it('agrega Bearer desde memoria a admin-api y secured-api', () => {
    const token = makeAccessToken({ expiresInSeconds: 300 });
    store.setTokens({ accessToken: token });

    http.get(environment.baseAdminApiUrl + 'x').subscribe();
    http.get(environment.baseSecuredApiUrl + 'y').subscribe();

    expect(httpMock.expectOne(environment.baseAdminApiUrl + 'x').request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(httpMock.expectOne(environment.baseSecuredApiUrl + 'y').request.headers.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('sustituye una cabecera Authorization previa que pudo quedar obsoleta', () => {
    const token = makeAccessToken({ expiresInSeconds: 300 });
    store.setTokens({ accessToken: token });

    http.get(environment.baseSecuredApiUrl + 'me', { headers: { Authorization: 'Bearer viejo' } }).subscribe();

    expect(httpMock.expectOne(environment.baseSecuredApiUrl + 'me').request.headers.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('no toca las URLs publicas ni envia el token fuera de las APIs protegidas', () => {
    store.setTokens({ accessToken: makeAccessToken() });

    http.get('https://externo.example.org/data').subscribe();
    http.get(environment.baseApiUrl + 'api/warnings').subscribe();

    expect(httpMock.expectOne('https://externo.example.org/data').request.headers.has('Authorization')).toBeFalse();
    expect(httpMock.expectOne(environment.baseApiUrl + 'api/warnings').request.headers.has('Authorization')).toBeFalse();
  });

  it('sin sesion deja pasar la peticion sin cabecera nueva', () => {
    http.get(environment.baseAdminApiUrl + 'x').subscribe();
    expect(httpMock.expectOne(environment.baseAdminApiUrl + 'x').request.headers.has('Authorization')).toBeFalse();
    expect(authService.getValidAccessToken).not.toHaveBeenCalled();
  });

  it('renueva antes de enviar si al token le quedan menos de 30 s', done => {
    store.setTokens({ accessToken: makeAccessToken({ expiresInSeconds: 5 }) });
    const renewed = makeAccessToken({ expiresInSeconds: 300 });
    authService.getValidAccessToken.and.resolveTo(renewed);

    http.get(environment.baseAdminApiUrl + 'x').subscribe(() => done());

    setTimeout(() => {
      const req = httpMock.expectOne(environment.baseAdminApiUrl + 'x');
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${renewed}`);
      req.flush({});
    }, 20);
  });
});