import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { SecomAdminApi } from '@app/api/admin/secom-admin.api';
import { AlertMessageService } from '@app/core/alert-message.service';
import { Page } from '@app/models/page.model';
import {
  AdminErrorResponse,
  S100SignatureAuditEntry,
  SecomCertificatesStatus,
  SecomResignResult,
  SignatureAuditSearchParams
} from '@app/models/secom-admin.model';
import { SecomAdminState } from '@app/states/admin/secom-admin.state';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { finalize, take } from 'rxjs/operators';

// PISAC (spec-005 V11-09): fachada coordinadora entre SecomAdminApi, SecomAdminState y AlertMessageService
@Injectable({
  providedIn: 'root'
})
export class SecomAdminFacade {
  constructor(
    private readonly api: SecomAdminApi,
    private readonly state: SecomAdminState,
    private readonly alertService: AlertMessageService,
    private readonly translate: TranslateService
  ) {}

  getCertificatesStatus$(): Observable<SecomCertificatesStatus | null> {
    return this.state.getCertificatesStatus$();
  }

  isLoadingCertificates$(): Observable<boolean> {
    return this.state.isLoadingCertificates$();
  }

  isResigning$(): Observable<boolean> {
    return this.state.isResigning$();
  }

  getLastResignResult$(): Observable<SecomResignResult | null> {
    return this.state.getLastResignResult$();
  }

  getAuditPage$(): Observable<Page<S100SignatureAuditEntry> | null> {
    return this.state.getAuditPage$();
  }

  isLoadingAudit$(): Observable<boolean> {
    return this.state.isLoadingAudit$();
  }

  loadCertificatesStatus(): void {
    this.state.setLoadingCertificates(true);
    this.api.getCertificatesStatus$()
      .pipe(
        take(1),
        finalize(() => this.state.setLoadingCertificates(false))
      )
      .subscribe({
        next: status => this.state.setCertificatesStatus(status),
        error: () => {
          this.state.setCertificatesStatus(null);
          this.alertService.add({
            severity: 'error',
            summary: this.translate.instant('secom-governance.messages.error-summary'),
            detail: this.translate.instant('secom-governance.messages.certificates-load-error')
          });
        }
      });
  }

  loadSignatureAudit(params: SignatureAuditSearchParams): void {
    this.state.setLoadingAudit(true);
    this.api.getSignatureAudit$(params)
      .pipe(
        take(1),
        finalize(() => this.state.setLoadingAudit(false))
      )
      .subscribe({
        next: page => this.state.setAuditPage(page),
        error: () => {
          this.alertService.add({
            severity: 'error',
            summary: this.translate.instant('secom-governance.messages.error-summary'),
            detail: this.translate.instant('secom-governance.messages.audit-load-error')
          });
        }
      });
  }

  resignPublished(auditRefreshParams: SignatureAuditSearchParams): void {
    if (this.state.isResigningSnapshot()) {
      return;
    }

    this.state.setResigning(true);
    this.api.resignPublished$()
      .pipe(
        take(1),
        finalize(() => {
          this.state.setResigning(false);
          this.loadCertificatesStatus();
          this.loadSignatureAudit({ ...auditRefreshParams, page: 0 });
        })
      )
      .subscribe({
        next: result => {
          this.state.setLastResignResult(result);
          if (result.packagesFailedCount > 0) {
            this.alertService.add({
              severity: 'warn',
              summary: this.translate.instant('secom-governance.messages.resign-partial-summary'),
              detail: this.translate.instant('secom-governance.messages.resign-partial-detail', {
                success: result.packagesResignedSuccess,
                failed: result.packagesFailedCount
              })
            });
          } else {
            this.alertService.add({
              severity: 'success',
              summary: this.translate.instant('secom-governance.messages.resign-success-summary'),
              detail: this.translate.instant('secom-governance.messages.resign-success-detail', {
                packages: result.packagesResignedSuccess,
                warnings: result.eligibleWarningsCount,
                skipped: result.skippedNonS124WarningsCount
              })
            });
          }
        },
        error: (err: HttpErrorResponse) => this.handleResignError(err)
      });
  }

  private handleResignError(err: HttpErrorResponse): void {
    const errorBody = (err && typeof err.error === 'object' ? err.error : null) as AdminErrorResponse | null;
    const errorCode = errorBody?.code || '';

    if (err?.status === 409 || errorCode === 'secom.resign.already-in-progress') {
      this.alertService.add({
        severity: 'warn',
        summary: this.translate.instant('secom-governance.messages.already-in-progress-summary'),
        detail: this.translate.instant('secom-governance.messages.already-in-progress-detail')
      });
      return;
    }

    if (err?.status === 503 || errorCode.startsWith('secom.keystore.')) {
      const detailKey = errorCode === 'secom.keystore.invalid-configuration'
        ? 'secom-governance.messages.keystore-invalid-detail'
        : 'secom-governance.messages.keystore-unavailable-detail';
      this.alertService.add({
        severity: 'error',
        summary: this.translate.instant('secom-governance.messages.error-summary'),
        detail: this.translate.instant(detailKey)
      });
      return;
    }

    if (err?.status === 401 || err?.status === 403) {
      this.alertService.add({
        severity: 'error',
        summary: this.translate.instant('secom-governance.messages.error-summary'),
        detail: this.translate.instant('secom-governance.messages.forbidden-detail')
      });
      return;
    }

    // Fallback generico traducido: nunca renderiza texto crudo de un error 500
    this.alertService.add({
      severity: 'error',
      summary: this.translate.instant('secom-governance.messages.error-summary'),
      detail: this.translate.instant('secom-governance.messages.resign-generic-error-detail')
    });
  }
}
