import { Component, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { AuthService } from '@app/auth/auth.service';
import { DistributionRecipientAdminFacade } from '@app/facades/admin/distribution-recipient-admin.facade';
import {
  DistributionDeliveryFormat,
  DistributionRecipient,
  DistributionRecipientSearchParams,
  DistributionRecipientUpsertPayload,
  DistributionSerieOption
} from '@app/models/distribution-recipient.model';
import { Page } from '@app/models/page.model';
import { EventPage } from '@app/shared/components/ping-paginator/ping-paginator.component';
import { TranslateService } from '@ngx-translate/core';
import { ConfirmationService } from 'primeng/api';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

interface SelectOption<T> {
  labelKey: string;
  value: T;
}

interface SerieDropdownItem extends DistributionSerieOption {
  displayLabel: string;
}

// PISAC (spec-009): consola exclusiva de functional-admin para gestion de destinatarios de distribucion por correo
@Component({
  selector: 'app-distribution-recipient-management',
  templateUrl: './distribution-recipient-management.component.html',
  styleUrls: ['./distribution-recipient-management.component.scss']
})
export class DistributionRecipientManagementComponent implements OnInit, OnDestroy {
  isFunctionalAdmin = false;
  recipientsPage: Page<DistributionRecipient> | null = null;
  eligibleSeries: DistributionSerieOption[] = [];
  serieDropdownItems: SerieDropdownItem[] = [];
  isLoading = false;
  isSaving = false;

  currentPage = 0;
  currentSize = 20;
  searchQuery = '';
  selectedActiveFilter: boolean | null = null;
  selectedFormatFilter: DistributionDeliveryFormat | null = null;

  dialogVisible = false;
  editingRecipient: DistributionRecipient | null = null;
  recipientForm: FormGroup;

  readonly activeFilterOptions: SelectOption<boolean | null>[] = [
    { labelKey: 'distribution-recipients.filters.all-statuses', value: null },
    { labelKey: 'distribution-recipients.status.active', value: true },
    { labelKey: 'distribution-recipients.status.inactive', value: false }
  ];

  readonly formatFilterOptions: SelectOption<DistributionDeliveryFormat | null>[] = [
    { labelKey: 'distribution-recipients.filters.all-formats', value: null },
    { labelKey: 'distribution-recipients.formats.PDF', value: 'PDF' },
    { labelKey: 'distribution-recipients.formats.S124', value: 'S124' },
    { labelKey: 'distribution-recipients.formats.BOTH', value: 'BOTH' }
  ];

  readonly deliveryFormatOptions: SelectOption<DistributionDeliveryFormat>[] = [
    { labelKey: 'distribution-recipients.formats.PDF', value: 'PDF' },
    { labelKey: 'distribution-recipients.formats.S124', value: 'S124' },
    { labelKey: 'distribution-recipients.formats.BOTH', value: 'BOTH' }
  ];

  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly authService: AuthService,
    private readonly facade: DistributionRecipientAdminFacade,
    private readonly fb: FormBuilder,
    private readonly confirmationService: ConfirmationService,
    private readonly translate: TranslateService
  ) {
    this.recipientForm = this.buildForm();
  }

  ngOnInit(): void {
    this.isFunctionalAdmin = this.authService.hasRoleFunctionalAdmin();
    if (!this.isFunctionalAdmin) {
      return;
    }

    this.facade.getPage$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(page => {
        this.recipientsPage = page;
      });

    this.facade.getEligibleSeries$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(series => {
        this.eligibleSeries = series || [];
        this.rebuildSerieDropdownItems();
        this.recipientForm.updateValueAndValidity();
      });

    this.facade.isLoading$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(loading => {
        this.isLoading = loading;
      });

    this.facade.isSaving$()
      .pipe(takeUntil(this.destroy$))
      .subscribe(saving => {
        this.isSaving = saving;
      });

    this.translate.onLangChange
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.rebuildSerieDropdownItems());

    this.facade.loadEligibleSeries();
    this.reloadTable();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  reloadTable(): void {
    if (!this.isFunctionalAdmin) {
      return;
    }
    this.facade.loadPage(this.buildSearchParams());
  }

  onFilterChange(): void {
    this.currentPage = 0;
    this.reloadTable();
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.selectedActiveFilter = null;
    this.selectedFormatFilter = null;
    this.currentPage = 0;
    this.reloadTable();
  }

  onPageChange(event: EventPage): void {
    this.currentPage = event.pageIndex;
    this.currentSize = event.pageSize;
    this.reloadTable();
  }

  openCreateDialog(): void {
    this.editingRecipient = null;
    this.recipientForm.reset({
      name: '',
      email: '',
      deliveryFormat: 'BOTH',
      active: true,
      serieIds: []
    });
    this.dialogVisible = true;
  }

  openEditDialog(recipient: DistributionRecipient): void {
    this.editingRecipient = recipient;
    this.recipientForm.reset({
      name: recipient.name,
      email: recipient.email,
      deliveryFormat: recipient.deliveryFormat,
      active: recipient.active,
      serieIds: (recipient.series || []).map(s => s.id)
    });
    this.dialogVisible = true;
  }

  closeDialog(): void {
    this.dialogVisible = false;
    this.editingRecipient = null;
  }

  submitDialog(): void {
    this.recipientForm.markAllAsTouched();
    if (this.recipientForm.invalid || this.isSaving) {
      return;
    }

    const raw = this.recipientForm.getRawValue();
    const payload: DistributionRecipientUpsertPayload = {
      name: (raw.name || '').trim(),
      email: (raw.email || '').trim().toLowerCase(),
      deliveryFormat: raw.deliveryFormat,
      active: Boolean(raw.active),
      serieIds: raw.serieIds || []
    };

    const refreshParams = this.buildSearchParams();
    if (this.editingRecipient) {
      this.facade.updateRecipient(this.editingRecipient.id, payload, refreshParams, () => this.closeDialog());
    } else {
      this.facade.createRecipient(payload, refreshParams, () => this.closeDialog());
    }
  }

  toggleRecipientActive(recipient: DistributionRecipient): void {
    if (this.isSaving) {
      return;
    }
    this.facade.toggleActive(recipient, !recipient.active, this.buildSearchParams());
  }

  confirmDelete(recipient: DistributionRecipient): void {
    if (!this.isFunctionalAdmin || this.isSaving) {
      return;
    }
    this.confirmationService.confirm({
      key: 'distributionDeleteConfirm',
      header: this.translate.instant('distribution-recipients.confirm-delete.header'),
      message: this.translate.instant('distribution-recipients.confirm-delete.message', {
        name: recipient.name,
        email: recipient.email
      }),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.translate.instant('distribution-recipients.confirm-delete.accept'),
      rejectLabel: this.translate.instant('distribution-recipients.confirm-delete.reject'),
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-outlined p-button-secondary',
      accept: () => this.facade.deleteRecipient(recipient.id, this.buildSearchParams())
    });
  }

  hasS124UnsupportedSelectionError(): boolean {
    return Boolean(this.recipientForm?.hasError('s124UnsupportedSeries'));
  }

  hasMixedSeriesWithBothFormat(): boolean {
    if (!this.recipientForm || this.recipientForm.get('deliveryFormat')?.value !== 'BOTH') {
      return false;
    }
    const selected = this.getSelectedSerieObjects();
    return selected.some(s => !s.englishS124Capable);
  }

  getFormatSeverity(format: DistributionDeliveryFormat): 'info' | 'success' | 'warning' {
    if (format === 'BOTH') {
      return 'success';
    }
    return format === 'S124' ? 'info' : 'warning';
  }

  trackByRecipientId(_index: number, item: DistributionRecipient): string {
    return item.id;
  }

  private buildForm(): FormGroup {
    return this.fb.group(
      {
        name: ['', [DistributionRecipientManagementComponent.validateNonBlank, Validators.maxLength(200)]],
        email: ['', [
          DistributionRecipientManagementComponent.validateNonBlank,
          DistributionRecipientManagementComponent.validateTrimmedEmail,
          Validators.maxLength(255)
        ]],
        deliveryFormat: ['BOTH' as DistributionDeliveryFormat, [Validators.required]],
        active: [true],
        serieIds: [[] as string[], [Validators.required, Validators.minLength(1)]]
      },
      {
        validators: [control => this.validateS124SeriesCompatibility(control)]
      }
    );
  }

  private static validateNonBlank(control: AbstractControl): ValidationErrors | null {
    const trimmed = String(control.value ?? '').trim();
    return trimmed.length > 0 ? null : { required: true };
  }

  private static validateTrimmedEmail(control: AbstractControl): ValidationErrors | null {
    const trimmed = String(control.value ?? '').trim();
    if (!trimmed) {
      return null;
    }
    return Validators.email(new FormControl(trimmed));
  }

  private validateS124SeriesCompatibility(group: AbstractControl): ValidationErrors | null {
    const format = group.get('deliveryFormat')?.value as DistributionDeliveryFormat | null;
    const selectedIds = (group.get('serieIds')?.value || []) as string[];
    if (format !== 'S124' || !selectedIds.length || !this.eligibleSeries.length) {
      return null;
    }
    const selectedSet = new Set(selectedIds);
    const anyCapable = this.eligibleSeries
      .filter(s => selectedSet.has(s.id))
      .some(s => s.englishS124Capable);

    return anyCapable ? null : { s124UnsupportedSeries: true };
  }

  private getSelectedSerieObjects(): DistributionSerieOption[] {
    const selectedIds = new Set((this.recipientForm.get('serieIds')?.value || []) as string[]);
    return this.eligibleSeries.filter(s => selectedIds.has(s.id));
  }

  private rebuildSerieDropdownItems(): void {
    const s124Badge = this.translate.instant('distribution-recipients.series-badge.s124-and-pdf');
    const pdfOnlyBadge = this.translate.instant('distribution-recipients.series-badge.pdf-only');
    this.serieDropdownItems = this.eligibleSeries.map(serie => ({
      ...serie,
      displayLabel: `${serie.name} (${serie.englishS124Capable ? s124Badge : pdfOnlyBadge})`
    }));
  }

  private buildSearchParams(): DistributionRecipientSearchParams {
    return {
      page: this.currentPage,
      size: this.currentSize,
      search: this.searchQuery?.trim() || null,
      active: this.selectedActiveFilter,
      deliveryFormat: this.selectedFormatFilter
    };
  }
}
