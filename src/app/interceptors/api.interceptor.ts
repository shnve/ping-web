import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Injectable, Injector } from '@angular/core';
import { AuthService } from '@app/auth/auth.service';
import { AuthTokenStore } from '@app/auth/auth-token.store';
import { environment } from '@env/environment';
import { from, Observable } from 'rxjs';
import { switchMap } from 'rxjs/operators';

/** Margen minimo de vigencia (segundos) por debajo del cual se renueva el token antes de enviar la peticion. */
const MIN_VALIDITY_SECONDS = 30;

@Injectable({
  providedIn: 'root'
})
/**
 * Intercepts all request which starts with /environment.baseAdminApiUrl/ or /environment.baseSecuredApiUrl/
 * And add authToken in Authorization header.
 *
 * PISAC (spec-003): el token se lee de memoria (AuthTokenStore) y sustituye a cualquier cabecera Authorization previa
 * (que puede estar obsoleta tras una renovacion). AuthService se obtiene de forma diferida con Injector para evitar un
 * ciclo de inyeccion (AuthService -> HttpClient -> interceptores).
 */
export class ApiInterceptor implements HttpInterceptor {

  constructor(private readonly tokenStore: AuthTokenStore, private readonly injector: Injector) { }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (!request.url.startsWith(environment.baseAdminApiUrl) && !request.url.startsWith(environment.baseSecuredApiUrl)) {
      return next.handle(request);
    }

    const token = this.tokenStore.accessToken;
    if (!token) {
      return next.handle(request);
    }
    if (this.secondsToExpire(token) > MIN_VALIDITY_SECONDS) {
      return next.handle(this.withBearer(request, token));
    }
    return from(this.injector.get(AuthService).getValidAccessToken()).pipe(
      switchMap(valid => next.handle(valid ? this.withBearer(request, valid) : request))
    );
  }

  private withBearer(request: HttpRequest<any>, token: string): HttpRequest<any> {
    return request.clone({ headers: request.headers.set('Authorization', `Bearer ${token}`) });
  }

  private secondsToExpire(token: string): number {
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return (payload?.exp ?? 0) - Math.floor(Date.now() / 1000);
    } catch {
      return 0;
    }
  }
}