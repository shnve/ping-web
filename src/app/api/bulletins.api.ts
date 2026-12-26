import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  BulletinItemSummary,
  BulletinPdfDownload,
  BulletinPeriodsSummary,
  SpringPage
} from '@app/models/bulletin.model';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class BulletinsApi {
  readonly api = environment.baseApiUrl + environment.api.bulletins;

  constructor(private readonly http: HttpClient) {}

  getPeriods$(serieId?: string | null): Observable<BulletinPeriodsSummary> {
    let params = new HttpParams();
    if (serieId) {
      params = params.set('serieId', serieId);
    }
    return this.http.get<BulletinPeriodsSummary>(`${this.api}/periods`, { params });
  }

  getItems$(options: {
    year: number;
    month?: number | null;
    serieId?: string | null;
    status?: 'PUBLISHED' | 'CANCELLED' | null;
    page?: number;
    size?: number;
  }): Observable<SpringPage<BulletinItemSummary>> {
    let params = new HttpParams()
      .set('year', String(options.year))
      .set('page', String(options.page ?? 0))
      .set('size', String(options.size ?? 10));

    if (options.month != null) {
      params = params.set('month', String(options.month));
    }
    if (options.serieId) {
      params = params.set('serieId', options.serieId);
    }
    if (options.status) {
      params = params.set('status', options.status);
    }
    return this.http.get<SpringPage<BulletinItemSummary>>(`${this.api}/items`, { params });
  }

  downloadPdf$(options: {
    year: number;
    month?: number | null;
    serieId?: string | null;
    lang: 'es' | 'en';
  }): Observable<BulletinPdfDownload> {
    let params = new HttpParams()
      .set('year', String(options.year))
      .set('lang', options.lang);

    if (options.month != null) {
      params = params.set('month', String(options.month));
    }
    if (options.serieId) {
      params = params.set('serieId', options.serieId);
    }

    return this.http.get(`${this.api}/pdf`, {
      params,
      observe: 'response',
      responseType: 'blob'
    }).pipe(
      map((res: HttpResponse<Blob>) => ({
        blob: res.body as Blob,
        filename: BulletinsApi.extractFilename(res, options.year, options.month, options.lang)
      }))
    );
  }

  static extractFilename(
    res: HttpResponse<Blob>,
    year: number,
    month?: number | null,
    lang: 'es' | 'en' = 'es'
  ): string {
    const directHeader = res.headers?.get('filename');
    if (directHeader?.trim()) {
      return directHeader.trim();
    }
    const disposition = res.headers?.get('Content-Disposition') ?? res.headers?.get('content-disposition') ?? '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
    if (month != null) {
      const monthsEs = [
        'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
        'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
      ];
      const monthsEn = [
        'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
        'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
      ];
      const mToken = lang === 'en' ? monthsEn[month - 1] : monthsEs[month - 1];
      return lang === 'en'
        ? `MONTHLY_BULLETIN_${mToken}_${year}.pdf`
        : `BOLETIN_MENSUAL_${mToken}_${year}.pdf`;
    }
    return lang === 'en' ? `ANNUAL_BULLETIN_${year}.pdf` : `BOLETIN_ANUAL_${year}.pdf`;
  }
}
