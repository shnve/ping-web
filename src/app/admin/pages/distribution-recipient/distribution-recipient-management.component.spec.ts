import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { DistributionRecipientAdminApi } from '@app/api/admin/distribution-recipient-admin.api';
import { AuthService } from '@app/auth/auth.service';
import { MenuComponent } from '@app/components/header/menu/menu.component';
import { AlertMessageService } from '@app/core/alert-message.service';
import { DistributionRecipientAdminFacade } from '@app/facades/admin/distribution-recipient-admin.facade';
import {
  DistributionRecipient,
  DistributionSerieOption
} from '@app/models/distribution-recipient.model';
import { ServiceRole } from '@app/models/maritime-service.model';
import { Page } from '@app/models/page.model';
import { AuthenticatedUser } from '@app/models/public-user.model';
import { PisacUiModule } from '@app/pisac-ui/pisac-ui.module';
import { PingPaginatorComponent } from '@app/shared/components/ping-paginator/ping-paginator.component';
import { DistributionRecipientAdminState } from '@app/states/admin/distribution-recipient-admin.state';
import { TranslateModule } from '@ngx-translate/core';
import { Confirmation, ConfirmationService, MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { MenubarModule } from 'primeng/menubar';
import { MultiSelectModule } from 'primeng/multiselect';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { of } from 'rxjs';
import enTranslations from '../../../../assets/i18n/en.json';
import esTranslations from '../../../../assets/i18n/es.json';
import { DistributionRecipientManagementComponent } from './distribution-recipient-management.component';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  Object.keys(obj).sort().forEach(k => {
    const full = prefix ? `${prefix}.${k}` : k;
    const val = obj[k];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      keys.push(...collectKeys(val as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  });
  return keys;
}

const SAMPLE_SERIES: DistributionSerieOption[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'SHOMAR - AN',
    internationalName: 'SHOMAR - NW',
    type: 'COASTAL_NAVIGATIONAL_WARNING',
    englishS124Capable: true
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'AVISOS A LOS NAVEGANTES VE',
    internationalName: 'NOTICES TO MARINERS VE',
    type: 'LOCAL_NOTICE_TO_MARINER',
    englishS124Capable: false
  }
];

function buildSamplePage(): Page<DistributionRecipient> {
  return {
    content: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        name: 'NAVAREA IV Coordinator',
        email: 'navarea4@nga.mil',
        deliveryFormat: 'BOTH',
        active: true,
        series: [SAMPLE_SERIES[0]],
        createdAtUtc: '2026-12-21T20:00:00Z',
        updatedAtUtc: '2026-12-21T20:00:00Z',
        createdBy: 'admin@shn.gob.ve',
        updatedBy: 'admin@shn.gob.ve'
      }
    ],
    totalPages: 1,
    totalElements: 1,
    number: 0,
    size: 20,
    pageable: {
      pageNumber: 0,
      pageSize: 20
    },
    first: true,
    last: true
  };
}

describe('DistributionRecipientManagementComponent & Automated Email Distribution (spec-009)', () => {
  let fixture: ComponentFixture<DistributionRecipientManagementComponent>;
  let component: DistributionRecipientManagementComponent;
  let httpMock: HttpTestingController;
  let alertService: AlertMessageService;
  let confirmationService: ConfirmationService;
  let isFunctionalAdminFlag = true;

  const authServiceStub: Partial<AuthService> = {
    hasRoleFunctionalAdmin: () => isFunctionalAdminFlag,
    isLoggedIn: () => true,
    isProUser: () => true,
    isPublicUser: () => false,
    hasRoleServiceUser: () => !isFunctionalAdminFlag,
    isServiceAdminOnAnyService: () => !isFunctionalAdminFlag,
    hasRightsOnAnyAuthorityService: () => false,
    hasShomGeographicAreaType: () => false,
    hasAccess: () => false,
    hasAnyRoleOnService: () => false,
    isSurveyOwnerOnAnyServiceWithAnyRole: () => false,
    getConnected$: () => of(true),
    getAuthenticatedUser: () => ({
      id: 'user-1',
      serviceRoles: [
        {
          serviceId: 'svc-1',
          serviceRole: ServiceRole.SERVICE_ADMIN,
          folderManager: false
        }
      ]
    } as AuthenticatedUser)
  };

  beforeEach(async () => {
    isFunctionalAdminFlag = true;
    await TestBed.configureTestingModule({
      declarations: [
        DistributionRecipientManagementComponent,
        PingPaginatorComponent,
        MenuComponent
      ],
      imports: [
        FormsModule,
        ReactiveFormsModule,
        NoopAnimationsModule,
        RouterTestingModule,
        TranslateModule.forRoot(),
        PisacUiModule,
        ButtonModule,
        CheckboxModule,
        ConfirmDialogModule,
        DialogModule,
        DropdownModule,
        MenubarModule,
        MultiSelectModule,
        TableModule,
        TagModule
      ],
      providers: [
        DistributionRecipientAdminApi,
        DistributionRecipientAdminState,
        DistributionRecipientAdminFacade,
        AlertMessageService,
        ConfirmationService,
        { provide: AuthService, useValue: authServiceStub },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    alertService = TestBed.inject(AlertMessageService);
    confirmationService = TestBed.inject(ConfirmationService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('hides DOM completely and makes zero HTTP calls when user is not functional-admin', () => {
    isFunctionalAdminFlag = false;
    fixture = TestBed.createComponent(DistributionRecipientManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="new-recipient-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="recipient-row"]')).toBeNull();
  });

  it('exposes /administration/distribution-recipients in MenuComponent only for functional-admin', () => {
    isFunctionalAdminFlag = true;
    const adminMenuFixture = TestBed.createComponent(MenuComponent);
    adminMenuFixture.detectChanges();
    const adminMenu = adminMenuFixture.componentInstance.items.find(i => i.icon === 'pi pi-cog');
    const adminLinks = (adminMenu?.items || []).map((i: MenuItem) => i.routerLink).filter(Boolean);
    expect(adminLinks).toContain('/administration/s124-secom');
    expect(adminLinks).toContain('/administration/distribution-recipients');

    isFunctionalAdminFlag = false;
    const serviceMenuFixture = TestBed.createComponent(MenuComponent);
    serviceMenuFixture.detectChanges();
    const serviceAdminMenu = serviceMenuFixture.componentInstance.items.find(i => i.icon === 'pi pi-cog');
    const serviceLinks = (serviceAdminMenu?.items || []).map((i: MenuItem) => i.routerLink).filter(Boolean);
    expect(serviceLinks).not.toContain('/administration/distribution-recipients');
  });

  it('loads eligible series and recipients table on init for functional-admin', () => {
    fixture = TestBed.createComponent(DistributionRecipientManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients/eligible-series'))
      .flush(SAMPLE_SERIES);
    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients') && r.params.get('page') === '0')
      .flush(buildSamplePage());
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="recipient-row"]').length).toBe(1);
    expect(el.textContent).toContain('NAVAREA IV Coordinator');
    expect(el.textContent).toContain('navarea4@nga.mil');
    expect(component.serieDropdownItems.length).toBe(2);
  });

  it('blocks pure S124 format when only PDF-only series are selected, shows BOTH mixed note, and normalizes email on create', () => {
    const alertSpy = spyOn(alertService, 'add').and.callThrough();

    fixture = TestBed.createComponent(DistributionRecipientManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients/eligible-series'))
      .flush(SAMPLE_SERIES);
    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients'))
      .flush(buildSamplePage());
    fixture.detectChanges();

    component.openCreateDialog();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.recipient-form__row .recipient-form__field').length).toBe(2);
    component.recipientForm.patchValue({
      name: '  RCC Curacao  ',
      email: '  RCC@COASTGUARD.CW ',
      deliveryFormat: 'S124',
      active: true,
      serieIds: [SAMPLE_SERIES[1].id] // Serie Solo-PDF (Aviso a los Navegantes)
    });
    fixture.detectChanges();

    expect(component.hasS124UnsupportedSelectionError()).toBeTrue();
    expect(component.recipientForm.invalid).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="s124-unsupported-alert"]')).not.toBeNull();

    // Intento de envio bloqueado sin disparar POST
    component.submitDialog();
    httpMock.expectNone(r => r.method === 'POST' && r.url.endsWith('/admin-api/distribution-recipients'));

    // Cambiar a BOTH habilita guardado y muestra nota informativa de mezcla
    component.recipientForm.patchValue({
      deliveryFormat: 'BOTH',
      serieIds: [SAMPLE_SERIES[0].id, SAMPLE_SERIES[1].id]
    });
    fixture.detectChanges();

    expect(component.hasS124UnsupportedSelectionError()).toBeFalse();
    expect(component.hasMixedSeriesWithBothFormat()).toBeTrue();
    expect(component.recipientForm.valid).toBeTrue();
    expect(fixture.nativeElement.querySelector('[data-testid="mixed-series-both-note"]')).not.toBeNull();

    component.submitDialog();
    const createReq = httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/admin-api/distribution-recipients'));
    expect(createReq.request.body).toEqual({
      name: 'RCC Curacao',
      email: 'rcc@coastguard.cw',
      deliveryFormat: 'BOTH',
      active: true,
      serieIds: [SAMPLE_SERIES[0].id, SAMPLE_SERIES[1].id]
    });
    createReq.flush(buildSamplePage().content[0]);

    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/admin-api/distribution-recipients') && r.params.get('page') === '0')
      .flush(buildSamplePage());

    expect(component.dialogVisible).toBeFalse();
    expect(alertSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: 'success',
      detail: 'distribution-recipients.messages.created-detail'
    }));
  });

  it('supports edit, toggle active, confirmed delete and maps 409 duplicate email to translated warning', () => {
    const alertSpy = spyOn(alertService, 'add').and.callThrough();
    let capturedConfirm: Confirmation | null = null;
    spyOn(confirmationService, 'confirm').and.callFake((conf: Confirmation) => {
      capturedConfirm = conf;
      return confirmationService;
    });

    fixture = TestBed.createComponent(DistributionRecipientManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients/eligible-series'))
      .flush(SAMPLE_SERIES);
    const initialPage = buildSamplePage();
    httpMock.expectOne(r => r.url.endsWith('/admin-api/distribution-recipients'))
      .flush(initialPage);
    fixture.detectChanges();

    const target = initialPage.content[0];

    // 1) Toggle active -> PATCH /{id}/active
    component.toggleRecipientActive(target);
    const patchReq = httpMock.expectOne(r =>
      r.method === 'PATCH' && r.url.endsWith(`/admin-api/distribution-recipients/${target.id}/active`)
    );
    expect(patchReq.request.body).toEqual({ active: false });
    patchReq.flush({ ...target, active: false });
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/admin-api/distribution-recipients'))
      .flush(initialPage);

    // 2) Edit -> 409 Conflict correo duplicado
    alertSpy.calls.reset();
    component.openEditDialog(target);
    component.submitDialog();
    const putReq = httpMock.expectOne(r =>
      r.method === 'PUT' && r.url.endsWith(`/admin-api/distribution-recipients/${target.id}`)
    );
    putReq.flush(
      { code: 'distribution.recipient.email-already-exists', message: 'distribution.recipient.email-already-exists' },
      { status: 409, statusText: 'Conflict' }
    );
    expect(alertSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: 'warn',
      detail: 'distribution-recipients.messages.email-duplicate'
    }));

    // 3) Confirm delete -> DELETE /{id}
    component.confirmDelete(target);
    expect(confirmationService.confirm).toHaveBeenCalled();
    httpMock.expectNone(r => r.method === 'DELETE');

    capturedConfirm!.accept!();
    const delReq = httpMock.expectOne(r =>
      r.method === 'DELETE' && r.url.endsWith(`/admin-api/distribution-recipients/${target.id}`)
    );
    delReq.flush(null, { status: 204, statusText: 'No Content' });
    httpMock.expectOne(r => r.method === 'GET' && r.url.endsWith('/admin-api/distribution-recipients'))
      .flush(initialPage);
  });

  it('maintains 100% ES/EN i18n key parity and respects institutional terminology ("en vigencia", zero forbidden terms)', () => {
    const esDist = esTranslations['distribution-recipients'] as unknown as Record<string, unknown>;
    const enDist = enTranslations['distribution-recipients'] as unknown as Record<string, unknown>;
    expect(esDist).toBeDefined();
    expect(enDist).toBeDefined();

    const esKeys = collectKeys(esDist);
    const enKeys = collectKeys(enDist);
    expect(esKeys).toEqual(enKeys);

    expect(esTranslations.menu.nav['distribution-recipients']).toBeTruthy();
    expect(enTranslations.menu.nav['distribution-recipients']).toBeTruthy();
    expect(esTranslations.menu.admin['distribution-recipients']).toBeTruthy();
    expect(enTranslations.menu.admin['distribution-recipients']).toBeTruthy();

    const serializedEs = JSON.stringify(esDist);
    const serializedEn = JSON.stringify(enDist);
    expect(serializedEs.toLowerCase()).toContain('en vigencia');
    expect(serializedEs.toLowerCase()).not.toContain('en vigor');
    expect(serializedEs).not.toContain('DHN');
    expect(serializedEn).not.toContain('DHN');
    expect(serializedEs).not.toContain('urn:mrn:mcp');
    expect(serializedEn).not.toContain('urn:mrn:mcp');
  });
});
