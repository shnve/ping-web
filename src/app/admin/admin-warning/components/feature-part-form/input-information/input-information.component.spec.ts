import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';

import { provideHttpClientTesting } from '@angular/common/http/testing';
import { PermissionsProvider } from '@app/privileges/permissions-provider';
import { CapitalizeFirstPipe } from '@app/shared/pipes/capitalize-first.pipe';
import { TranslateModule } from '@ngx-translate/core';
import { TranslateInPipe } from '@shared/pipes/translateIn.pipe';
import { of } from 'rxjs';
import { InputInformationComponent } from './input-information.component';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';

describe('InputInformationComponent', () => {
  let component: InputInformationComponent;
  let fixture: ComponentFixture<InputInformationComponent>;
  let translateInPipe: TranslateInPipe;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
    declarations: [InputInformationComponent],
    imports: [FormsModule, TranslateModule.forRoot()],
    schemas: [NO_ERRORS_SCHEMA],
    providers: [
        TranslateInPipe,
        PermissionsProvider,
        CapitalizeFirstPipe,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
    ]
})
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(InputInformationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    translateInPipe = TestBed.inject(TranslateInPipe);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should add type expression in text area EN or FR', () => {
    // Given
    const langs = ['en', 'fr'];
    const translate = {
      'en': { path: 'enum.warning-part-type-expression.IN_PROGRESS', translatePath: 'in progress' },
      'fr': { path: 'enum.warning-part-type-expression.UNTIL_FURTHER_NOTICE', translatePath: 'Until further notice' },
    };

    let spyTranslateInPipe = spyOn(translateInPipe, 'transform');
    let spyUpdateInformation = spyOn<any>(component, 'updateInformation');

    langs.forEach((key, index) => {
      component.selectedTypeExpression = { type: translate[key].path.split('.')[2], pathTypeExpression: translate[key].path };

      spyTranslateInPipe.and.returnValue(of(translate[key].translatePath));

      spyUpdateInformation.and.callThrough();

      // When
      component.addTypeExpression(key);

      // Then
      expect(component.addInformationButtonStatuses).toContain(`typeExpression-${key}-${component.partIndex}`);
      expect(spyUpdateInformation).toHaveBeenCalled();
      expect(component.information[key]).toContain(translate[key].translatePath);
    });
  });

  it('should check AN information is valid', done => {
    // Given
    const langs = ['en', 'fr'];
    const samples = [[' ', 'test WL'], [' ', ' '], ['test WL', 'test WL'], ['   ', '   ']]
    const results = [[true, false], [true, true], [false, false], [true, true]]
    let spyIsInvalidInformation = spyOn<any>(component, 'containsNonEmptyInformation');
    spyIsInvalidInformation.and.callThrough();

    samples.forEach((sample, index) => {
      // When
      component.information[langs[0]] = sample[0];
      // Then
      expect(component['containsNonEmptyInformation'](langs[0])).toEqual(results[index][0]);

      // When
      component.information[langs[1]] = sample[1];
      // Then
      expect(component['containsNonEmptyInformation'](langs[1])).toEqual(results[index][1]);
    })

    done();
  });

  it('should mark mandatory es lang-block with error class when empty or whitespace even with typeDetails selected', () => {
    component.anInformation = {
      warningParts: {
        mandatoryLanguages: ['es', 'en'],
        optionalLanguages: [],
        featureParts: []
      },
      prerequisites: { typeGeneral: 'AIDS_TO_NAVIGATION' }
    } as any;
    component.langs = ['es', 'en'];
    component.typeDetails = ['BUOY_ADRIFT'];
    component.validFeaturePart = false;
    component.information = { es: '   ', en: 'Buoy adrift.' };

    fixture.detectChanges();

    const langBlocks: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.lang-block');
    expect(langBlocks.length).toBe(2);
    expect(langBlocks[0].querySelector('.lang-label')?.textContent?.trim()).toBe('es');
    expect(langBlocks[0].classList.contains('error')).toBeTrue();
    expect(langBlocks[1].querySelector('.lang-label')?.textContent?.trim()).toBe('en');
    expect(langBlocks[1].classList.contains('error')).toBeFalse();

    component.information.es = 'Boya al garete.';
    component.validFeaturePart = true;
    fixture.detectChanges();

    expect(langBlocks[0].classList.contains('error')).toBeFalse();
  });

  it('should insert singular and plural affected nautical charts in ES and EN', () => {
    component.partIndex = 0;
    component.information = { es: '', en: '' };

    component.affectedChartsText = 'VE-100';
    component.addAffectedCharts('es');
    component.addAffectedCharts('en');

    expect(component.information.es).toContain('Carta náutica afectada: VE-100.');
    expect(component.information.en).toContain('Affected nautical chart: VE-100.');
    expect(component.addInformationButtonStatuses).toContain('affectedCharts-es-0');
    expect(component.addInformationButtonStatuses).toContain('affectedCharts-en-0');

    component.information = { es: '', en: '' };
    component.affectedChartsText = 'VE-100, VE-301';
    component.addAffectedCharts('es');
    component.addAffectedCharts('en');

    expect(component.information.es).toContain('Cartas náuticas afectadas: VE-100, VE-301.');
    expect(component.information.en).toContain('Affected nautical charts: VE-100, VE-301.');
  });
});
