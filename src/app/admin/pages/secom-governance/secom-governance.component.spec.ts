import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { SecomAdminApi } from '@app/api/admin/secom-admin.api';
import { AuthService } from '@app/auth/auth.service';
import { MenuComponent } from '@app/components/header/menu/menu.component';
import { AlertMessageService } from '@app/core/alert-message.service';
import { SecomAdminFacade } from '@app/facades/admin/secom-admin.facade';
import { ServiceRole } from '@app/models/maritime-service.model';
import { Page } from '@app/models/page.model';
import { AuthenticatedUser } from '@app/models/public-user.model';
import {
  S100SignatureAuditEntry,
  SecomCertificatesStatus,
  SecomResignResult
} from '@app/models/secom-admin.model';
import { PisacUiModule } from '@app/pisac-ui/pisac-ui.module';
import { PingPaginatorComponent } from '@app/shared/components/ping-paginator/ping-paginator.component';
import { SecomAdminState } from '@app/states/admin/secom-admin.state';
import { TranslateModule } from '@ngx-translate/core';
import { Confirmation, ConfirmationService, MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DropdownModule } from 'primeng/dropdown';
import { MenubarModule } from 'primeng/menubar';
import { TagModule } from 'primeng/tag';
import { of } from 'rxjs';
import enTranslations from '../../../../assets/i18n/en.json';
import esTranslations from '../../../../assets/i18n/es.json';
import { SecomGovernanceComponent } from './secom-governance.component';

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

function buildSampleStatus(embeddedTestKeystore = false): SecomCertificatesStatus {
  return {
    checkedAtUtc: '2026-12-15T20:00:00Z',
    keystoreAvailable: true,
    embeddedTestKeystore,
    configuredS100SigningAlgorithm: 'SHA384withECDSA',
    configuredSecomSignatureAlgorithm: 'SHA2_384_WITH_ECDSA',
    errorCode: null,
    certificates: [
      {
        role: 'S100_SIGNING',
        alias: 'shn',
        present: true,
        subjectDn: 'CN=urn:mrn:iho:VE00:00570,ST=DATA_PRODUCER,O=SHOMAR Venezuela,C=VE',
        issuerDn: 'CN=IHO SA Root,O=IHO,C=MC',
        serialNumberHex: '4A9F01',
        notBeforeUtc: '2026-12-01T00:00:00Z',
        notAfterUtc: '2027-12-01T00:00:00Z',
        signatureAlgorithm: 'SHA384withECDSA',
        publicKeyAlgorithm: 'EC (384 bits)',
        sha256Fingerprint: 'A'.repeat(64),
        validityStatus: 'VALID',
        daysUntilExpiration: 350
      },
      {
        role: 'SECOM_SIGNING',
        alias: 'ping_secom',
        present: true,
        subjectDn: 'CN=PISAC SECOM,O=SHOMAR Venezuela,C=VE',
        issuerDn: 'CN=IHO SECOM Root,O=IHO,C=MC',
        serialNumberHex: '8B12CC',
        notBeforeUtc: '2026-12-01T00:00:00Z',
        notAfterUtc: '2027-01-05T00:00:00Z',
        signatureAlgorithm: 'SHA384withECDSA',
        publicKeyAlgorithm: 'EC (384 bits)',
        sha256Fingerprint: 'B'.repeat(64),
        validityStatus: 'EXPIRING_SOON',
        daysUntilExpiration: 20
      }
    ]
  };
}

function buildSampleAuditPage(): Page<S100SignatureAuditEntry> {
  return {
    content: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        batchId: '22222222-2222-4222-8222-222222222222',
        signedAtUtc: '2026-12-15T20:01:00Z',
        warningId: '33333333-3333-4333-8333-333333333333',
        warningFullNumber: 'ADVERTENCIA COSTERA VE 5/26',
        language: 'es',
        datasetIdentifier: '124VE00C000526S',
        operationType: 'RESIGN',
        status: 'SUCCESS',
        gmlSha384: 'a'.repeat(96),
        zipSha256: 'b'.repeat(64),
        s100CertSerial: '4A9F01',
        s100CertSubject: 'CN=urn:mrn:iho:VE00:00570',
        s100CertSha256: 'A'.repeat(64),
        secomCertSerial: '8B12CC',
        secomCertSubject: 'CN=PISAC SECOM',
        secomCertSha256: 'B'.repeat(64),
        s100SigningAlgorithm: 'SHA384withECDSA',
        secomSigningAlgorithm: 'SHA2_384_WITH_ECDSA',
        triggeredBy: 'admin@shn.gob.ve',
        errorCode: null,
        errorSummary: null
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        batchId: null,
        signedAtUtc: '2026-12-15T19:00:00Z',
        warningId: '55555555-5555-4555-8555-555555555555',
        warningFullNumber: 'ADVERTENCIA COSTERA VE 4/26',
        language: 'en',
        datasetIdentifier: '124VE00C000426E',
        operationType: 'PUBLISH',
        status: 'FAILED',
        gmlSha384: null,
        zipSha256: null,
        s100CertSerial: '4A9F01',
        s100CertSubject: 'CN=urn:mrn:iho:VE00:00570',
        s100CertSha256: 'A'.repeat(64),
        secomCertSerial: '8B12CC',
        secomCertSubject: 'CN=PISAC SECOM',
        secomCertSha256: 'B'.repeat(64),
        s100SigningAlgorithm: 'SHA384withECDSA',
        secomSigningAlgorithm: 'SHA2_384_WITH_ECDSA',
        triggeredBy: 'aprobador@shn.gob.ve',
        errorCode: 's124.gml.generation-failed',
        errorSummary: 'ServiceException: sanitized failure at [PATH]'
      }
    ],
    totalPages: 1,
    totalElements: 2,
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

describe('SecomGovernanceComponent & OHI Governance Contracts (spec-005)', () => {
  let fixture: ComponentFixture<SecomGovernanceComponent>;
  let component: SecomGovernanceComponent;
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
        SecomGovernanceComponent,
        PingPaginatorComponent,
        MenuComponent
      ],
      imports: [
        FormsModule,
        RouterTestingModule,
        TranslateModule.forRoot(),
        PisacUiModule,
        ButtonModule,
        ConfirmDialogModule,
        DropdownModule,
        TagModule,
        MenubarModule
      ],
      providers: [
        SecomAdminApi,
        SecomAdminState,
        SecomAdminFacade,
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
    fixture = TestBed.createComponent(SecomGovernanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="resign-action-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="signature-audit-table"]')).toBeNull();
  });

  it('exposes /administration/s124-secom in MenuComponent only for functional-admin next to Cartography', () => {
    isFunctionalAdminFlag = true;
    const adminMenuFixture = TestBed.createComponent(MenuComponent);
    adminMenuFixture.detectChanges();
    const adminMenu = adminMenuFixture.componentInstance.items.find(i => i.icon === 'pi pi-cog');
    const adminLinks = (adminMenu?.items || []).map((i: MenuItem) => i.routerLink).filter(Boolean);
    expect(adminLinks).toContain('/administration/cartographie');
    expect(adminLinks).toContain('/administration/s124-secom');

    isFunctionalAdminFlag = false;
    const serviceMenuFixture = TestBed.createComponent(MenuComponent);
    serviceMenuFixture.detectChanges();
    const serviceAdminMenu = serviceMenuFixture.componentInstance.items.find(i => i.icon === 'pi pi-cog');
    const serviceLinks = (serviceAdminMenu?.items || []).map((i: MenuItem) => i.routerLink).filter(Boolean);
    expect(serviceLinks).not.toContain('/administration/s124-secom');
  });

  it('renders certificates X.509 status, embedded keystore warning and paginated signature audit rows', () => {
    fixture = TestBed.createComponent(SecomGovernanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status'))
      .flush(buildSampleStatus(true));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit') && r.params.get('page') === '0')
      .flush(buildSampleAuditPage());
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="embedded-keystore-alert"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="certificate-expiry-alert"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="certificate-card"]').length).toBe(2);
    expect(el.querySelectorAll('[data-testid="signature-audit-row"]').length).toBe(2);
    expect(el.textContent).toContain('124VE00C000526S');
    expect(el.textContent).toContain('s124.gml.generation-failed');
  });

  it('requires modal confirmation before resigning, disables button while loading, notifies success and reloads status + audit', () => {
    spyOn(alertService, 'add').and.callThrough();
    let capturedConfirm: Confirmation | null = null;
    spyOn(confirmationService, 'confirm').and.callFake((conf: Confirmation) => {
      capturedConfirm = conf;
      return confirmationService;
    });

    fixture = TestBed.createComponent(SecomGovernanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status')).flush(buildSampleStatus(false));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit')).flush(buildSampleAuditPage());
    fixture.detectChanges();

    const resignBtn: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="resign-action-btn"]');
    expect(resignBtn.disabled).toBeFalse();

    // 1) Clic abre confirmacion sin disparar POST todavia
    resignBtn.click();
    expect(confirmationService.confirm).toHaveBeenCalled();
    httpMock.expectNone(r => r.url.endsWith('/admin-api/secom/resign-published'));

    // 2) Al aceptar en el dialogo, dispara POST y deshabilita el boton mientras esta en vuelo
    capturedConfirm!.accept!();
    fixture.detectChanges();
    expect(component.isResigning).toBeTrue();
    expect(resignBtn.disabled).toBeTrue();

    const resignReq = httpMock.expectOne(r => r.method === 'POST' && r.url.endsWith('/admin-api/secom/resign-published'));
    const resignResponse: SecomResignResult = {
      batchId: '99999999-9999-4999-8999-999999999999',
      startedAtUtc: '2026-12-15T20:05:00Z',
      completedAtUtc: '2026-12-15T20:05:01Z',
      durationMs: 1120,
      triggeredBy: 'admin@shn.gob.ve',
      embeddedTestKeystore: false,
      totalPublishedEvaluated: 4,
      eligibleWarningsCount: 3,
      skippedNonS124WarningsCount: 1,
      packagesResignedSuccess: 6,
      packagesFailedCount: 0,
      s100CertificateSerial: '4A9F01',
      s100CertificateSubject: 'CN=urn:mrn:iho:VE00:00570',
      s100CertificateSha256: 'A'.repeat(64),
      secomCertificateSerial: '8B12CC',
      secomCertificateSubject: 'CN=PISAC SECOM',
      secomCertificateSha256: 'B'.repeat(64),
      failures: []
    };
    resignReq.flush(resignResponse);

    // 3) Recarga automatica de estado de certificados y primera pagina de bitacora
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status')).flush(buildSampleStatus(false));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit') && r.params.get('page') === '0')
      .flush(buildSampleAuditPage());
    fixture.detectChanges();

    expect(component.isResigning).toBeFalse();
    expect(resignBtn.disabled).toBeFalse();
    expect(alertService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
    expect(fixture.nativeElement.querySelector('[data-testid="last-resign-summary"]')).not.toBeNull();
  });

  it('handles 409 Conflict (already-in-progress) and 503 Service Unavailable via AlertMessageService without raw error leaks', () => {
    const alertSpy = spyOn(alertService, 'add').and.callThrough();

    fixture = TestBed.createComponent(SecomGovernanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status')).flush(buildSampleStatus(false));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit')).flush(buildSampleAuditPage());

    // 1) 409 Conflict
    component.executeResign();
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/resign-published')).flush(
      { code: 'secom.resign.already-in-progress', message: 'secom.resign.already-in-progress' },
      { status: 409, statusText: 'Conflict' }
    );
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status')).flush(buildSampleStatus(false));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit')).flush(buildSampleAuditPage());

    expect(alertSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: 'warn',
      detail: 'secom-governance.messages.already-in-progress-detail'
    }));

    // 2) 503 Service Unavailable
    alertSpy.calls.reset();
    component.executeResign();
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/resign-published')).flush(
      { code: 'secom.keystore.unavailable', message: 'secom.keystore.unavailable' },
      { status: 503, statusText: 'Service Unavailable' }
    );
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/certificates-status')).flush(buildSampleStatus(false));
    httpMock.expectOne(r => r.url.endsWith('/admin-api/secom/signature-audit')).flush(buildSampleAuditPage());

    expect(alertSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: 'error',
      detail: 'secom-governance.messages.keystore-unavailable-detail'
    }));
  });

  it('maintains 100% ES/EN i18n key parity and respects institutional terminology ("en vigencia", SHOMAR, zero forbidden terms)', () => {
    const esGov = esTranslations['secom-governance'] as unknown as Record<string, unknown>;
    const enGov = enTranslations['secom-governance'] as unknown as Record<string, unknown>;
    expect(esGov).toBeDefined();
    expect(enGov).toBeDefined();

    const esKeys = collectKeys(esGov);
    const enKeys = collectKeys(enGov);
    expect(esKeys).toEqual(enKeys);

    expect(esTranslations.menu.nav['s124-secom']).toBeTruthy();
    expect(enTranslations.menu.nav['s124-secom']).toBeTruthy();
    expect(esTranslations.menu.admin['s124-secom']).toBeTruthy();
    expect(enTranslations.menu.admin['s124-secom']).toBeTruthy();

    const serializedEs = JSON.stringify(esGov);
    const serializedEn = JSON.stringify(enGov);
    expect(serializedEs.toLowerCase()).toContain('en vigencia');
    expect(serializedEs.toLowerCase()).not.toContain('en vigor');
    expect(serializedEs).not.toContain('DHN');
    expect(serializedEn).not.toContain('DHN');
    expect(serializedEs).not.toContain('urn:mrn:mcp');
    expect(serializedEn).not.toContain('urn:mrn:mcp');
  });
});
