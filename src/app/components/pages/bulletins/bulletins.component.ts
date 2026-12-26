import { Component, OnDestroy, OnInit } from '@angular/core';
import { AlertMessageService } from '@app/core/alert-message.service';
import { BulletinsFacade } from '@app/facades/bulletins.facade';
import {
  BulletinItemSummary,
  BulletinPeriod,
  BulletinPeriodicity,
  BulletinPeriodsSummary
} from '@app/models/bulletin.model';
import { Serie } from '@app/models/serie.model';
import { MainWarningPart } from '@app/models/warning.model';
import { TranslateService } from '@ngx-translate/core';
import { saveAs } from 'file-saver';
import { Subscription } from 'rxjs';
import { finalize, take } from 'rxjs/operators';

@Component({
  selector: 'app-bulletins',
  templateUrl: './bulletins.component.html',
  styleUrls: ['./bulletins.component.scss']
})
export class BulletinsComponent implements OnInit, OnDestroy {
  periodicity: BulletinPeriodicity = 'MONTHLY';
  state: 'loading' | 'ready' | 'error' = 'loading';

  periodsSummary: BulletinPeriodsSummary = { monthly: [], annual: [] };
  availableYears: number[] = [];
  selectedYearFilter: number | null = null;

  series: Serie[] = [];
  selectedSerieId: string | null = null;

  expandedPeriodKey: string | null = null;
  previewItems: BulletinItemSummary[] = [];
  previewLoading = false;
  previewPage = 0;
  readonly previewPageSize = 10;
  previewTotalElements = 0;
  previewTotalPages = 0;
  previewStatusFilter: 'PUBLISHED' | 'CANCELLED' | null = null;

  downloadingKey: string | null = null;

  showWarningModal = false;
  selectedModalWarningParts: MainWarningPart[] = [];

  private readonly subscriptions = new Subscription();

  constructor(
    private readonly bulletinsFacade: BulletinsFacade,
    private readonly translate: TranslateService,
    private readonly alertMessageService: AlertMessageService
  ) {}

  ngOnInit(): void {
    this.loadSeries();
    this.loadPeriods();
    this.subscriptions.add(
      this.translate.onLangChange.subscribe(() => {
        // Refresca etiquetas traducidas de series/meses en caliente
        this.series = [...this.series];
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  get isEnglish(): boolean {
    return this.translate.currentLang === 'en';
  }

  get visiblePeriods(): BulletinPeriod[] {
    if (this.periodicity === 'ANNUAL') {
      return this.periodsSummary.annual ?? [];
    }
    const monthly = this.periodsSummary.monthly ?? [];
    if (this.selectedYearFilter != null) {
      return monthly.filter(p => p.year === this.selectedYearFilter);
    }
    return monthly;
  }

  setPeriodicity(mode: BulletinPeriodicity): void {
    if (this.periodicity === mode) {
      return;
    }
    this.periodicity = mode;
    this.collapsePreview();
  }

  onSerieFilterChange(): void {
    this.collapsePreview();
    this.loadPeriods();
  }

  onYearFilterChange(): void {
    this.collapsePreview();
  }

  loadSeries(): void {
    this.bulletinsFacade.getAllSeries$()
      .pipe(take(1))
      .subscribe({
        next: list => {
          this.series = list ?? [];
        },
        error: () => {
          this.series = [];
        }
      });
  }

  loadPeriods(): void {
    this.state = 'loading';
    this.bulletinsFacade.getPeriods$(this.selectedSerieId)
      .pipe(take(1))
      .subscribe({
        next: summary => {
          this.periodsSummary = summary ?? { monthly: [], annual: [] };
          this.availableYears = (this.periodsSummary.annual ?? []).map(a => a.year);
          if (this.selectedYearFilter != null && !this.availableYears.includes(this.selectedYearFilter)) {
            this.selectedYearFilter = null;
          }
          this.state = 'ready';
        },
        error: () => {
          this.state = 'error';
        }
      });
  }

  getPeriodKey(period: BulletinPeriod): string {
    return period.month != null ? `${period.year}-${period.month}` : `${period.year}-ANNUAL`;
  }

  getPeriodTitle(period: BulletinPeriod): string {
    if (period.month != null) {
      const monthName = this.translate.instant(`bulletins-page.months.${period.month}`);
      return this.translate.instant('bulletins-page.card.monthly-title', {
        month: monthName,
        year: period.year
      });
    }
    return this.translate.instant('bulletins-page.card.annual-title', { year: period.year });
  }

  getSerieDisplayName(serie: Serie): string {
    if (!serie) {
      return '';
    }
    return this.isEnglish ? (serie.internationalName || serie.name) : serie.name;
  }

  togglePreview(period: BulletinPeriod): void {
    const key = this.getPeriodKey(period);
    if (this.expandedPeriodKey === key) {
      this.collapsePreview();
      return;
    }
    this.expandedPeriodKey = key;
    this.previewPage = 0;
    this.previewStatusFilter = null;
    this.fetchPreviewItems(period);
  }

  onPreviewStatusChange(period: BulletinPeriod, status: 'PUBLISHED' | 'CANCELLED' | null): void {
    this.previewStatusFilter = status;
    this.previewPage = 0;
    this.fetchPreviewItems(period);
  }

  changePreviewPage(period: BulletinPeriod, nextPage: number): void {
    if (nextPage < 0 || (this.previewTotalPages > 0 && nextPage >= this.previewTotalPages)) {
      return;
    }
    this.previewPage = nextPage;
    this.fetchPreviewItems(period);
  }

  private fetchPreviewItems(period: BulletinPeriod): void {
    this.previewLoading = true;
    this.bulletinsFacade.getItems$({
      year: period.year,
      month: period.month ?? null,
      serieId: this.selectedSerieId,
      status: this.previewStatusFilter,
      page: this.previewPage,
      size: this.previewPageSize
    })
      .pipe(
        take(1),
        finalize(() => {
          this.previewLoading = false;
        })
      )
      .subscribe({
        next: page => {
          this.previewItems = page?.content ?? [];
          this.previewTotalElements = page?.totalElements ?? 0;
          this.previewTotalPages = page?.totalPages ?? 0;
        },
        error: () => {
          this.previewItems = [];
          this.previewTotalElements = 0;
          this.previewTotalPages = 0;
        }
      });
  }

  collapsePreview(): void {
    this.expandedPeriodKey = null;
    this.previewItems = [];
    this.previewPage = 0;
    this.previewTotalElements = 0;
    this.previewTotalPages = 0;
    this.previewStatusFilter = null;
  }

  downloadBulletinPdf(period: BulletinPeriod): void {
    const key = this.getPeriodKey(period);
    if (this.downloadingKey) {
      return;
    }
    this.downloadingKey = key;
    const lang: 'es' | 'en' = this.isEnglish ? 'en' : 'es';

    this.bulletinsFacade.downloadPdf$({
      year: period.year,
      month: period.month ?? null,
      serieId: this.selectedSerieId,
      lang
    })
      .pipe(
        take(1),
        finalize(() => {
          this.downloadingKey = null;
        })
      )
      .subscribe({
        next: result => {
          this.savePdfBlob(result.blob, result.filename);
        },
        error: () => {
          this.alertMessageService.add({
            severity: 'error',
            summary: this.translate.instant('message.summary.error'),
            detail: this.translate.instant('bulletins-page.states.download-error')
          });
        }
      });
  }

  protected savePdfBlob(blob: Blob, filename: string): void {
    saveAs(blob, filename);
  }

  formatItemNumber(item: BulletinItemSummary): string {
    const serieName = this.isEnglish
      ? (item.internationalSerieName || item.nameOfSeries)
      : item.nameOfSeries;
    const yearStr = String(item.year ?? '');
    const shortYear = yearStr.length >= 2 ? yearStr.substring(yearStr.length - 2) : yearStr;
    return `${serieName} ${item.warningNumber}/${shortYear}`;
  }

  formatItemArea(item: BulletinItemSummary): string {
    const langKey = this.isEnglish ? 'en' : 'es';
    const areas = item.generalAreas?.[langKey] ?? item.generalAreas?.['es'] ?? [];
    const locs = item.localities?.[langKey] ?? item.localities?.['es'] ?? [];
    const parts: string[] = [];
    if (areas.length) {
      parts.push(areas.join(', '));
    }
    if (locs.length) {
      parts.push(locs.join(', '));
    }
    return parts.join(' - ');
  }

  openWarningDetail(item: BulletinItemSummary): void {
    this.selectedModalWarningParts = [{
      id: item.id,
      nameOfSeries: item.nameOfSeries,
      warningNumber: item.warningNumber,
      year: item.year
    }];
    this.showWarningModal = true;
  }

  closeWarningModal(): void {
    this.showWarningModal = false;
  }

  onWarningStatusChanged(): void {
    const activeKey = this.expandedPeriodKey;
    this.loadPeriods();
    if (activeKey) {
      const current = this.visiblePeriods.find(p => this.getPeriodKey(p) === activeKey);
      if (current) {
        this.fetchPreviewItems(current);
      }
    }
  }
}
