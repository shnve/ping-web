import { Component, OnDestroy, OnInit, SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { UsersApi } from '@app/api/users.api';
import { AuthService } from '@app/auth/auth.service';
import { AuthTokens, AuthTokenStore } from '@app/auth/auth-token.store';
import { nonceKey, OidcHandshakeStore, pkceVerifierKey, stateKey } from '@app/auth/oidc-handshake.store';
import { AuthenticatedUser } from '@app/models/public-user.model';
import { ProfileMode } from '@app/types/profile';
import { environment } from '@env/environment';
import { Scavenger } from '@wishtack/rx-scavenger';
import { throwError } from 'rxjs';
import { flatMap, take } from 'rxjs/operators';

@Component({
  selector: 'app-redirect-after-authentication',
  templateUrl: './redirect-after-authentication.component.html',
  styleUrls: ['./redirect-after-authentication.component.scss']
})
export class RedirectAfterAuthenticationComponent implements OnInit, OnDestroy {
  private tokens: AuthTokens;
  private nonce: string;
  redirectTo: string;
  submitting = true;

  private readonly scavenger = new Scavenger(this);

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly usersApi: UsersApi,
    private readonly authService: AuthService,
    private readonly handshake: OidcHandshakeStore,
    private readonly tokenStore: AuthTokenStore,
    private sanitizer: DomSanitizer) { }

  ngOnInit(): void {
    this.route.queryParams
      .pipe(

        take(1),

        this.scavenger.collect(),
        flatMap(params => {
          let bulkProfileMode = params.profileMode;
          if (params.profileMode) {
            bulkProfileMode = (bulkProfileMode as string).replace('&to=/', '');
          }
          const profileMode = +(bulkProfileMode ?? 0);
          const url = this.router.parseUrl(this.router.url);
          // PISAC (Checklist 2A.5): rechazar URLs absolutas, esquemas (http:, javascript:) y rutas // o \ (anti open-redirect),
          // manteniendo rutas internas relativas con o sin "/" inicial (p. ej. "/", "/infosource/...", "account-validation").
          const rawTo = (this.sanitizer.sanitize(SecurityContext.URL, url.queryParams.to) ?? '/').trim();
          const isSafeInternalRoute = rawTo.length > 0 && !/^(?:[a-zA-Z][a-zA-Z\d+\-.]*:|\/\/|\\)/.test(rawTo);
          this.redirectTo = isSafeInternalRoute ? rawTo : '/';
          // PISAC (spec-003): el handshake vive en sessionStorage y se lee y borra en un solo paso
          const state = this.handshake.take(stateKey);
          const stateFromUrl = url.queryParams.state;
          if (!state || stateFromUrl !== state) {
            // PISAC: no dejar restos del handshake en sessionStorage
            this.handshake.discard(pkceVerifierKey);
            this.handshake.discard(nonceKey);
            return throwError(() => new Error('OpenId state parameter invalid value'));
          }

          url.queryParams = {};
          const redirectUri = environment.keycloak.redirectUri.default + '/redirect/?profileMode=' + profileMode + '&to=' + this.redirectTo;
          // PISAC: PKCE, el verificador se usa una sola vez
          const codeVerifier = this.handshake.take(pkceVerifierKey);
          this.nonce = this.handshake.take(nonceKey);
          return this.usersApi.authenticateUser(params.code, profileMode === ProfileMode.PUBLIC, state, this.nonce, redirectUri, codeVerifier);
        }),
        flatMap(token => {
          const nonce = this.nonce;
          // OIDC estándar: el nonce viene en id_token (respaldo en access_token por compatibilidad)
          const nonceFromToken = this.authService.getNonceFromToken(token.id_token)
            ?? this.authService.getNonceFromToken(token.access_token);
          if (!nonce || nonceFromToken !== nonce) {
            return throwError(() => new Error('OpenId nonce parameter invalid value'));
          }

          this.tokens = { accessToken: token.access_token, refreshToken: token.refresh_token, idToken: token.id_token };
          // me() decide la ruta segun el rol del token en memoria, por eso se guarda antes de llamarlo
          this.tokenStore.setTokens(this.tokens);
          return this.usersApi.me(token.access_token);
        })
      )
      .subscribe(
        (authenticatedUser: AuthenticatedUser) => {
          this.authService.establishSession(this.tokens, authenticatedUser);
          // Remove query params (prevent F5 from user and refresh this treatment with informations already use)
          this.router.navigate([this.redirectTo], {
            queryParams: {
              profileMode: null,
              session_state: null,
              code: null,
              state: null,
              to: null
            },
            queryParamsHandling: 'merge'
          });
        },
        err => {
          console.error(err);
          // PISAC: no dejar tokens en memoria si el inicio de sesion no se completo
          this.tokenStore.clear();
          this.submitting = false;
        }
      );
  }

  ngOnDestroy(): void { }
}
