import { Component, OnDestroy, OnInit } from '@angular/core';
import { AuthService } from '@app/auth/auth.service';
import { SecomAdminFacade } from '@app/facades/admin/secom-admin.facade';
import { Page } from '@app/models/page.model';
import {
  CertificateValidityStatus,
  PublicCertificateSummary,
  S100SignatureAuditEntry,
  SecomCertificatesStatus,
  SecomResignResult,
  SignatureAuditSearchParams,
  SignatureAuditStatus,
  SignatureOperationType
} from '@app/models/secom-admin.model';
import { EventPage } from '@app/shared/components/ping-paginator/ping-paginator.component';
import { TranslateService } from '@ngx-translate/core';
import { ConfirmationService } from 'primeng/api';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

interface FilterOption<T> {
  labelKey: string;
  value: T | null;
}

// PISAC (spec-005 V11-09): consola exclusiva de functional-admin para estado X.509, re-firma masiva S-124 y bitacora OHI
@Component({
  selector: 'app-secom-governance',
  templateUrl: './secom-governance.component.html',
  styleUrls: ['./secom-governance.component.scss']
})
export class SecomGovernanceComponent implements OnInit, OnDestroy {
  isFunctionalAdmin = false;
  certificatesStatus: SecomCertificatesStatus | null = null;
  isLoadingCertificates = false;
  isResigning = false;
  lastResignResult: SecomResignResult | null = null;
  auditPage: Page<S100SignatureAuditEntry> | null = null;
  isLoadingAudit = false;

  currentPage = 0;
  currentSize = 20;
  selectedOperationType: SignatureOperationType | null = null;
  selectedStatus: SignatureAuditStatus | null = null;
  selectedBatchId: string | null = null;

  readonly operationFilterOptions: FilterOption<SignatureOperationType>[] = [
    { labelKey: 'secom-governance.audit.filters.all-operations', value: null },
    { labelKey: 'secom-governance.audit.operation.PUBLISH', value: 'PUBLISH' },
    { labelKey: 'secom-governance.audit.operation.RESIGN', value: 'RESIGN' }
  ];

  readonly statusFilterOptions: FilterOption<SignatureAuditStatus>[] = [
    { labelKey: 'secom-governance.audit.filters.all-statuses', value: null },
    { labelKey: 'secom-governance.audit.status.SUCCESS', value: 'SUCCESS' },
    { labelKey: 'secom-governance.audit.status.FAILED', value: 'FAILED' }
  ];

  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly authService: AuthService,
    private readonly facade: SecomAdminFacade,
    private readonly confirmationService: ConfirmationService,
    private readonly translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.isFunctionalAdmin = this.authService.hasRoleFunctionalAdmin();
    if (!this.isFunctionalAdmin) {
      return;
    }

    this.facade.getCertificatesStatus$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(status => {
        this.certificatesStatus = status;
      });

    this.facade.isLoadingCertificates$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(loading => {
        this.isLoadingCertificates = loading;
      });

    this.facade.isResigning$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(resigning => {
        this.isResigning = resigning;
      });

    this.facade.getLastResignResult$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(result => {
        this.lastResignResult = result;
      });

    this.facade.getAuditPage$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(page => {
        this.auditPage = page;
      });

    this.facade.isLoadingAudit$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(loading => {
        this.isLoadingAudit = loading;
      });

    this.refreshAll();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  refreshAll(): void {
    if (!this.isFunctionalAdmin) {
      return;
    }
    this.facade.loadCertificatesStatus();
    this.reloadAuditTable();
  }

  reloadAuditTable(): void {
    if (!this.isFunctionalAdmin) {
      return;
    }
    this.facade.loadSignatureAudit(this.buildAuditSearchParams());
  }

  onFilterChange(): void {
    this.currentPage = 0;
    this.reloadAuditTable();
  }

  filterByBatch(batchId: string | null): void {
    if (!batchId) {
      return;
    }
    this.selectedBatchId = batchId;
    this.selectedOperationType = 'RESIGN';
    this.currentPage = 0;
    this.reloadAuditTable();
  }

  clearBatchFilter(): void {
    this.selectedBatchId = null;
    this.currentPage = 0;
    this.reloadAuditTable();
  }

  handlePageEvent(event: EventPage): void {
    this.currentPage = event.pageIndex;
    this.currentSize = event.pageSize;
    this.reloadAuditTable();
  }

  requestResignConfirmation(): void {
    if (!this.canTriggerResign()) {
      return;
    }

    this.confirmationService.confirm({
      key: 'secomResignConfirm',
      header: this.translate.instant('secom-governance.resign.confirm-header'),
      message: this.translate.instant('secom-governance.resign.confirm-message'),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.translate.instant('secom-governance.resign.confirm-accept'),
      rejectLabel: this.translate.instant('secom-governance.resign.confirm-reject'),
      acceptButtonStyleClass: 'p-button-warning',
      rejectButtonStyleClass: 'p-button-outlined p-button-secondary',
      accept: () => this.executeResign()
    });
  }

  executeResign(): void {
    if (!this.canTriggerResign()) {
      return;
    }
    this.currentPage = 0;
    this.facade.resignPublished(this.buildAuditSearchParams());
  }

  canTriggerResign(): boolean {
    if (!this.isFunctionalAdmin || this.isResigning) {
      return false;
    }
    if (this.certificatesStatus && !this.certificatesStatus.keystoreAvailable) {
      return false;
    }
    return true;
  }

  hasCertificateValidityWarning(): boolean {
    if (!this.certificatesStatus || !this.certificatesStatus.certificates) {
      return false;
    }
    return this.certificatesStatus.certificates.some(cert => cert.validityStatus !== 'VALID');
  }

  getValiditySeverity(status: CertificateValidityStatus): 'success' | 'warning' | 'danger' | 'info' | 'secondary' {
    switch (status) {
      case 'VALID':
        return 'success';
      case 'EXPIRING_SOON':
        return 'warning';
      case 'NOT_YET_VALID':
        return 'info';
      case 'EXPIRED':
      case 'MISSING':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  getAuditStatusSeverity(status: SignatureAuditStatus): 'success' | 'danger' {
    return status === 'SUCCESS' ? 'success' : 'danger';
  }

  getOperationSeverity(operation: SignatureOperationType): 'info' | 'warning' {
    return operation === 'PUBLISH' ? 'info' : 'warning';
  }

  formatFingerprintShort(hex: string | null): string {
    if (!hex) {
      return '—';
    }
    if (hex.length <= 20) {
      return hex;
    }
    return `${hex.slice(0, 10)}…${hex.slice(-10)}`;
  }

  formatBatchShort(batchId: string | null): string {
    if (!batchId) {
      return '—';
    }
    return batchId.slice(0, 8);
  }

  trackByCertRole(_index: number, item: PublicCertificateSummary): string {
    return `${item.role}-${item.alias}`;
  }

  trackByAuditId(_index: number, item: S100SignatureAuditEntry): string {
    return item.id;
  }

  private buildAuditSearchParams(): SignatureAuditSearchParams {
    return {
      page: this.currentPage,
      size: this.currentSize,
      operationType: this.selectedOperationType,
      status: this.selectedStatus,
      batchId: this.selectedBatchId
    };
  }
}
