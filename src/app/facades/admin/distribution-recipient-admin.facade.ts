import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { DistributionRecipientAdminApi } from '@app/api/admin/distribution-recipient-admin.api';
import { AlertMessageService } from '@app/core/alert-message.service';
import {
  DistributionRecipient,
  DistributionRecipientSearchParams,
  DistributionRecipientUpsertPayload,
  DistributionSerieOption
} from '@app/models/distribution-recipient.model';
import { Page } from '@app/models/page.model';
import { AdminErrorResponse } from '@app/models/secom-admin.model';
import { DistributionRecipientAdminState } from '@app/states/admin/distribution-recipient-admin.state';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { finalize, take } from 'rxjs/operators';

const KNOWN_ERROR_KEY_MAP: Record<string, string> = {
  'distribution.recipient.email-already-exists': 'distribution-recipients.messages.email-duplicate',
  'distribution.recipient.s124-unsupported-series': 'distribution-recipients.messages.s124-unsupported',
  'distribution.recipient.email-invalid': 'distribution-recipients.messages.email-invalid',
  'distribution.recipient.series-required': 'distribution-recipients.messages.series-required',
  'distribution.recipient.name-required': 'distribution-recipients.messages.name-required',
  'distribution.recipient.not-found': 'distribution-recipients.messages.not-found'
};

// PISAC (spec-009): fachada coordinadora entre API, State y notificaciones traducidas de destinatarios
@Injectable({
  providedIn: 'root'
})
export class DistributionRecipientAdminFacade {
  constructor(
    private readonly api: DistributionRecipientAdminApi,
    private readonly state: DistributionRecipientAdminState,
    private readonly alertService: AlertMessageService,
    private readonly translate: TranslateService
  ) {}

  getPage$(): Observable<Page<DistributionRecipient> | null> {
    return this.state.getPage$();
  }

  getEligibleSeries$(): Observable<DistributionSerieOption[]> {
    return this.state.getEligibleSeries$();
  }

  isLoading$(): Observable<boolean> {
    return this.state.isLoading$();
  }

  isSaving$(): Observable<boolean> {
    return this.state.isSaving$();
  }

  loadEligibleSeries(): void {
    this.api.getEligibleSeries$()
      .pipe(take(1))
      .subscribe({
        next: list => this.state.setEligibleSeries(list),
        error: () => {
          this.alertService.add({
            severity: 'error',
            summary: this.translate.instant('distribution-recipients.messages.error-summary'),
            detail: this.translate.instant('distribution-recipients.messages.series-load-error')
          });
        }
      });
  }

  loadPage(params: DistributionRecipientSearchParams): void {
    this.state.setLoading(true);
    this.api.search$(params)
      .pipe(
        take(1),
        finalize(() => this.state.setLoading(false))
      )
      .subscribe({
        next: page => this.state.setPage(page),
        error: () => {
          this.alertService.add({
            severity: 'error',
            summary: this.translate.instant('distribution-recipients.messages.error-summary'),
            detail: this.translate.instant('distribution-recipients.messages.load-error')
          });
        }
      });
  }

  createRecipient(
    payload: DistributionRecipientUpsertPayload,
    refreshParams: DistributionRecipientSearchParams,
    onSuccess?: () => void
  ): void {
    this.state.setSaving(true);
    this.api.create$(payload)
      .pipe(
        take(1),
        finalize(() => this.state.setSaving(false))
      )
      .subscribe({
        next: () => {
          this.alertService.add({
            severity: 'success',
            summary: this.translate.instant('distribution-recipients.messages.success-summary'),
            detail: this.translate.instant('distribution-recipients.messages.created-detail')
          });
          this.loadPage({ ...refreshParams, page: 0 });
          if (onSuccess) {
            onSuccess();
          }
        },
        error: (err: HttpErrorResponse) => this.handleMutationError(err)
      });
  }

  updateRecipient(
    id: string,
    payload: DistributionRecipientUpsertPayload,
    refreshParams: DistributionRecipientSearchParams,
    onSuccess?: () => void
  ): void {
    this.state.setSaving(true);
    this.api.update$(id, payload)
      .pipe(
        take(1),
        finalize(() => this.state.setSaving(false))
      )
      .subscribe({
        next: () => {
          this.alertService.add({
            severity: 'success',
            summary: this.translate.instant('distribution-recipients.messages.success-summary'),
            detail: this.translate.instant('distribution-recipients.messages.updated-detail')
          });
          this.loadPage(refreshParams);
          if (onSuccess) {
            onSuccess();
          }
        },
        error: (err: HttpErrorResponse) => this.handleMutationError(err)
      });
  }

  toggleActive(
    recipient: DistributionRecipient,
    nextActive: boolean,
    refreshParams: DistributionRecipientSearchParams
  ): void {
    this.state.setSaving(true);
    this.api.updateActive$(recipient.id, nextActive)
      .pipe(
        take(1),
        finalize(() => this.state.setSaving(false))
      )
      .subscribe({
        next: () => {
          this.alertService.add({
            severity: 'success',
            summary: this.translate.instant('distribution-recipients.messages.success-summary'),
            detail: this.translate.instant(
              nextActive
                ? 'distribution-recipients.messages.activated-detail'
                : 'distribution-recipients.messages.deactivated-detail'
            )
          });
          this.loadPage(refreshParams);
        },
        error: (err: HttpErrorResponse) => this.handleMutationError(err)
      });
  }

  deleteRecipient(id: string, refreshParams: DistributionRecipientSearchParams): void {
    this.state.setSaving(true);
    this.api.delete$(id)
      .pipe(
        take(1),
        finalize(() => this.state.setSaving(false))
      )
      .subscribe({
        next: () => {
          this.alertService.add({
            severity: 'success',
            summary: this.translate.instant('distribution-recipients.messages.success-summary'),
            detail: this.translate.instant('distribution-recipients.messages.deleted-detail')
          });
          this.loadPage({ ...refreshParams, page: 0 });
        },
        error: (err: HttpErrorResponse) => this.handleMutationError(err)
      });
  }

  private handleMutationError(err: HttpErrorResponse): void {
    const errorBody = (err && typeof err.error === 'object' ? err.error : null) as AdminErrorResponse | null;
    const rawCode = errorBody?.code || errorBody?.message || '';
    const mappedKey = KNOWN_ERROR_KEY_MAP[rawCode];
    const detailKey = mappedKey || 'distribution-recipients.messages.save-generic-error';

    this.alertService.add({
      severity: err?.status === 409 ? 'warn' : 'error',
      summary: this.translate.instant('distribution-recipients.messages.error-summary'),
      detail: this.translate.instant(detailKey)
    });
  }
}
