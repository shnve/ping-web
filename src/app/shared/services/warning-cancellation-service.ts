import { Injectable } from '@angular/core';
import { SeriesAdminFacade } from '@app/facades/admin/series-admin.facade';
import { WarningsFacade } from '@app/facades/admin/warnings.facade';
import { Serie, SerieType } from '@app/models/serie.model';
import { WarningReferenceCategoryEnum } from '@app/models/warning.model';
import { isLocalNavigationalWarning, isNavareaOrCoastalWarning, isNoticeOrNoticeTpFromSerieType } from '@shared/warning-utils';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

export const CHOICE_CREATE_REPLACEMENT_NOTICE = 'createReplacementNotice';
export const CHOICE_CREATE_CANCELLATION_WARNING = 'createCancellationWarning';
export const CHOICE_CANCEL_WARNING = 'cancelWarning';

export enum CancellationWorkflow {
  NAVAREA_OR_COASTAL_WARNING = 'NAVAREA_OR_COASTAL_WARNING',
  LOCAL_NAVIGATIONAL_WARNING = 'LOCAL_NAVIGATIONAL_WARNING',
  NOTICE_OR_NOTICETP = 'NOTICE_OR_NOTICETP',
  DEFAULT = 'DEFAULT'
}

export interface WorkflowCreationSettings {
  shouldCreateCancellationWarning?: boolean;
  shouldCreateReplacementNotice?: boolean;
  cancellationChoice?: string;
  cancellationComment?: string;
}

export interface WorkflowSelectionParams {
  workflowCreationSettings: WorkflowCreationSettings;
  cancellationWorkflow: CancellationWorkflow;
  warningId: string;
  serieId: string;
  serviceId: string;
}

@Injectable({
  providedIn: 'root'
})
export class WarningCancellationService {

  private localNoticeToMarinerSerie: Serie;

  constructor(private readonly warningsAdminFacade: WarningsFacade,
    private readonly seriesAdminFacade: SeriesAdminFacade) { }

  getWorkflowFromSerieType(serieType: SerieType): CancellationWorkflow {
    if (isNavareaOrCoastalWarning(serieType)) {
      return CancellationWorkflow.NAVAREA_OR_COASTAL_WARNING;
    } else if (isLocalNavigationalWarning(serieType)) {
      return CancellationWorkflow.LOCAL_NAVIGATIONAL_WARNING;
    } else if (isNoticeOrNoticeTpFromSerieType(serieType)) {
      return CancellationWorkflow.NOTICE_OR_NOTICETP;
    }
    return CancellationWorkflow.DEFAULT;
  }

  hasLocalNoticeToMarinerSerie$(serviceId: string): Observable<boolean> {
    if (!serviceId) {
      return of(false);
    }
    return this.getLocalNoticeToMarinerSerie(serviceId).pipe(
      map(serie => !!serie?.id),
      catchError(() => of(false))
    );
  }

  runWorkflow$(workflowSelectionParams: WorkflowSelectionParams): Observable<string> {
    const warningId = workflowSelectionParams.warningId;
    const workflow = workflowSelectionParams.cancellationWorkflow;
    const settings = workflowSelectionParams.workflowCreationSettings || {};
    const choice = settings.cancellationChoice;
    const comment = settings.cancellationComment?.trim() || undefined;

    // PISAC: opcion unificada por defecto para cualquier SerieType -> solicitud directa de cancelacion (visto bueno)
    if (choice === CHOICE_CANCEL_WARNING) {
      return this.runDefaultWorkflow$(warningId, comment);
    }

    if (choice === CHOICE_CREATE_CANCELLATION_WARNING || (!choice && settings.shouldCreateCancellationWarning)) {
      return this.warningsAdminFacade.clone$(
        warningId,
        workflowSelectionParams.serieId,
        WarningReferenceCategoryEnum.CANCELLATION
      );
    }

    if (choice === CHOICE_CREATE_REPLACEMENT_NOTICE || (!choice && settings.shouldCreateReplacementNotice)) {
      if (workflow === CancellationWorkflow.LOCAL_NAVIGATIONAL_WARNING) {
        return this.getLocalNoticeToMarinerSerie(workflowSelectionParams.serviceId).pipe(
          switchMap(serie => {
            if (!serie?.id) {
              return throwError(() => new Error('No LOCAL_NOTICE_TO_MARINER serie configured for service'));
            }
            workflowSelectionParams.serieId = serie.id;
            return this.warningsAdminFacade.clone$(
              warningId,
              serie.id,
              WarningReferenceCategoryEnum.REPLACEMENT
            );
          })
        );
      }
      return this.warningsAdminFacade.clone$(
        warningId,
        workflowSelectionParams.serieId,
        WarningReferenceCategoryEnum.REPLACEMENT
      );
    }

    return this.runDefaultWorkflow$(warningId, comment);
  }

  private getLocalNoticeToMarinerSerie(serviceId: string): Observable<Serie> {
    return this.seriesAdminFacade.getSeriesForCurrentService$(serviceId).pipe(
      map(series => this.localNoticeToMarinerSerie = (series || []).find(serie => serie.type === SerieType.LOCAL_NOTICE_TO_MARINER))
    );
  }

  private runDefaultWorkflow$(warningId: string, comment?: string): Observable<string> {
    return this.warningsAdminFacade.cancel$(warningId, comment);
  }
}
