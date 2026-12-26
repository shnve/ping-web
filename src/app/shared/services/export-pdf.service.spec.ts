import { SerieNamesService } from '@app/services/serie-names.service';
import { TranslateService } from '@ngx-translate/core';
import { ExportPdfService } from './export-pdf.service';

describe('ExportPdfService - Formato institucional unificado y nombres de descarga sanitizados', () => {
  let service: ExportPdfService;
  let capturedPdf: any;
  let currentLang = 'es';

  const headers = [['N.º', 'Serie', 'Título', 'Vigencia']];
  const rows = (count: number): string[][] =>
    Array.from({ length: count }, (_, i) => [`${i + 1}/26`, 'NAVAREA IV', `Advertencia de prueba número ${i + 1}`, '01/01/2026 - 31/12/2026']);

  const pageContent = (pdf: any, page: number): string => {
    const pages = pdf.internal.pages;
    const content = pages[page];
    return Array.isArray(content) ? content.join('\n') : String(content);
  };

  const footerNumbersOf = (pdf: any, page: number): string[] => {
    const matches = pageContent(pdf, page).match(/\((\d+\/\d+)\) Tj/g) ?? [];
    return matches.map(m => m.replace(/^\(/, '').replace(/\) Tj$/, '')).filter(t => !t.endsWith('/26'));
  };

  beforeEach(() => {
    currentLang = 'es';
    const translate = {
      get currentLang() { return currentLang; },
      instant: (key: string) => key
    } as unknown as TranslateService;
    const serieNames = {
      getName: (name: string, lang: string) => {
        if (lang === 'en' && name === 'ADVERTENCIA COSTERA VE') {
          return 'COASTAL WARNING VE';
        }
        return name;
      }
    } as unknown as SerieNamesService;

    service = new ExportPdfService(
      { transform: (w: any) => `${w.nameOfSeries} ${w.warningNumber}/26` } as any,
      { transform: () => 'Costa Central' } as any,
      { transform: () => 'Luz apagada' } as any,
      { transform: () => 'Luz principal apagada.' } as any,
      { transform: () => '01/01/2026 - 15/01/2026' } as any,
      { transform: () => '01/01/2026 12:00 UTC' } as any,
      {} as any,
      {} as any,
      translate,
      {} as any,
      serieNames
    );
    spyOn(service as any, 'getLogoBase64').and.returnValue(Promise.resolve(''));
    capturedPdf = undefined;
  });

  it('genera varias páginas y numera cada pie como "n/total" (no "n/n")', async () => {
    spyOn(service as any, 'openJsPdf').and.callFake((pdf: any) => (capturedPdf = pdf));

    await service.exportWarningTableFromJsData(rows(260), headers, 'tabla.pdf', 'Advertencias en vigencia', 'Filtros: ninguno');

    expect(capturedPdf).toBeDefined();
    const total = capturedPdf.getNumberOfPages();
    expect(total).toBeGreaterThan(2);
    for (let page = 1; page <= total; page++) {
      expect(footerNumbersOf(capturedPdf, page)).withContext(`pie de la página ${page}`).toEqual([`${page}/${total}`]);
    }
    const raw: string = capturedPdf.output();
    expect(raw).not.toContain('{total_pages_count_string}');
  });

  it('con una sola página imprime "1/1"', async () => {
    spyOn(service as any, 'openJsPdf').and.callFake((pdf: any) => (capturedPdf = pdf));

    await service.exportWarningTableFromJsData(rows(3), headers, 'tabla.pdf', 'Advertencias', 'Filtros: ninguno');

    expect(capturedPdf.getNumberOfPages()).toBe(1);
    expect(footerNumbersOf(capturedPdf, 1)).toEqual(['1/1']);
  });

  it('descarga directamente el PDF tabular con nombre sanitizado (pdf.save) sin abrir URL blob aleatoria', async () => {
    const openWindowSpy = spyOn(window, 'open');
    let savedFilename = '';
    const originalOpenJsPdf = (service as any).openJsPdf.bind(service);
    spyOn(service as any, 'openJsPdf').and.callFake((pdf: any, rawName: string) => {
      spyOn(pdf, 'save').and.callFake((filename: string) => {
        savedFilename = filename;
      });
      originalOpenJsPdf(pdf, rawName);
    });

    await service.exportWarningTableFromJsData(rows(4), headers, 'Advertencia Local VE_20261225.pdf', 'Advertencias', 'Filtros: ninguno');

    expect(openWindowSpy).not.toHaveBeenCalled();
    expect(savedFilename).toBe('ADVERTENCIA_LOCAL_VE_20261225.pdf');
  });

  it('construye nombres de archivo sanitizados según el idioma activo y estado (ES/EN)', () => {
    currentLang = 'es';
    expect(service.buildSanitizedWarningPdfFilename({
      nameOfSeries: 'ADVERTENCIA LOCAL VE',
      warningNumber: 26,
      year: 2026,
      status: 'PUBLISHED'
    })).toBe('ADVERTENCIA_LOCAL_VE_26_26.pdf');

    expect(service.buildSanitizedWarningPdfFilename({
      nameOfSeries: 'AVISOS A LOS NAVEGANTES (VE)',
      warningNumber: 8,
      year: 2026,
      status: 'CANCELLED'
    })).toBe('AVISOS_A_LOS_NAVEGANTES_VE_8_26_CANCELADO.pdf');

    currentLang = 'en';
    expect(service.buildSanitizedWarningPdfFilename({
      nameOfSeries: 'ADVERTENCIA COSTERA VE',
      warningNumber: 14,
      year: 2026,
      status: 'PUBLISHED'
    })).toBe('COASTAL_WARNING_VE_14_26.pdf');

    expect(service.buildSanitizedWarningPdfFilename({
      nameOfSeries: 'ADVERTENCIA COSTERA VE',
      warningNumber: 14,
      year: 2026,
      status: 'CANCELLED'
    })).toBe('COASTAL_WARNING_VE_14_26_CANCELLED.pdf');
  });

  it('invoca pdfMake.download(pdfName) con el diseño unificado al exportar un aviso individual', async () => {
    let downloadedFilename = '';
    let capturedDocDef: any = null;
    let capturedLayouts: any = null;
    spyOn(service, 'loadPdfMaker').and.callFake(async () => {
      service.pdfMake = {
        createPdf: (docDef: any, layouts: any) => {
          capturedDocDef = docDef;
          capturedLayouts = layouts;
          return {
            download: (name: string) => {
              downloadedFilename = name;
            }
          };
        }
      };
    });

    currentLang = 'es';
    await service.exportWarningModal({
      id: 'warn-26',
      nameOfSeries: 'ADVERTENCIA LOCAL VE',
      warningNumber: 26,
      year: 2026,
      status: 'PUBLISHED',
      globalWarningType: 'WARNING',
      warningHazardTypeGeneral: 'AIDS_TO_NAVIGATION',
      publicationTime: new Date('2026-12-25T15:00:00Z'),
      serieType: 'LOCAL_NAVIGATIONAL_WARNING' as any,
      serieId: 's-1',
      featureParts: []
    }, null as any);

    expect(downloadedFilename).toBe('ADVERTENCIA_LOCAL_VE_26_26.pdf');
    expect(capturedDocDef).toBeTruthy();
    expect(capturedDocDef.pageSize).toBe('A4');
    expect(capturedLayouts.pisacNavyDivider).toBeDefined();
    expect(capturedLayouts.pisacPartCard).toBeDefined();
  });
});
