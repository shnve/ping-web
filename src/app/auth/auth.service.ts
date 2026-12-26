import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, Injector } from '@angular/core';
import { TokenResponse, UsersApi } from '@app/api/users.api';
import {
  AuthChannelMessage, AuthChannelService, HAS_SESSION_KEY, SESSION_REALM_KEY, SessionPayload
} from '@app/auth/auth-channel.service';
import { AuthTokens, AuthTokenStore } from '@app/auth/auth-token.store';
import { nonceKey, OidcHandshakeStore, pkceVerifierKey, stateKey } from '@app/auth/oidc-handshake.store';
import { createPkceChallenge, createPkceVerifier } from '@app/auth/pkce';
import { LAST_ACTIVITY_KEY, SessionActivityService } from '@app/auth/session-activity.service';
import { SilentSsoService } from '@app/auth/silent-sso.service';
import { AreasFacade } from '@app/facades/areas.facade';
import { MaritimeServiceType, ServiceNetwork, ServiceRole } from '@app/models/maritime-service.model';
import { ServiceUserRole } from '@app/models/pro-user.model';
import { PrivilegesService } from '@app/privileges/privileges.service';
import { SessionState } from '@app/states/session.state';
import { ProfileMode } from '@app/types/profile';
import { SCOPE } from '@app/types/scope';
import { environment } from '@env/environment';
import { JwtHelperService } from 'angular-jwt-updated';
import { pick } from 'lodash-es';
import { nanoid } from 'nanoid';
import { from, Observable, ReplaySubject, Subject } from 'rxjs';
import { take } from 'rxjs/operators';
import { AuthenticatedUser } from '../models/public-user.model';

const helper = new JwtHelperService();
const pingApiKey = 'ping-api';
const roleFunctionalAdmin = 'functional-admin';
const roleServiceUser = 'service-user';

// PISAC (spec-003): el handshake OIDC vive ahora en sessionStorage (OidcHandshakeStore); se reexportan las claves
// para no romper las importaciones existentes.
export { stateKey, nonceKey, pkceVerifierKey };

/** PISAC: motivo del ultimo cierre de sesion automatico (lo muestra SessionTimeoutComponent al volver al portal). */
export type LogoutReason = 'idle' | 'expired';
export const LOGOUT_REASON_KEY = 'pisac_logout_reason';
/** PISAC (spec-003 3.6): `exp` (segundos) del ultimo access token emitido; no sensible. Indica que otra pestana renovo. */
export const AUTH_EPOCH_KEY = 'pisac_auth_epoch';
const REFRESH_LOCK_NAME = 'pisac-token-refresh';
/** Claves heredadas (antes de spec-003) que se borran de forma incondicional en el primer arranque. */
const LEGACY_STORAGE_KEYS = ['access_token', 'refresh_token', 'id_token', 'authenticated_user', '_state', '_nonce', '_pkce_verifier'];
/** Margen minimo de vigencia del access token antes de renovarlo bajo demanda. */
const MIN_TOKEN_VALIDITY_MS = 30000;
const OFFER_GRACE_MS = 25;
const REFRESH_RECOVERY_WAIT_MS = 250;

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  isConnected = false;
  readonly connected$ = new ReplaySubject<boolean>(1);
  /** Emite el nuevo access token cada vez que se renueva (local o recibido de otra pestana). */
  readonly tokensRefreshed$ = new Subject<string>();

  private refreshTimeout: any;
  private restorePromise: Promise<void> | null = null;
  private inFlightRefresh: Promise<void> | null = null;

  constructor(private readonly privilegesService: PrivilegesService,
    private readonly httpClient: HttpClient,
    private readonly areasFacade: AreasFacade,
    private readonly sessionState: SessionState,
    private readonly sessionActivity: SessionActivityService,
    private readonly tokenStore: AuthTokenStore,
    private readonly channel: AuthChannelService,
    private readonly handshake: OidcHandshakeStore,
    private readonly injector: Injector) {

    // PISAC (spec-003 3.2): migracion - los tokens ya no se guardan en el navegador; se borran los restos de versiones anteriores.
    LEGACY_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));

    this.channel.messages$.subscribe(message => this.handleChannelMessage(message));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Restauracion de la sesion (F5 / pestana nueva) - spec-003 3.4
  // ---------------------------------------------------------------------------------------------------------------

  /** Recupera la sesion en memoria sin pedir credenciales. Se invoca desde APP_INITIALIZER; nunca rechaza. */
  public restoreSession(): Promise<void> {
    if (!this.restorePromise) {
      this.restorePromise = this.withTimeout(this.doRestoreSession(), environment.keycloak.sessionRestoreTimeoutMs)
        .catch(() => console.warn('[PISAC] No se pudo restaurar la sesion; se continua como visitante'));
    }
    return this.restorePromise;
  }

  private async doRestoreSession(): Promise<void> {
    // El canje del codigo OIDC lo hace RedirectAfterAuthenticationComponent
    if (window.location.pathname.startsWith('/redirect')) {
      return;
    }
    // Visitante anonimo: sin bandera no hay nada que recuperar ni peticiones a Keycloak
    if (localStorage.getItem(HAS_SESSION_KEY) !== '1') {
      return;
    }
    const realm = localStorage.getItem(SESSION_REALM_KEY) || environment.keycloak.proRealm;
    const idleMinutes = realm === environment.keycloak.publicRealm
      ? environment.keycloak.idleTimeoutMinutes.public : environment.keycloak.idleTimeoutMinutes.pro;
    const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || 0;
    if (Date.now() - lastActivity >= idleMinutes * 60000) {
      // sesion abierta pero sin actividad durante mas del tiempo permitido (p. ej. equipo suspendido)
      this.clearSessionFlags();
      sessionStorage.setItem(LOGOUT_REASON_KEY, 'idle');
      return;
    }

    const offer = await this.requestSessionFromSiblings(environment.keycloak.siblingTabWaitMs);
    if (offer) {
      this.applySessionPayload(offer);
      return;
    }

    await this.withRefreshLock(async () => {
      // otra pestana pudo establecer la sesion mientras esperabamos el turno
      const lateOffer = await this.requestSessionFromSiblings(environment.keycloak.siblingTabWaitMs);
      if (lateOffer) {
        this.applySessionPayload(lateOffer);
        return;
      }
      await this.restoreFromSilentSso(realm);
    });
  }

  /** Fallback `prompt=none`. Debe ejecutarse dentro del lock de renovacion (una sola cadena de refresh token). */
  private async restoreFromSilentSso(realm: string): Promise<boolean> {
    const result = await this.injector.get(SilentSsoService).attempt(realm);
    if (result.status === 'success') {
      this.tokenStore.setTokens(result.tokens);
      try {
        const user = await this.injector.get(UsersApi).me(result.tokens.accessToken).toPromise();
        this.establishSession(result.tokens, user, { markActivity: false });
        return true;
      } catch {
        this.tokenStore.clear();
        console.warn('[PISAC] No se pudo cargar el perfil tras la recuperacion silenciosa');
        return false;
      }
    }
    if (result.status === 'no-session') {
      this.clearSessionFlags();
    } else {
      // spec-003 D-7: se conserva la bandera para reintentar en la proxima carga, sin avisos al usuario
      console.warn('[PISAC] Recuperacion silenciosa de la sesion no disponible por ahora');
    }
    return false;
  }

  /** Pide la sesion a las pestanas hermanas y devuelve la oferta con mayor `exp` recibida en la ventana. */
  private requestSessionFromSiblings(waitMs: number): Promise<SessionPayload | null> {
    return new Promise(resolve => {
      const reqId = this.channel.newRequestId();
      let best: SessionPayload | null = null;
      let graceTimer: any = null;
      const finish = (): void => {
        clearTimeout(hardTimer);
        clearTimeout(graceTimer);
        subscription.unsubscribe();
        resolve(best);
      };
      const subscription = this.channel.messages$.subscribe(message => {
        if (message.type === 'SESSION_OFFER' && message.reqId === reqId) {
          if (!best || message.payload.exp > best.exp) {
            best = message.payload;
          }
          if (!graceTimer) {
            graceTimer = setTimeout(finish, OFFER_GRACE_MS);
          }
        }
      });
      const hardTimer = setTimeout(finish, waitMs);
      this.channel.post({ type: 'SESSION_REQUEST', reqId });
    });
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), ms);
      promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Canal entre pestanas - spec-003 3.3
  // ---------------------------------------------------------------------------------------------------------------

  private handleChannelMessage(message: AuthChannelMessage): void {
    switch (message.type) {
      case 'SESSION_REQUEST': {
        const token = this.tokenStore.accessToken;
        const user = this.tokenStore.user;
        if (token && user && !this.isExpired(token)) {
          this.channel.post({
            type: 'SESSION_OFFER',
            reqId: message.reqId,
            payload: {
              accessToken: token,
              refreshToken: this.tokenStore.refreshToken,
              idToken: this.tokenStore.idToken,
              exp: this.expOf(token),
              user,
              realm: this.realmOfToken(token)
            }
          });
        }
        break;
      }
      case 'TOKENS_UPDATED':
        if (this.isConnected && message.payload.exp > this.expOf(this.tokenStore.accessToken)) {
          this.tokenStore.setTokens({
            accessToken: message.payload.accessToken,
            refreshToken: message.payload.refreshToken,
            idToken: message.payload.idToken
          });
          this.startRefresh();
          this.tokensRefreshed$.next(message.payload.accessToken);
        }
        break;
      case 'USER_UPDATED':
        if (this.isConnected) {
          this.tokenStore.setUser(message.user);
          this.sessionState.setUserInfo(message.user);
        }
        break;
      case 'LOGOUT':
        this.handleRemoteLogout();
        break;
      default:
        break;
    }
  }

  private handleRemoteLogout(): void {
    if (!this.isConnected) {
      return;
    }
    const reason = localStorage.getItem(LOGOUT_REASON_KEY);
    if (reason) {
      sessionStorage.setItem(LOGOUT_REASON_KEY, reason);
    }
    this.resetInMemorySession();
    this.navigateTo('/');
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Establecimiento y cierre de sesion
  // ---------------------------------------------------------------------------------------------------------------

  /** Guarda la sesion en memoria y deja solo banderas no sensibles en localStorage. */
  public establishSession(tokens: AuthTokens, user: AuthenticatedUser, options: { markActivity?: boolean } = { markActivity: true }): void {
    this.tokenStore.setTokens(tokens);
    this.tokenStore.setUser(user);
    localStorage.setItem(HAS_SESSION_KEY, '1');
    localStorage.setItem(SESSION_REALM_KEY, this.realmOfToken(tokens.accessToken));
    localStorage.setItem(AUTH_EPOCH_KEY, String(this.expOf(tokens.accessToken)));
    localStorage.removeItem(LOGOUT_REASON_KEY);
    if (options.markActivity !== false) {
      this.sessionActivity.markActivity(true);
    }
    this.loadLoginInformationInState(user);
    this.setPreferredArea(user);
  }

  /** Compatibilidad: usado por AccountValidationComponent tras habilitar al usuario con el token ya en memoria. */
  public login(authenticatedUser: AuthenticatedUser, token: string): void {
    this.establishSession({
      accessToken: token,
      refreshToken: this.tokenStore.refreshToken,
      idToken: this.tokenStore.idToken
    }, authenticatedUser);
  }

  private applySessionPayload(payload: SessionPayload): void {
    this.establishSession(
      { accessToken: payload.accessToken, refreshToken: payload.refreshToken, idToken: payload.idToken },
      payload.user,
      { markActivity: false }
    );
  }

  private setPreferredArea(authenticatedUser: AuthenticatedUser): void {
    if (authenticatedUser.preferredAreaId) {
      this.areasFacade.getAreas$().pipe(take(1)).subscribe(() => this.areasFacade.selectAreaById(authenticatedUser.preferredAreaId));
    }
  }

  private loadLoginInformationInState(authenticatedUser: AuthenticatedUser): void {
    this.sessionState.setUserInfo(authenticatedUser);
    this.sessionActivity.start(this.getIdleTimeoutMinutes(), environment.keycloak.idleWarningSeconds);
    this.startRefresh();
    // connected$ emite solo en transiciones (evita conexiones SSE duplicadas)
    if (!this.isConnected) {
      this.isConnected = true;
      this.connected$.next(true);
    }
  }

  /** Navegacion completa del navegador (aislada para poder sustituirla en las pruebas). */
  protected navigateTo(url: string): void {
    window.location.href = url;
  }

  public getConnected$(): Observable<boolean> {
    return this.connected$;
  }

  public redirectToLoginPage(profileMode: ProfileMode, redirectToAfterAuthentication = '/'): void {
    this.navigateTo(this.buildKeycloakUrlLogin(profileMode, redirectToAfterAuthentication));
  }

  /**
   * Cierra la sesion en el portal (todas las pestanas) y en Keycloak.
   * @param reason motivo del cierre automatico (inactividad o sesion vencida); se muestra al volver al portal.
   */
  public logout(reason?: LogoutReason): void {
    const logoutUrl = this.buildKeycloakUrlLogout();
    if (reason) {
      localStorage.setItem(LOGOUT_REASON_KEY, reason);
      sessionStorage.setItem(LOGOUT_REASON_KEY, reason);
    }
    this.channel.post({ type: 'LOGOUT', reason });
    this.resetInMemorySession();
    this.navigateTo(logoutUrl);
  }

  /** Borra la memoria y las banderas, y detiene renovacion y actividad. */
  private resetInMemorySession(): void {
    this.clearSessionFlags();
    this.tokenStore.clear();
    this.isConnected = false;
    this.connected$.next(false);
    this.sessionActivity.stop();
    clearTimeout(this.refreshTimeout);
  }

  /** Borra las banderas no sensibles de sesion (la ultima actividad tambien, como antes). */
  private clearSessionFlags(): void {
    localStorage.removeItem(HAS_SESSION_KEY);
    localStorage.removeItem(SESSION_REALM_KEY);
    localStorage.removeItem(AUTH_EPOCH_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  }

  /** Minutos de inactividad permitidos segun el realm del token (profesional o publico). */
  private getIdleTimeoutMinutes(): number {
    const token = this.getToken();
    const isPublic = !!token && helper.decodeToken(token)?.iss?.endsWith(environment.keycloak.publicRealm);
    return isPublic ? environment.keycloak.idleTimeoutMinutes.public : environment.keycloak.idleTimeoutMinutes.pro;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Acceso a tokens y usuario (solo memoria)
  // ---------------------------------------------------------------------------------------------------------------

  public getToken(): string {
    return this.tokenStore.accessToken;
  }

  public getRefreshToken(): string {
    return this.tokenStore.refreshToken;
  }

  public getIdToken(): string {
    return this.tokenStore.idToken;
  }

  /** Token vigente; si le quedan menos de 30 s lo renueva primero. Devuelve null sin sesion. */
  public async getValidAccessToken(): Promise<string | null> {
    const token = this.tokenStore.accessToken;
    if (!token) {
      return null;
    }
    if (this.expOf(token) * 1000 - Date.now() > MIN_TOKEN_VALIDITY_MS) {
      return token;
    }
    try {
      await this.refreshAccessToken().toPromise();
    } catch {
      // fallo definitivo: runRefresh ya cerro la sesion (una sola vez); si fue transitorio se devuelve el token actual
    }
    return this.tokenStore.accessToken;
  }

  public getAuthenticatedUser(): AuthenticatedUser {
    return this.sessionState.getUserInfo() ?? this.tokenStore.user ?? null;
  }

  public updateAuthenticatedUserInfo(formValue: any) {
    const valuesFromForm = pick(formValue, ['firstname', 'lastname', 'preferredAreaId', 'title', 'hasNotificationsSound', 'proAccount']);
    const authenticatedUser = {
      ...this.getAuthenticatedUser(),
      ...valuesFromForm
    };
    this.tokenStore.setUser(authenticatedUser);
    this.sessionState.setUserInfo(authenticatedUser);
    this.channel.post({ type: 'USER_UPDATED', user: authenticatedUser });
    this.setPreferredArea(authenticatedUser);
  }

  public isLoggedIn(): boolean {
    const token = this.getToken();
    return token !== null && token !== undefined && !this.isExpired(token) && this.getAuthenticatedUser() !== null;
  }

  private isExpired(token: string): boolean {
    return helper.isTokenExpired(token);
  }

  /** `exp` del token en segundos (0 si no es valido). */
  private expOf(token: string | null): number {
    return (token && helper.decodeToken(token)?.exp) || 0;
  }

  private realmOfToken(token: string): string {
    return helper.decodeToken(token)?.iss?.endsWith(environment.keycloak.publicRealm)
      ? environment.keycloak.publicRealm : environment.keycloak.proRealm;
  }

  private getResourceAccess(): any {
    const decodedToken = helper.decodeToken(this.getToken());
    return decodedToken?.resource_access;
  }

  private getRoles(): Array<string> {
    const resourceAccess = this.getResourceAccess();
    return resourceAccess?.[pingApiKey]?.roles ?? [];
  }

  public hasRoleFunctionalAdmin(): boolean {
    return this.getRoles().includes(roleFunctionalAdmin);
  }

  public hasRoleServiceUser(): boolean {
    return this.getRoles().includes(roleServiceUser);
  }

  public isProUser(): boolean {
    return this.hasRoleFunctionalAdmin() || this.hasRoleServiceUser();
  }

  public isPublicUser(): boolean {
    return !this.isProUser();
  }

  public isMaritimeNoticeProducer(): boolean {
    return this.hasRoleServiceUser() && this.getAuthenticatedUser().noticeProducer;
  }

  public isPublicUserWithProAccount(): boolean {
    return this.isLoggedIn() && this.isPublicUser() && this.isProAccount();
  }

  public isProAccount(): boolean {
    return !!this.getAuthenticatedUser().proAccount;
  }

  public belongsToGovernmentService(): boolean {
    return this.hasRoleServiceUser() && this.getAuthenticatedUser().serviceNetwork === ServiceNetwork.GOVERNMENT_SERVICE;
  }

  public hasAutorityType(): boolean {
    return this.hasRoleServiceUser() && this.getAuthenticatedUser().serviceType === MaritimeServiceType.AUTHORITY;
  }

  public hasShomGeographicAreaType(): boolean {
    return this.hasRoleServiceUser() && this.getAuthenticatedUser().serviceType === MaritimeServiceType.SHOM_GEOGRAPHIC_AREA;
  }

  private buildKeycloakUrlLogin(profileMode: ProfileMode, redirectToAfterAuthentication: string): string {
    // PISAC: PKCE (S256). El verificador se guarda (sessionStorage, un solo uso) para el canje del codigo en RedirectAfterAuthenticationComponent.
    const verifier = createPkceVerifier();
    this.handshake.put(pkceVerifierKey, verifier);
    return this.buildKeycloakUrl(environment.keycloak.urlLogin, profileMode === ProfileMode.PUBLIC, environment.keycloak.redirectUri.default + '/redirect', redirectToAfterAuthentication)
      .replace('{{code_challenge}}', createPkceChallenge(verifier));
  }

  private buildKeycloakUrlLogout(): string {
    return this.buildKeycloakUrl(environment.keycloak.urlLogout, this.isPublicUser(), environment.keycloak.redirectUri.default);
  }

  private buildKeycloakUrl(urlTemplate: string, isPublicUser: boolean, redirectUri: string, redirectToAfterAuthentication?: string): string {
    const state = nanoid();
    const nonce = nanoid();
    // Solo el inicio de sesion valida state y nonce al volver; el cierre de sesion no los usa.
    if (redirectToAfterAuthentication !== undefined) {
      this.handshake.put(stateKey, state);
      this.handshake.put(nonceKey, nonce);
    }
    const profileModeParam = '/?profileMode=' + (isPublicUser ? ProfileMode.PUBLIC : ProfileMode.PRO);
    const redirectToParam = redirectToAfterAuthentication ? '%26to=' + redirectToAfterAuthentication : '';
    const redirectUriWithParams = redirectUri + profileModeParam + redirectToParam;
    return urlTemplate
      .replace('{{root_url}}', environment.keycloak.rootUrl)
      .replace('{{realm}}', isPublicUser ? environment.keycloak.publicRealm : environment.keycloak.proRealm)
      .replace('{{state}}', state)
      .replace('{{nonce}}', nonce)
      .replace('{{id_token_hint}}', this.getIdToken() ?? '')
      .replace('{{redirect_uri}}', redirectUriWithParams)
      .replace('{{lang}}', window.localStorage.lang);
  }

  public hasAccess(scope: string, action?: string): boolean {
    if (!this.isLoggedIn()
      || (action ? !this.privilegesService.hasAccess(scope, action, this.getAuthenticatedUser()?.role)
        : !this.privilegesService.hasAccessToScope(scope, this.getAuthenticatedUser()?.role))
      || !this.getAuthenticatedUser().noticeProducer) {
      return false;
    }
    if (scope === SCOPE.WARNING) {
      if (action === 'creation') {
        return this.hasAnyRole([ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR]);
      }
      return this.hasAnyRole([ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR, ServiceRole.SERVICE_APPROVER]);
    }
    return true;
  }

  public hasAccessToService(serviceId: string, role: ServiceRole): boolean {
    return this.isLoggedIn() && this.getAuthenticatedUser()?.serviceRoles.filter(r => r.serviceId === serviceId
      && r.serviceRole === role).length === 1;
  }

  /**
   * Programa la renovacion del token un minuto antes de que venza.
   *
   * PISAC: solo se renueva si hubo actividad dentro del tiempo permitido; si no, SessionTimeoutComponent avisa y
   * cierra la sesion (la renovacion reiniciaba el contador de inactividad de Keycloak).
   */
  private startRefresh(): void {
    clearTimeout(this.refreshTimeout);
    const exp = this.expOf(this.getToken());
    if (!exp) {
      return;
    }

    // exp - 1 min (mas un pequeno margen aleatorio para que varias pestanas no renueven en el mismo instante)
    const diff = Math.max((exp * 1000) - 60000 - Date.now(), 0) + Math.floor(Math.random() * 3000);

    this.refreshTimeout = setTimeout(() => {
      if (!this.sessionActivity.isWithinIdleTimeout()) {
        return;
      }
      this.refreshAccessToken().subscribe({
        error: err => {
          console.error('No se pudo renovar la sesion', err?.status ?? '');
          // PISAC: si el fallo definitivo ya cerro la sesion (runRefresh) no se vuelve a cerrar
          if (this.isConnected) {
            this.logout('expired');
          }
        }
      });
    }, diff);
  }

  public getNonceFromToken(token: string): string {
    return token ? helper.decodeToken(token)?.nonce : undefined;
  }

  /**
   * Renueva el token de acceso.
   *
   * PISAC: Keycloak rota el token de renovacion (cada uno sirve una sola vez), asi que todas las pestanas comparten una
   * unica cadena: se renueva por turnos (Web Locks API) y el resultado se difunde por BroadcastChannel (spec-003 3.6).
   */
  public refreshAccessToken(): Observable<void> {
    return from(this.runRefresh());
  }

  /**
   * PISAC (auditoria spec-003 M-2): las renovaciones concurrentes de esta pestana comparten una sola promesa en curso,
   * de modo que N llamadores (interceptor, SSE, temporizador) producen un unico intento y, ante un fallo definitivo
   * (`invalid_grant` sin recuperacion por pestanas hermanas ni `prompt=none`), un unico `logout('expired')`.
   */
  private runRefresh(): Promise<void> {
    if (!this.inFlightRefresh) {
      const tokenBefore = this.getToken();
      this.inFlightRefresh = this.withRefreshLock(() => this.doRefresh(tokenBefore))
        .catch(error => {
          if (error?.error?.error === 'invalid_grant' && this.isConnected) {
            this.logout('expired');
          }
          throw error;
        })
        .finally(() => {
          this.inFlightRefresh = null;
        });
    }
    return this.inFlightRefresh;
  }

  private withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
    const locks = (navigator as any).locks;
    return locks?.request ? locks.request(REFRESH_LOCK_NAME, task) : task();
  }

  private async doRefresh(tokenBefore: string): Promise<void> {
    const current = this.getToken();
    // Otra pestana ya renovo mientras esperabamos el turno (token distinto y vigente en memoria)
    if (current && current !== tokenBefore && !this.isExpired(current)) {
      this.startRefresh();
      return;
    }
    // Otra pestana renovo pero aun no recibimos su difusion: se le pide la sesion en lugar de llamar a Keycloak
    const epoch = Number(localStorage.getItem(AUTH_EPOCH_KEY)) || 0;
    if (epoch > this.expOf(current)) {
      const offer = await this.requestSessionFromSiblings(REFRESH_RECOVERY_WAIT_MS);
      if (offer && offer.exp > this.expOf(current)) {
        this.applyRenewedTokens(offer);
        return;
      }
    }

    const realm = this.realmOfToken(current);
    const keycloakUrl = environment.keycloak.urlToken
      .replace('{{root_url}}', environment.keycloak.rootUrl)
      .replace('{{realm}}', realm);
    const body = new HttpParams()
      .set('grant_type', 'refresh_token')
      .set('client_id', environment.keycloak.clientId)
      .set('refresh_token', this.getRefreshToken());
    try {
      const value = await this.httpClient.post<TokenResponse>(keycloakUrl, body, {
        headers: new HttpHeaders()
          .set('Content-Type', 'application/x-www-form-urlencoded')
      }).toPromise();
      this.applyRenewedTokens({
        accessToken: value.access_token,
        refreshToken: value.refresh_token,
        idToken: value.id_token,
        exp: this.expOf(value.access_token)
      });
    } catch (error) {
      if (!await this.recoverFromInvalidGrant(error, realm)) {
        throw error;
      }
    }
  }

  /**
   * `invalid_grant`: la cadena de refresh de esta pestana quedo obsoleta (p. ej. pestana congelada). Orden: pedir la
   * sesion a las hermanas y, si ninguna responde, `prompt=none`. Solo si ambos fallan el llamador cierra la sesion.
   */
  private async recoverFromInvalidGrant(error: any, realm: string): Promise<boolean> {
    if (error?.error?.error !== 'invalid_grant') {
      return false;
    }
    const offer = await this.requestSessionFromSiblings(REFRESH_RECOVERY_WAIT_MS);
    if (offer) {
      this.applyRenewedTokens(offer);
      return true;
    }
    const result = await this.injector.get(SilentSsoService).attempt(realm);
    if (result.status === 'success') {
      this.applyRenewedTokens({ ...result.tokens, exp: this.expOf(result.tokens.accessToken) });
      return true;
    }
    return false;
  }

  /** Aplica tokens renovados en esta pestana y los difunde al resto (se llama dentro del lock). */
  private applyRenewedTokens(tokens: AuthTokens & { exp: number }): void {
    this.tokenStore.setTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, idToken: tokens.idToken });
    localStorage.setItem(AUTH_EPOCH_KEY, String(tokens.exp));
    this.channel.post({
      type: 'TOKENS_UPDATED',
      payload: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, idToken: tokens.idToken, exp: tokens.exp }
    });
    this.startRefresh();
    this.tokensRefreshed$.next(tokens.accessToken);
  }

  public hasSomeRoleOnService(serviceId: string): boolean {
    return this.isLoggedIn() && this.getAuthenticatedUser()?.serviceRoles.filter(r => r.serviceId === serviceId).length === 1;
  }

  public hasServiceRole(serviceRole: ServiceRole): boolean {
    return this.isLoggedIn() && this.getAuthenticatedUser()?.serviceRoles.filter(r => r.serviceRole === serviceRole).length > 0;
  }

  public hasAnyRole(serviceRoles: ServiceRole[]): boolean {
    return this.isLoggedIn() && this.getAuthenticatedUser()?.serviceRoles.some(r => serviceRoles.includes(r.serviceRole));
  }

  public getAuthenticatedUserServiceRoles(): ServiceUserRole[] {
    return this.getAuthenticatedUser()?.serviceRoles ?? [];
  }

  public hasAnyRoleOnService(serviceRoles: ServiceRole[], serviceId: string): boolean {
    return this.isLoggedIn() &&
      this.getAuthenticatedUserServiceRoles()
        .filter(role => role.serviceId === serviceId)
        .some(role => serviceRoles.includes(role.serviceRole));
  }

  public hasRightsOnAnyAuthorityService(roles: ServiceRole[]): boolean {
    return this.isLoggedIn() &&
      this.getAuthenticatedUserServiceRoles()
        .filter(role => role.type === MaritimeServiceType.AUTHORITY)
        .some(role => roles.includes(role.serviceRole));
  }

  public isSurveyOwnerOnAnyServiceWithAdminOrOperatorRole(): boolean {
    return this.isSurveyOwnerOnAnyServiceWithRoles([ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR]);
  }

  public isSurveyOwnerOnAnyServiceWithAnyRole(): boolean {
    return this.isSurveyOwnerOnAnyServiceWithRoles([ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR, ServiceRole.SERVICE_VISITOR]);
  }

  public isSurveyOwnerOnAnyServiceWithRoles(roles: ServiceRole[]): boolean {
    return this.isLoggedIn() &&
      this.getAuthenticatedUserServiceRoles()
        .filter(role => role.surveyOwner === true)
        .some(role => roles.includes(role.serviceRole));
  }

  public hasAnyRoleOnAnyService(serviceRoles: ServiceRole[], serviceIds: string[]): boolean {
    return this.isLoggedIn() && serviceIds.some(serviceId => this.hasAnyRoleOnService(serviceRoles, serviceId));
  }

  public canCreateWarning(): boolean {
    return this.isLoggedIn() && this.hasRoleServiceUser() && this.hasAccess(SCOPE.WARNING, 'creation');
  }

  public hasAnyRoleOnShomService(): boolean {
    return this.isLoggedIn() && this.getAuthenticatedUserServiceRoles().some(role => role.shomService);
  }

  public isBri(): boolean {
    return this.isLoggedIn() &&
      this.getAuthenticatedUserServiceRoles()
        .filter(role => role.surveyOwner === true)                  // enable survey module access
        .filter(role => role.type === MaritimeServiceType.BRI)      // find BRI service
        .some(role => [ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR, ServiceRole.SERVICE_VISITOR].includes(role.serviceRole));     // any role
  }


  public isServiceAdminOnAnyService(): boolean {
    return this.isLoggedIn() &&
      this.getAuthenticatedUserServiceRoles()
        .some(role => role.serviceRole === ServiceRole.SERVICE_ADMIN);
  }
}
