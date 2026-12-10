import { Injectable, NgZone } from '@angular/core';
import { AuthService } from '@app/auth/auth.service';
import { environment } from '@env/environment';
import { EventSourcePolyfill } from 'event-source-polyfill';
import * as _ from 'lodash';
import { Observable, Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

/** Espera maxima entre reconexiones del canal SSE (backoff 1-2-4-8-16-30 s). */
const MAX_RECONNECT_DELAY_MS = 30000;
const EVENT_SOURCE_CLOSED = 2;

@Injectable({
  providedIn: 'root'
})
export class EventSourceService {

  constructor(private readonly zone: NgZone,
    private readonly authService: AuthService) { }

  /**
   * PISAC (spec-003 3.8): las cabeceras se pasan como objeto compartido; el polyfill conserva la referencia y la lee
   * en cada reconexion, asi que basta con actualizar `headers.Authorization` cuando el token se renueva.
   */
  newEventSource(path: string, headers: Record<string, string>): EventSource {
    return new EventSourcePolyfill(path, {
      headers,
      heartbeatTimeout: environment.sseHeartbeatTimeout,
      withCredentials: true
    });
  }

  newObservable<R>(path: string, converter: (data: string) => R = _.identity): Observable<R> {
    return new Observable(observer => {
      const headers: Record<string, string> = {};
      const subscriptions = new Subscription();
      let eventSource: EventSource | null = null;
      let reconnectTimer: any = null;
      let attempt = 0;
      let closed = false;

      const closeSource = (): void => {
        try {
          eventSource?.close();
        } catch (e) { /* ya cerrado */ }
        eventSource = null;
      };

      const scheduleReconnect = (): void => {
        if (closed || reconnectTimer) {
          return;
        }
        const delay = Math.min(MAX_RECONNECT_DELAY_MS, 1000 * Math.pow(2, attempt++));
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          void connect();
        }, delay);
      };

      const connect = async (): Promise<void> => {
        // Espera a que la sesion este hidratada (F5 / pestana nueva) y usa siempre el token en memoria
        await this.authService.restoreSession();
        const token = await this.authService.getValidAccessToken();
        if (closed) {
          return;
        }
        if (!token) {
          // Sin sesion no se conecta: se completa el flujo sin error
          this.zone.run(() => observer.complete());
          return;
        }
        headers['Authorization'] = `Bearer ${token}`;
        try {
          eventSource = this.newEventSource(path, headers);
        } catch (e) {
          // PISAC: fallo al instanciar el polyfill; se reintenta con backoff en lugar de dejar el canal muerto
          eventSource = null;
          scheduleReconnect();
          return;
        }
        eventSource.onopen = () => { attempt = 0; };
        eventSource.onmessage = event => {
          if (event.data === 'heartbeat') {
            return;
          }
          this.zone.run(() => observer.next(converter(event.data)));
        };
        eventSource.onerror = () => {
          // Con readyState CONNECTING el polyfill ya esta reconectando por su cuenta; solo se actua si quedo cerrado
          // (401/403/5xx): se reconecta con backoff y el token vigente. El error no se propaga al consumidor.
          if (!closed && eventSource && eventSource.readyState === EVENT_SOURCE_CLOSED) {
            closeSource();
            scheduleReconnect();
          }
        };
      };

      // Cada renovacion actualiza la cabecera sin cerrar la conexion abierta
      subscriptions.add(this.authService.tokensRefreshed$.subscribe(token => {
        headers['Authorization'] = `Bearer ${token}`;
      }));
      // El cierre de sesion cierra el canal
      subscriptions.add(this.authService.getConnected$().pipe(filter(connected => !connected)).subscribe(() => {
        closed = true;
        closeSource();
        this.zone.run(() => observer.complete());
      }));

      void connect();

      return () => {
        closed = true;
        clearTimeout(reconnectTimer);
        subscriptions.unsubscribe();
        closeSource();
      };
    });
  }
}