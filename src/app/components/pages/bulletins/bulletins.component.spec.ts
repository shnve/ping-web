import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { CUSTOM_ELEMENTS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { BulletinsApi } from '@app/api/bulletins.api';
import { AlertMessageService } from '@app/core/alert-message.service';
import { BulletinsFacade } from '@app/facades/bulletins.facade';
import { BulletinItemSummary, BulletinPeriodsSummary, SpringPage } from '@app/models/bulletin.model';
import { Serie, SerieType } from '@app/models/serie.model';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { BulletinsComponent } from './bulletins.component';

@Pipe({ name: 'formatTypeGeneral' })
class MockFormatTypeGeneralPipe implements PipeTransform {
  transform(value: string): string {
    return value;
  }
}

@Pipe({ name: 'formatDatetime' })
class MockFormatDatetimePipe implements PipeTransform {
  transform(value: string): string {
    return value;
  }
}

class TestableBulletinsComponent extends BulletinsComponent {
  lastSavedFilename: string | null = null;
  lastSavedBlobSize: number | null = null;

  protected override savePdfBlob(blob: Blob, filename: string): void {
    this.lastSavedBlobSize = blob.size;
    this.lastSavedFilename = filename;
  }
}

describe('BulletinsComponent & BulletinsApi', () => {
  let component: TestableBulletinsComponent;
  let fixture: ComponentFixture<TestableBulletinsComponent>;
  let facadeSpy: jasmine.SpyObj<BulletinsFacade>;
  let alertSpy: jasmine.SpyObj<AlertMessageService>;
  let translate: TranslateService;

  const samplePeriods: BulletinPeriodsSummary = {
    monthly: [
      { year: 2026, month: 12, totalCount: 7, inForceCount: 5, cancelledCount: 2 },
      { year: 2025, month: 11, totalCount: 3, inForceCount: 0, cancelledCount: 3 }
    ],
    annual: [
      { year: 2026, totalCount: 7, inForceCount: 5, cancelledCount: 2 },
      { year: 2025, totalCount: 3, inForceCount: 0, cancelledCount: 3 }
    ]
  };

  const sampleSeries: Serie[] = [
    {
      id: 'serie-coastal-1',
      name: 'ADVERTENCIA COSTERA VE',
      internationalName: 'COASTAL WARNING VE',
      type: SerieType.COASTAL_NAVIGATIONAL_WARNING,
      subAreas: [],
      maritimeService: 'svc-1',
      ranges: [[1, 999]]
    }
  ];

  const samplePage: SpringPage<BulletinItemSummary> = {
    content: [
      {
        id: 'w-pub-14',
        nameOfSeries: 'ADVERTENCIA COSTERA VE',
        internationalSerieName: 'COASTAL WARNING VE',
        warningNumber: 14,
        year: 2026,
        status: 'PUBLISHED',
        publicationTime: '2026-12-15T14:30:00Z',
        warningHazardTypeGeneral: 'AIDS_TO_NAVIGATION',
        generalAreas: { es: ['Costa Central'], en: ['Central Coast'] }
      },
      {
        id: 'w-can-15',
        nameOfSeries: 'ADVERTENCIA COSTERA VE',
        internationalSerieName: 'COASTAL WARNING VE',
        warningNumber: 15,
        year: 2026,
        status: 'CANCELLED',
        publicationTime: '2026-12-10T10:00:00Z',
        cancellationDate: '2026-12-20T18:00:00Z',
        warningHazardTypeGeneral: 'AIDS_TO_NAVIGATION',
        generalAreas: { es: ['Golfo de Paria'], en: ['Gulf of Paria'] }
      }
    ],
    totalElements: 2,
    totalPages: 1,
    number: 0,
    size: 10
  };

  beforeEach(async () => {
    facadeSpy = jasmine.createSpyObj<BulletinsFacade>('BulletinsFacade', [
      'getPeriods$',
      'getAllSeries$',
      'getItems$',
      'downloadPdf$'
    ]);
    alertSpy = jasmine.createSpyObj<AlertMessageService>('AlertMessageService', ['add']);

    facadeSpy.getPeriods$.and.returnValue(of(samplePeriods));
    facadeSpy.getAllSeries$.and.returnValue(of(sampleSeries));
    facadeSpy.getItems$.and.returnValue(of(samplePage));

    await TestBed.configureTestingModule({
      declarations: [
        TestableBulletinsComponent,
        MockFormatTypeGeneralPipe,
        MockFormatDatetimePipe
      ],
      imports: [
        FormsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: BulletinsFacade, useValue: facadeSpy },
        { provide: AlertMessageService, useValue: alertSpy }
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA]
    }).compileComponents();

    translate = TestBed.inject(TranslateService);
    translate.use('es');

    fixture = TestBed.createComponent(TestableBulletinsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads monthly and annual periods dynamically and filters by year and series', () => {
    expect(component.state).toBe('ready');
    expect(component.periodicity).toBe('MONTHLY');
    expect(component.visiblePeriods.length).toBe(2);

    component.selectedYearFilter = 2026;
    component.onYearFilterChange();
    expect(component.visiblePeriods.length).toBe(1);
    expect(component.visiblePeriods[0].month).toBe(12);

    component.setPeriodicity('ANNUAL');
    expect(component.visiblePeriods.length).toBe(2);
    expect(component.visiblePeriods[0].year).toBe(2026);
    expect(component.visiblePeriods[0].month).toBeUndefined();

    component.selectedSerieId = 'serie-coastal-1';
    component.onSerieFilterChange();
    expect(facadeSpy.getPeriods$).toHaveBeenCalledWith('serie-coastal-1');
  });

  it('expands period preview showing both PUBLISHED and CANCELLED items and opens detail modal', () => {
    const dec2026 = component.visiblePeriods[0];
    component.togglePreview(dec2026);
    fixture.detectChanges();

    expect(facadeSpy.getItems$).toHaveBeenCalledWith({
      year: 2026,
      month: 12,
      serieId: null,
      status: null,
      page: 0,
      size: 10
    });
    expect(component.previewItems.length).toBe(2);
    expect(component.formatItemNumber(component.previewItems[0])).toBe('ADVERTENCIA COSTERA VE 14/26');

    component.openWarningDetail(component.previewItems[1]);
    expect(component.showWarningModal).toBeTrue();
    expect(component.selectedModalWarningParts[0].id).toBe('w-can-15');
  });

  it('downloads sanitized PDF in active language (ES/EN) and notifies via AlertMessageService on error', () => {
    const pdfBlob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    facadeSpy.downloadPdf$.and.returnValue(of({
      blob: pdfBlob,
      filename: 'BOLETIN_MENSUAL_DICIEMBRE_2026.pdf'
    }));

    const dec2026 = component.visiblePeriods[0];
    component.downloadBulletinPdf(dec2026);

    expect(facadeSpy.downloadPdf$).toHaveBeenCalledWith({
      year: 2026,
      month: 12,
      serieId: null,
      lang: 'es'
    });
    expect(component.lastSavedFilename).toBe('BOLETIN_MENSUAL_DICIEMBRE_2026.pdf');
    expect(component.downloadingKey).toBeNull();

    // Prueba fallo controlado con AlertMessageService
    facadeSpy.downloadPdf$.and.returnValue(throwError(() => new Error('network error')));
    component.downloadBulletinPdf(dec2026);
    expect(alertSpy.add).toHaveBeenCalled();
  });

  it('extracts sanitized filename from HTTP headers or falls back cleanly in ES/EN', () => {
    const resWithHeader = new HttpResponse<Blob>({
      body: new Blob([]),
      headers: new HttpHeaders({
        'Content-Disposition': 'attachment; filename="BOLETIN_ANUAL_2026.pdf"'
      })
    });
    expect(BulletinsApi.extractFilename(resWithHeader, 2026, null, 'es')).toBe('BOLETIN_ANUAL_2026.pdf');

    const emptyHeaderRes = new HttpResponse<Blob>({ body: new Blob([]) });
    expect(BulletinsApi.extractFilename(emptyHeaderRes, 2026, 12, 'en')).toBe('MONTHLY_BULLETIN_DECEMBER_2026.pdf');
    expect(BulletinsApi.extractFilename(emptyHeaderRes, 2026, null, 'en')).toBe('ANNUAL_BULLETIN_2026.pdf');
  });
});
