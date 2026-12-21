import { TranslateService } from '@ngx-translate/core';
import { ExportPdfService } from './export-pdf.service';

/**
 * PISAC (spec-006 §6.2 / H-8): exportación PDF tabular con jsPDF + jspdf-autotable.
 * Verifica el Blob application/pdf y el pie de página "n/total" en cada hoja
 * (defecto previo: `data.pageCount` imprimía "2/2", "3/3"... en lugar de "2/7").
 */
describe('ExportPdfService - exportWarningTableFromJsData (jsPDF + autotable)', () => {
  let service: ExportPdfService;
  let capturedPdf: any;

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
    const translate = { instant: (key: string) => key } as unknown as TranslateService;
    service = new ExportPdfService(
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      translate,
      {} as any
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

  it('abre un Blob application/pdf válido en una pestaña nueva', async () => {
    let createdBlob: Blob;
    spyOn(URL, 'createObjectURL').and.callFake((blob: Blob) => {
      createdBlob = blob;
      return 'blob:pisac-test';
    });
    const openSpy = spyOn(window, 'open').and.returnValue({} as Window);

    await service.exportWarningTableFromJsData(rows(5), headers, 'tabla.pdf', 'Advertencias', 'Filtros: ninguno');

    expect(openSpy).toHaveBeenCalledOnceWith('blob:pisac-test', '_blank');
    expect(createdBlob instanceof Blob).toBeTrue();
    expect(createdBlob.type).toBe('application/pdf');
    const header = await createdBlob.slice(0, 5).text();
    expect(header).toBe('%PDF-');
  });

  it('descarga el PDF (save) si el navegador bloquea la ventana emergente', async () => {
    spyOn(URL, 'createObjectURL').and.returnValue('blob:pisac-test');
    spyOn(window, 'open').and.returnValue(null);
    let savedName: string;
    const originalOpen = (service as any).openJsPdf;
    (service as any).openJsPdf = (pdf: any, name: string) => {
      spyOn(pdf, 'save').and.callFake((n: string) => (savedName = n));
      return originalOpen.call(service, pdf, name);
    };

    await service.exportWarningTableFromJsData(rows(2), headers, 'tabla.pdf', 'Advertencias', 'Filtros: ninguno');

    expect(savedName).toBe('tabla.pdf');
  });
});
