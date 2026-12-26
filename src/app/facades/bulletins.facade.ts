import { Injectable } from '@angular/core';
import { BulletinsApi } from '@app/api/bulletins.api';
import { SeriesApi } from '@app/api/series.api';
import {
  BulletinItemSummary,
  BulletinPdfDownload,
  BulletinPeriodsSummary,
  SpringPage
} from '@app/models/bulletin.model';
import { Serie } from '@app/models/serie.model';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class BulletinsFacade {
  constructor(
    private readonly bulletinsApi: BulletinsApi,
    private readonly seriesApi: SeriesApi
  ) {}

  getPeriods$(serieId?: string | null): Observable<BulletinPeriodsSummary> {
    return this.bulletinsApi.getPeriods$(serieId);
  }

  getAllSeries$(): Observable<Serie[]> {
    return this.seriesApi.getAllSeries$();
  }

  getItems$(options: {
    year: number;
    month?: number | null;
    serieId?: string | null;
    status?: 'PUBLISHED' | 'CANCELLED' | null;
    page?: number;
    size?: number;
  }): Observable<SpringPage<BulletinItemSummary>> {
    return this.bulletinsApi.getItems$(options);
  }

  downloadPdf$(options: {
    year: number;
    month?: number | null;
    serieId?: string | null;
    lang: 'es' | 'en';
  }): Observable<BulletinPdfDownload> {
    return this.bulletinsApi.downloadPdf$(options);
  }
}
