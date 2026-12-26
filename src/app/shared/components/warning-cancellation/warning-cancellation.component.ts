import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@app/auth/auth.service';
import { AlertMessageService } from '@app/core/alert-message.service';
import { ServiceRole } from '@app/models/maritime-service.model';
import { AdminWarning } from '@app/models/warning.model';
import { showToast } from '@app/shared/ui-utils';
import { TranslateService } from '@ngx-translate/core';
import {
  CancellationWorkflow,
  CHOICE_CANCEL_WARNING,
  WarningCancellationService,
  WorkflowCreationSettings,
  WorkflowSelectionParams
} from '@shared/services/warning-cancellation-service';
import { Scavenger } from '@wishtack/rx-scavenger';

@Component({
  selector: 'shared-warning-cancellation',
  templateUrl: './warning-cancellation.component.html',
  styleUrls: ['./warning-cancellation.component.scss']
})
export class WarningCancellationComponent implements OnInit, OnChanges, OnDestroy {
  private readonly scavenger = new Scavenger(this);

  @Input() warning: AdminWarning;
  @Output() closeAndAbortCancellation = new EventEmitter<boolean>();
  @Output() statusChangeAction = new EventEmitter<void>();

  workflowCreationSettings: WorkflowCreationSettings = {
    shouldCreateCancellationWarning: false,
    shouldCreateReplacementNotice: false,
    cancellationChoice: CHOICE_CANCEL_WARNING,
    cancellationComment: ''
  };
  workflowSelectionParams: WorkflowSelectionParams;
  cancellationWorkflow = CancellationWorkflow.DEFAULT;
  canCreateDrafts = false;
  canOfferCancellationWarningDraft = false;
  canOfferReplacementNoticeDraft = false;
  isSubmitting = false;

  constructor(private readonly translateService: TranslateService,
    private readonly alertMessageService: AlertMessageService,
    private readonly cancellationService: WarningCancellationService,
    private readonly authService: AuthService,
    private readonly router: Router) { }

  ngOnInit(): void {
    this.initWorkflow();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.warning && this.warning) {
      this.initWorkflow();
    }
  }

  ngOnDestroy(): void { }

  private initWorkflow(): void {
    if (!this.warning) {
      return;
    }
    this.cancellationWorkflow = this.cancellationService.getWorkflowFromSerieType(this.warning.serieType);
    this.canCreateDrafts = !!this.warning.serviceId && this.authService.hasAnyRoleOnService(
      [ServiceRole.SERVICE_ADMIN, ServiceRole.SERVICE_OPERATOR],
      this.warning.serviceId
    );
    this.canOfferCancellationWarningDraft = this.canCreateDrafts
      && this.cancellationWorkflow !== CancellationWorkflow.NOTICE_OR_NOTICETP;
    this.canOfferReplacementNoticeDraft = this.canCreateDrafts
      && this.cancellationWorkflow === CancellationWorkflow.NOTICE_OR_NOTICETP;

    if (this.canCreateDrafts && this.cancellationWorkflow === CancellationWorkflow.LOCAL_NAVIGATIONAL_WARNING) {
      this.cancellationService.hasLocalNoticeToMarinerSerie$(this.warning.serviceId)
        .pipe(this.scavenger.collect())
        .subscribe(hasNoticeSerie => {
          this.canOfferReplacementNoticeDraft = hasNoticeSerie;
        });
    }

    this.initWorkflowSelectionParams();
  }

  private initWorkflowSelectionParams(): void {
    this.workflowCreationSettings = {
      shouldCreateCancellationWarning: false,
      shouldCreateReplacementNotice: false,
      cancellationChoice: CHOICE_CANCEL_WARNING,
      cancellationComment: ''
    };
    this.workflowSelectionParams = {
      workflowCreationSettings: this.workflowCreationSettings,
      cancellationWorkflow: this.cancellationWorkflow,
      warningId: this.warning.id,
      serieId: this.warning.serieId,
      serviceId: this.warning.serviceId
    };
  }

  cancel(): void {
    this.closeAndAbortCancellation.emit(true);
  }

  confirm(): void {
    if (this.isSubmitting || !this.workflowSelectionParams) {
      return;
    }
    this.isSubmitting = true;
    const isDirectCancellation = this.workflowCreationSettings.cancellationChoice === CHOICE_CANCEL_WARNING;

    this.cancellationService.runWorkflow$(this.workflowSelectionParams)
      .pipe(this.scavenger.collect())
      .subscribe({
        next: resultId => {
          this.isSubmitting = false;
          this.closeAndAbortCancellation.emit(false);
          const messageKey = isDirectCancellation ? 'detail.cancel-request-success' : 'detail.create-draft-success';
          showToast(this.alertMessageService, this.translateService.instant(messageKey), 'success');
          this.statusChangeAction.emit();
          if (!isDirectCancellation && resultId && resultId !== this.warning.id) {
            this.router.navigate([`/administration/warnings/edition/${resultId}`]);
          }
        },
        error: () => {
          this.isSubmitting = false;
          const errorKey = isDirectCancellation ? 'detail.cancel-error' : 'detail.create-draft-error';
          showToast(this.alertMessageService, this.translateService.instant(errorKey), 'error');
        }
      });
  }
}
