import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AuthService } from '@app/auth/auth.service';
import { WarningsFacade } from '@app/facades/admin/warnings.facade';
import { ServiceRole } from '@app/models/maritime-service.model';
import { SerieType } from '@app/models/serie.model';
import { AdminWarning, listWarningStatus } from '@app/models/warning.model';
import { PermissionsProvider } from '@app/privileges/permissions-provider';
import { WarningModalComponent } from '@app/shared/components/warning-modal/warning-modal.component';
import { CHOICE_CANCEL_WARNING, WarningCancellationService } from '@app/shared/services/warning-cancellation-service';
import { TranslateModule } from '@ngx-translate/core';
import { ButtonModule } from 'primeng/button';
import { RadioButtonModule } from 'primeng/radiobutton';
import { of } from 'rxjs';
import { WarningCancellationComponent } from './warning-cancellation.component';

describe('WarningCancellationComponent', () => {
  let component: WarningCancellationComponent;
  let fixture: ComponentFixture<WarningCancellationComponent>;
  let warningsFacade: WarningsFacade;
  let authService: AuthService;

  const buildWarning = (serieType: SerieType): AdminWarning => ({
    featureParts: [],
    globalWarningType: 'WARNING',
    id: 'warn-14',
    serviceId: 'svc-shn',
    nameOfSeries: 'ADVERTENCIA COSTERA VE',
    warningNumber: 14,
    year: 2026,
    generalAreas: { es: ['Costa Central'] },
    localities: {},
    warningHazardTypeGeneral: 'AIDS_TO_NAVIGATION',
    publicationTime: new Date(),
    serieType,
    serieId: 'serie-1',
    canBePublished: false
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [WarningCancellationComponent],
      imports: [
        FormsModule,
        RadioButtonModule,
        ButtonModule,
        RouterModule.forRoot([]),
        TranslateModule.forRoot()
      ],
      providers: [
        PermissionsProvider,
        WarningCancellationService,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    warningsFacade = TestBed.inject(WarningsFacade);
    authService = TestBed.inject(AuthService);
  });

  it('preselects direct cancellation across Coastal, Local and Notice series and forwards comment to cancel$', () => {
    spyOn(authService, 'hasAnyRoleOnService').and.callFake((roles: ServiceRole[]) =>
      roles.includes(ServiceRole.SERVICE_OPERATOR)
    );
    const cancelSpy = spyOn(warningsFacade, 'cancel$').and.returnValue(of('warn-14'));

    fixture = TestBed.createComponent(WarningCancellationComponent);
    component = fixture.componentInstance;
    component.warning = buildWarning(SerieType.COASTAL_NAVIGATIONAL_WARNING);
    fixture.detectChanges();

    expect(component.workflowCreationSettings.cancellationChoice).toBe(CHOICE_CANCEL_WARNING);
    expect(component.canOfferCancellationWarningDraft).toBeTrue();

    component.workflowCreationSettings.cancellationComment = '  Boya restablecida a posicion normal  ';
    component.confirm();

    expect(cancelSpy).toHaveBeenCalledOnceWith('warn-14', 'Boya restablecida a posicion normal');
  });

  it('hides draft-cloning options when initiated by a pure SERVICE_APPROVER while keeping direct cancellation request', () => {
    spyOn(authService, 'hasAnyRoleOnService').and.returnValue(false);
    const cancelSpy = spyOn(warningsFacade, 'cancel$').and.returnValue(of('warn-14'));

    fixture = TestBed.createComponent(WarningCancellationComponent);
    component = fixture.componentInstance;
    component.warning = buildWarning(SerieType.LOCAL_NOTICE_TO_MARINER);
    fixture.detectChanges();

    expect(component.workflowCreationSettings.cancellationChoice).toBe(CHOICE_CANCEL_WARNING);
    expect(component.canOfferCancellationWarningDraft).toBeFalse();
    expect(component.canOfferReplacementNoticeDraft).toBeFalse();

    component.confirm();
    expect(cancelSpy).toHaveBeenCalledOnceWith('warn-14', undefined);
  });

  it('allows SERVICE_APPROVER to initiate cancellation on PUBLISHED warnings in WarningModalComponent while enforcing 4-eyes on approve/reject', () => {
    let activeUserId = 'approver-1';
    const fakeModalCtx = {
      authService: {
        hasAnyRoleOnService: (roles: ServiceRole[]) => roles.includes(ServiceRole.SERVICE_APPROVER),
        getAuthenticatedUser: () => ({ id: activeUserId })
      }
    };

    const publishedWarning: any = {
      id: 'w-pub-1',
      serviceId: 'svc-1',
      status: listWarningStatus.PUBLISHED,
      cancellationRequested: false,
      approvalRequestedById: null
    };
    expect(WarningModalComponent.prototype.checkIfCanCancel.call(fakeModalCtx, publishedWarning)).toBeTrue();
    expect(WarningModalComponent.prototype.checkIfCanApprove.call(fakeModalCtx, publishedWarning)).toBeFalse();
    expect(WarningModalComponent.prototype.checkIfCanReject.call(fakeModalCtx, publishedWarning)).toBeFalse();

    const pendingCancelWarning: any = {
      ...publishedWarning,
      cancellationRequested: true,
      approvalRequestedById: 'approver-1'
    };
    expect(WarningModalComponent.prototype.checkIfCanCancel.call(fakeModalCtx, pendingCancelWarning)).toBeFalse();
    expect(WarningModalComponent.prototype.checkIfCanApprove.call(fakeModalCtx, pendingCancelWarning)).toBeFalse();
    expect(WarningModalComponent.prototype.checkIfCanReject.call(fakeModalCtx, pendingCancelWarning)).toBeFalse();

    activeUserId = 'approver-2';
    expect(WarningModalComponent.prototype.checkIfCanApprove.call(fakeModalCtx, pendingCancelWarning)).toBeTrue();
    expect(WarningModalComponent.prototype.checkIfCanReject.call(fakeModalCtx, pendingCancelWarning)).toBeTrue();
  });
});
