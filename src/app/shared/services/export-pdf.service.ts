import { Injectable, Optional } from '@angular/core';
import { WarningTableFacade } from '@app/facades/warnings-table.facade';
import { InfosourceNature, InfosourcePart, InfosourceWithParts, TRANSLATIONS_LIST_INFOSOURCE_NATURE, TRANSLATIONS_LIST_INFOSOURCE_STATUS } from '@app/infosource/models/infosource.model';
import { InfosourcePartFormatDetailsModalObjectPipe } from '@app/infosource/pipes/infosource-part-format-details-modal-object.pipe';
import { Serie } from '@app/models/serie.model';
import { SubArea } from '@app/models/sub-area.model';
import { TableFilterValues } from '@app/models/warning-filters.model';
import { TableWarning, Warning, WarningFeaturePart } from '@app/models/warning.model';
import { ModelItemTablePage } from '@app/shared/models/paginated-table-view.model';
import { SurveyDetails } from '@app/survey/models/survey.model';
import { TranslateService } from '@ngx-translate/core';
import { Column } from '@shared/components/paginated-table/paginated-table.component';
import { FormatWarningNumberPipe } from '@shared/pipes/format-warning-number.pipe';
import { FormatWarningTitlePipe } from '@shared/pipes/format-warning-title.pipe';
import { SerieNamesService } from '@app/services/serie-names.service';
import { format, utcToZonedTime } from 'date-fns-tz';
import htmlToPdfmake from 'html-to-pdfmake';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isEmpty } from 'lodash-es';
import { Feature, Map, View } from 'ol';
import { createEmpty, extend, Extent, isEmpty as isExtentEmpty } from 'ol/extent';
import Geometry from 'ol/geom/Geometry';
import VectorLayer from 'ol/layer/Vector';
import { toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import { NauticalCartographyService } from '@sig/services/nautical-cartography.service';
import { decimalToDegMin } from '@sig/utils/coordinate';
import { Observable } from 'rxjs';
import { map, mergeMap, reduce } from 'rxjs/operators';
import { DateRange } from '../models/date-range.model';
import { FormatDateRangePipe } from '../pipes/format-date-range.pipe';
import { FormatFeaturePartDetailsPipe } from '../pipes/format-feature-part-details.pipe';
import { FormatLocalizedTextPipe } from '../pipes/format-localized-text.pipe';
import { LocalizedDatePipe } from '../pipes/localized-date.pipe';
import { getI18nValue, translatedTypeDetails } from '../ui-utils';
import { QrCodeService } from '@shared/services/qrcode/qr-code.service';
import { getSharedLinkUrl } from '@shared/warning-utils';

const DISPLAYED_DATE_FORMAT = 'dd/MM/yyyy';
const mime = 'image/png';
const HR_HTML = '<hr/>';
/**
 * PISAC: cabecera de los PDF de pdfMake (logos | texto | QR en una fila), con el texto CENTRADO EN LA HOJA.
 * html-to-pdfmake interpreta el atributo `width` de las imágenes en px y lo convierte a pt (× 0,75).
 * Por eso las columnas se definen en pt y el `width` de cada imagen se calcula en px con `ptToPx`.
 * Las columnas laterales son simétricas (logos | * | QR alineado a la derecha). Con 515 pt de ancho útil
 * y la línea del SHN de ≈269 pt a 8 pt, el máximo para los logos es ≈115 pt (antes 116 px = 87 pt reales;
 * imagen 2420×841 px → 40 pt de alto).
 */
const PDF_PX_TO_PT = 0.75;
const PDF_HEADER_LOGO_WIDTH_PT = 115;
/** El QR se genera con `QrCodeService.getImageQrcode(url, 75)` → 75 px = 56,25 pt, alineado a la derecha. */
const PDF_HEADER_FONT_SIZE = 8;
const ptToPx = (pt: number): number => Math.round(pt / PDF_PX_TO_PT);
/**
 * Layout de tabla sin bordes ni relleno para la cabecera: los logos empiezan exactamente en el margen
 * izquierdo (alineados con el título "Detalle Advertencia - Aviso :"), el QR termina en el margen derecho
 * y la columna central abarca justo el espacio entre ambos, así el texto queda centrado entre ellos.
 */
const PDF_HEADER_TABLE_LAYOUT = 'pisacHeader';
const PDF_NAVY_DIVIDER_LAYOUT = 'pisacNavyDivider';
const PDF_PART_CARD_LAYOUT = 'pisacPartCard';
const PDF_CANCELLED_BANNER_LAYOUT = 'pisacCancelledBanner';
const PDF_NAVY_HEX = '#002B5C';
const PDF_CANCELLED_HEX = '#B91C1C';
const PDF_CANCELLED_BG_HEX = '#FEF2F2';
const PDF_IN_FORCE_HEX = '#15803D';
const PDF_PENDING_HEX = '#B45309';
const PDF_CARD_BORDER_HEX = '#E2E8F0';
const PDF_FOOTER_MUTED_HEX = '#475569';
const PDF_FOOTER_LINE_HEX = '#CBD5E1';

const PDF_TABLE_LAYOUTS = {
  [PDF_HEADER_TABLE_LAYOUT]: {
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0
  },
  [PDF_NAVY_DIVIDER_LAYOUT]: {
    hLineWidth: (i: number) => (i === 1 ? 0.8 : 0),
    vLineWidth: () => 0,
    hLineColor: () => PDF_NAVY_HEX,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0
  },
  [PDF_PART_CARD_LAYOUT]: {
    hLineWidth: () => 0.75,
    vLineWidth: () => 0.75,
    hLineColor: () => PDF_CARD_BORDER_HEX,
    vLineColor: () => PDF_CARD_BORDER_HEX,
    paddingLeft: () => 7,
    paddingRight: () => 7,
    paddingTop: () => 7,
    paddingBottom: () => 7
  },
  [PDF_CANCELLED_BANNER_LAYOUT]: {
    hLineWidth: () => 1,
    vLineWidth: () => 1,
    hLineColor: () => PDF_CANCELLED_HEX,
    vLineColor: () => PDF_CANCELLED_HEX,
    paddingLeft: () => 6,
    paddingRight: () => 6,
    paddingTop: () => 6,
    paddingBottom: () => 6
  }
};
/**
 * Tiempo máximo (ms) de espera a que el mapa termine de cargar teselas antes de capturarlo para el PDF.
 */
const PDF_MAP_RENDER_TIMEOUT = 2500;
/** Zoom máximo de respaldo si GeoServer WMS no estuviera disponible */
const PDF_MAP_MAX_ZOOM = 15;
/** Factor de resolución de la imagen del mapa en el PDF (2 = doble de píxeles que en pantalla) */
const PDF_MAP_IMAGE_SCALE = 2;
/** Dimensiones lógicas del lienzo vectorial (460x300 a pixelRatio 2 = 920x600 px WMS) y ancho impreso aprobado (430 pt) */
const PDF_MAP_LOGICAL_WIDTH = 460;
const PDF_MAP_LOGICAL_HEIGHT = 300;
const PDF_MAP_DISPLAY_WIDTH_PT = 430;
const PDF_MAP_PIXEL_RATIO = 2;
const PDF_MAP_WMS_WIDTH = PDF_MAP_LOGICAL_WIDTH * PDF_MAP_PIXEL_RATIO;
const PDF_MAP_WMS_HEIGHT = PDF_MAP_LOGICAL_HEIGHT * PDF_MAP_PIXEL_RATIO;
/** DPI equivalente (2 x 90.714 DPI estándar OGC) para que MaxScaleDenominator evalúe la escala impresa real */
const PDF_MAP_WMS_DPI = 181;
const PDF_MAP_WATER_BG = '#e3f4fa';

@Injectable({
  providedIn: 'root'
})
export class ExportPdfService {

  pdfMake: any;
  private logoBase64Promise: Promise<string> | null = null;

  async loadPdfMaker() {
    if (!this.pdfMake) {
      const pdfMakeModule = await import('pdfmake/build/pdfmake');
      const pdfFontsModule = await import('pdfmake/build/vfs_fonts');
      this.pdfMake = pdfMakeModule.default;
      this.pdfMake.vfs = pdfFontsModule.default.pdfMake.vfs;
    }
  }

  private getLogoBase64(): Promise<string> {
    if (!this.logoBase64Promise) {
      this.logoBase64Promise = fetch('assets/images/logo_pdf.png')
        .then(response => {
          if (!response.ok) {
            return fetch('assets/images/logos_pdf.png');
          }
          return response;
        })
        .then(response => response.blob())
        .then(blob => new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve((reader.result as string) || '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        }))
        .catch(() => '');
    }
    return this.logoBase64Promise;
  }

  constructor(private readonly formatWarningNumberPipe: FormatWarningNumberPipe,
    private readonly formatWarningTitlePipe: FormatWarningTitlePipe,
    private readonly formatFeaturePartDetailsPipe: FormatFeaturePartDetailsPipe,
    private readonly formatLocalizedTextPipe: FormatLocalizedTextPipe,
    private readonly formatDateRangePipe: FormatDateRangePipe,
    private readonly localizedDatePipe: LocalizedDatePipe,
    private readonly warningTableFacade: WarningTableFacade,
    private readonly infosourcePartFormatDetailsModalObjectPipe: InfosourcePartFormatDetailsModalObjectPipe,
    private readonly translate: TranslateService,
    @Optional() private readonly nauticalCartographyService?: NauticalCartographyService,
    @Optional() private readonly serieNamesService?: SerieNamesService) {
    this.cartographyHelper = this.nauticalCartographyService ?? new NauticalCartographyService();
  }

  private readonly cartographyHelper: NauticalCartographyService;

  /**
   * PISAC: cabecera institucional de los PDF generados con pdfMake, en una sola fila:
   * logos (Armada/SHN, OCHINA, INEA) a la izquierda · texto institucional al centro · QR a la derecha.
   * Las columnas laterales miden exactamente lo mismo que su imagen, así el texto queda centrado
   * entre el borde derecho de los logos y el borde izquierdo del QR. `noWrap` mantiene en una sola
   * línea el nombre completo del SHN.
   */
  private buildPdfHeaderHtml(logoDataUrl: string, qrCodeHtml?: string): string {
    const line = (text: string, bold = false) =>
      `<p data-pdfmake='{"margin": [0, 0.5, 0, 0], "fontSize": ${PDF_HEADER_FONT_SIZE}, "bold": ${bold}, "alignment": "center", "noWrap": true}' style="text-align: center;">${text}</p>`;
    const institutionalTextHtml = line('República Bolivariana de Venezuela', true)
      + line('Ministerio del Poder Popular para la Defensa')
      + line('Armada Bolivariana')
      + line('Servicio de Hidrografía, Oceanografía, Meteorología y Cartografiado Náutico');

    const cells: string[] = [];
    const widths: (number | string)[] = [];
    const hasSideColumns = !!(logoDataUrl || qrCodeHtml);
    if (hasSideColumns) {
      cells.push(logoDataUrl
        ? `<td style="border: none;"><img src="${logoDataUrl}" width="${ptToPx(PDF_HEADER_LOGO_WIDTH_PT)}"></td>`
        : `<td style="border: none;"></td>`);
      widths.push(PDF_HEADER_LOGO_WIDTH_PT);
    }
    // Texto centrado verticalmente respecto a la franja de logos y el QR
    cells.push(`<td style="border: none; text-align: center;" data-pdfmake='{"alignment": "center", "margin": [0, 5, 0, 0]}'>${institutionalTextHtml}</td>`);
    widths.push('*');
    if (hasSideColumns) {
      // Columna derecha del mismo ancho que la de logos (simétrica): el texto queda centrado en la hoja
      cells.push(qrCodeHtml
        ? `<td style="border: none;" class="qrCode"><p data-pdfmake='{"margin": [0, 0, 0, 0], "alignment": "right"}'>${qrCodeHtml}</p></td>`
        : `<td style="border: none;"></td>`);
      widths.push(PDF_HEADER_LOGO_WIDTH_PT);
    }
    const tableProps = JSON.stringify({ widths, layout: PDF_HEADER_TABLE_LAYOUT, margin: [0, 0, 0, 6] });
    return `<table data-pdfmake='${tableProps}'><tr>${cells.join('')}</tr></table>`;
  }

  private buildGeneratedDateTime(): string {
    const formatInTimeZone = (date, fmt, tz) => format(utcToZonedTime(date, tz), fmt, { timeZone: tz });
    return formatInTimeZone(new Date().toISOString(), 'dd/MM/yyyy HH:mm:ss \'UTC\'', 'UTC');
  }

  private formatUtcDateTime(value: Date | string): string {
    if (!value) {
      return '';
    }
    try {
      const iso = value instanceof Date ? value.toISOString() : new Date(value).toISOString();
      return format(utcToZonedTime(iso, 'UTC'), 'dd/MM/yyyy HH:mm \'UTC\'', { timeZone: 'UTC' });
    } catch {
      return this.localizedDatePipe?.transform?.(value) || String(value);
    }
  }

  private escapeHtml(raw: string): string {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  public sanitizePdfFilenameToken(raw: string, fallback = 'DOCUMENTO'): string {
    if (!raw) {
      return fallback;
    }
    const cleaned = String(raw)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
  }

  private ensureSanitizedPdfFilename(rawName: string, fallback = 'DOCUMENTO'): string {
    const withoutExt = String(rawName ?? '').replace(/\.pdf$/i, '');
    return `${this.sanitizePdfFilenameToken(withoutExt, fallback)}.pdf`;
  }

  public buildSanitizedWarningPdfFilename(warning: Partial<Warning | TableWarning>): string {
    const isEn = this.translate?.currentLang === 'en';
    const lang = isEn ? 'en' : 'es';
    let rawSerie = warning?.nameOfSeries ?? '';
    if (isEn && rawSerie) {
      if (this.serieNamesService?.getName) {
        rawSerie = this.serieNamesService.getName(rawSerie, lang);
      } else if (typeof this.formatWarningNumberPipe?.transform === 'function' && warning?.warningNumber != null) {
        const formatted = this.formatWarningNumberPipe.transform(warning);
        const suffixIdx = formatted ? formatted.lastIndexOf(` ${warning.warningNumber}/`) : -1;
        if (suffixIdx > 0) {
          rawSerie = formatted.substring(0, suffixIdx);
        }
      }
    }
    const cleanSerie = this.sanitizePdfFilenameToken(rawSerie, isEn ? 'WARNING' : 'ADVERTENCIA');
    const isCancelled = (warning?.status ?? '').toUpperCase() === 'CANCELLED';
    const cancelSuffix = isCancelled ? (isEn ? '_CANCELLED' : '_CANCELADO') : '';

    if (warning?.warningNumber != null) {
      const yearStr = String(warning?.year ?? '');
      const shortYear = yearStr.length >= 2 ? yearStr.substring(yearStr.length - 2) : yearStr;
      const numberBlock = shortYear ? `_${warning.warningNumber}_${shortYear}` : `_${warning.warningNumber}`;
      return `${cleanSerie}${numberBlock}${cancelSuffix}.pdf`;
    }
    return `${cleanSerie}${isEn ? '_DRAFT' : '_BORRADOR'}${cancelSuffix}.pdf`;
  }

  private buildNavyDividerHtml(): string {
    const props = JSON.stringify({ widths: ['*'], layout: PDF_NAVY_DIVIDER_LAYOUT, margin: [0, 0, 0, 8] });
    return `<table data-pdfmake='${props}'><tr><td style="border: none;">&nbsp;</td></tr></table>`;
  }

  private buildHeadingHtml(prefix: string, value = '', prefixColor = PDF_NAVY_HEX): string {
    const safePrefix = this.escapeHtml(prefix);
    const safeValue = value ? this.escapeHtml(value) : '';
    const prefixSpan = `<span data-pdfmake='{"bold": true, "color": "${prefixColor}"}'>${safePrefix}</span>`;
    const valueSpan = safeValue ? `<span data-pdfmake='{"color": "#000000"}'> : ${safeValue}</span>` : '';
    return `<p data-pdfmake='{"fontSize": 11, "margin": [0, 4, 0, 4]}'>${prefixSpan}${valueSpan}</p>`;
  }

  private buildLabeledParagraphHtml(label: string, valueHtml: string, boldValue = false): string {
    const safeLabel = this.escapeHtml(label);
    const valSpan = boldValue
      ? `<span data-pdfmake='{"bold": true}'>${valueHtml}</span>`
      : `<span>${valueHtml}</span>`;
    return `<p data-pdfmake='{"fontSize": 9.5, "margin": [0, 1, 0, 2]}'><span data-pdfmake='{"bold": true}'>${safeLabel} : </span>${valSpan}</p>`;
  }

  private buildCancelledBannerHtml(warning: TableWarning): string {
    if ((warning?.status ?? '').toUpperCase() !== 'CANCELLED') {
      return '';
    }
    const isEn = this.translate?.currentLang === 'en';
    const cancelledAt = warning.cancellationDate
      ? ` — ${isEn ? 'Effective cancellation (UTC): ' : 'Cancelación efectiva (UTC): '}${this.escapeHtml(this.formatUtcDateTime(warning.cancellationDate))}`
      : '';
    const statusText = isEn ? 'STATUS: CANCELLED' : 'ESTADO: CANCELADO';
    const tailText = isEn
      ? '. This warning/notice is no longer in force.'
      : '. Esta advertencia/aviso ya no se encuentra en vigencia.';
    const props = JSON.stringify({ widths: ['*'], layout: PDF_CANCELLED_BANNER_LAYOUT, margin: [0, 0, 0, 8] });
    return `<table data-pdfmake='${props}'><tr><td style="border: none;" data-pdfmake='{"fillColor": "${PDF_CANCELLED_BG_HEX}"}'><p data-pdfmake='{"fontSize": 9.5, "color": "${PDF_CANCELLED_HEX}", "margin": [0, 0, 0, 0]}'><span data-pdfmake='{"bold": true, "color": "${PDF_CANCELLED_HEX}"}'>${statusText}</span>${cancelledAt}${tailText}</p></td></tr></table>`;
  }

  async exportWarningModal(warning: Warning, olMap: Map): Promise<void> {
    const cartoMapCanvasCssSelectors = 'sig-warning-detail-map .map-container .ol-viewport .ol-layers .ol-layer canvas';
    const pdfName = this.buildSanitizedWarningPdfFilename(warning);
    const isEn = this.translate.currentLang === 'en';
    const isCancelled = (warning?.status ?? '').toUpperCase() === 'CANCELLED';
    const headerLabel = isCancelled
      ? (isEn ? 'Warning - Notice Detail (CANCELLED)' : 'Detalle Advertencia - Aviso (CANCELADO)')
      : (isEn ? 'Warning - Notice Detail' : 'Detalle Advertencia - Aviso');
    const warningNumberText = this.formatWarningNumberPipe.transform(warning);
    const titleHtml = this.buildHeadingHtml(headerLabel, warningNumberText, isCancelled ? PDF_CANCELLED_HEX : PDF_NAVY_HEX);
    const tableWarning = this.convertWarningToTableWarning(warning);
    const cancelledBanner = this.buildCancelledBannerHtml(tableWarning);
    const sharedLinkUrl = getSharedLinkUrl(warning.id, window.location.href);
    const features = (warning?.featureParts ?? []).reduce<Feature[]>(
      (acc, part) => acc.concat(part?.geometries ?? [], part?.affectedAreas ?? []),
      []
    );
    await this.exportModal(
      cartoMapCanvasCssSelectors,
      pdfName,
      titleHtml,
      olMap,
      this.buildWarningHtml(tableWarning),
      sharedLinkUrl,
      features,
      cancelledBanner
    );
  }

  exportSurveyModal(survey: SurveyDetails, olMap: Map): void {
    const cartoMapCanvasCssSelectors = 'sig-warning-detail-map .map-container .ol-viewport .ol-layers .ol-layer canvas';
    const pdfName = this.ensureSanitizedPdfFilename(survey?.nameAndLocation, 'LEVANTAMIENTO');
    const titleHtml = this.buildHeadingHtml(this.translate.instant('detail.title'), survey?.nameAndLocation ?? '');

    void this.exportModal(cartoMapCanvasCssSelectors, pdfName, titleHtml, olMap, this.buildSurveyHtml(survey));
  }

  exportInfosourceModal(infosource: InfosourceWithParts, olMap: Map): void {
    const cartoMapCanvasCssSelectors = 'infosource-details-map .map-container .ol-viewport .ol-layers .ol-layer canvas';
    const formattedNumber = this.formatInfosourceCorrelativeNumber(infosource.number);
    const pdfName = this.ensureSanitizedPdfFilename(formattedNumber, 'REPORTE');
    const headerLabel = this.translate.currentLang === 'en' ? 'Contribution Detail' : 'Detalle Contribución';
    const titleHtml = this.buildHeadingHtml(headerLabel, formattedNumber);
    const infosourceNumberHtml = formattedNumber
      ? this.buildLabeledParagraphHtml(this.translate.instant('detail.number'), this.escapeHtml(formattedNumber), true)
      : '';
    const baseUrl = window.location.href.split('/infosource/tables')[0];
    const sharedLinkUrl = infosource.id ? `${baseUrl}/infosource/tables/${infosource.id}` : undefined;
    const features = (infosource?.featureParts ?? []).reduce<Feature[]>(
      (acc, part) => acc.concat(part?.localisation ?? [], (part as any)?.detections ?? []),
      []
    );

    void this.exportModal(cartoMapCanvasCssSelectors, pdfName, titleHtml, olMap, this.buildInfosourceHtml(infosource, infosourceNumberHtml), sharedLinkUrl, features);
  }

  async exportModal(
    cartoMapCanvasCssSelectors: string,
    pdfName: string,
    title: string | Object[],
    olMap: Map,
    builtHtmlItem: string,
    linkUrl?: string,
    explicitFeatures?: Feature[],
    preMapBannerHtml = ''
  ): Promise<void> {
    await this.loadPdfMaker();
    const logoDataUrl = await this.getLogoBase64();
    const safePdfName = this.ensureSanitizedPdfFilename(pdfName);

    let mapImage = '';
    const featuresToRender = explicitFeatures?.length
      ? explicitFeatures
      : this.extractVectorFeaturesFromMap(olMap);

    if (featuresToRender.length > 0) {
      const atomicDataUrl = await this.renderAtomicWmsPdfMap(featuresToRender);
      if (atomicDataUrl) {
        mapImage = `<p style="text-align: center;" data-pdfmake='{"alignment": "center", "margin": [0, 0, 0, 10]}'><img src="${atomicDataUrl}" width="${ptToPx(PDF_MAP_DISPLAY_WIDTH_PT)}"></p>`;
      }
    }

    // Respaldo de captura de lienzo únicamente si GeoServer WMS no estuvo accesible y existe un olMap en el DOM
    if (!mapImage && olMap) {
      const imageOptions = { backgroundColor: 'white', quality: 1.0 };

      olMap.updateSize();
      const modelExtent = olMap.get('modelExtent');
      if (modelExtent && Array.isArray(modelExtent) && modelExtent.every(v => Number.isFinite(v))) {
        olMap.getView().fit(modelExtent, {
          size: olMap.getSize(),
          padding: [50, 50, 50, 50],
          maxZoom: PDF_MAP_MAX_ZOOM
        });
      }
      await this.waitForMapRender(olMap);

      let imageData = '';
      try {
        imageData = this.getMapAsImage(cartoMapCanvasCssSelectors, olMap, mime, imageOptions, PDF_MAP_IMAGE_SCALE);
      } catch (error) {
        console.warn('[PISAC] No se pudo capturar el mapa para el PDF', error);
      }
      mapImage = imageData
        ? `<p style="text-align: center;" data-pdfmake='{"alignment": "center", "margin": [0, 0, 0, 10]}'><img src="${imageData}" width="${ptToPx(PDF_MAP_DISPLAY_WIDTH_PT)}"></p>`
        : '';
    }

    const titleContent = title instanceof Array
      ? title.map(item => this.buildHeadingHtml(String(item ?? ''))).join('\n')
      : (String(title).trim().startsWith('<p') ? String(title) : this.buildHeadingHtml(String(title)));

    const headerWithQrHtml = this.buildPdfHeaderHtml(logoDataUrl, linkUrl ? QrCodeService.getImageQrcode(linkUrl, 75) : '');
    const htmlContent = `${headerWithQrHtml}${titleContent}${this.buildNavyDividerHtml()}${preMapBannerHtml}${mapImage}<div>${builtHtmlItem}</div>`;
    this.createPdf(htmlContent, safePdfName, linkUrl, true);
  }

  /**
   * Genera la imagen del mapa del PDF mediante 1 sola petición WMS GetMap atómica (920x600 px sobre
   * cartografia_ve_pdf, escala continua y cero condiciones de carrera) y superpone las geometrías/símbolos
   * vectoriales de OpenLayers a 2x de nitidez sin levantar instancias WebGL ni mallas WMTS.
   */
  private async renderAtomicWmsPdfMap(rawFeatures: Feature[]): Promise<string> {
    if (typeof document === 'undefined' || !rawFeatures?.length) {
      return '';
    }
    const { clonedFeatures, rawExtent3857 } = this.cloneFeaturesIn3857(rawFeatures);
    if (!clonedFeatures.length || isExtentEmpty(rawExtent3857)) {
      return '';
    }

    const bandExtents = await this.cartographyHelper.getBandExtents();

    // PISAC (hotfix v1.0.3): se valida que la imagen de la banda traiga datos; si cae en el margen sin datos de la
    // carta (rectangulo de band-extents mas grande que la carta real), se desciende a la banda inferior.
    const bandImage = await this.cartographyHelper.fetchBestSingleBandPdfImage(
      rawExtent3857,
      PDF_MAP_WMS_WIDTH,
      PDF_MAP_WMS_HEIGHT,
      PDF_MAP_WMS_DPI,
      bandExtents
    );

    let wmsImage: HTMLImageElement | null = bandImage?.image ?? null;
    let bbox3857: Extent;
    if (bandImage) {
      bbox3857 = bandImage.bbox3857;
    } else {
      const frame = this.cartographyHelper.resolveSingleBandPdfFrame(
        rawExtent3857,
        PDF_MAP_WMS_WIDTH,
        PDF_MAP_WMS_HEIGHT,
        PDF_MAP_WMS_DPI,
        bandExtents
      );
      bbox3857 = frame.bbox3857;
      // Las bandas individuales ya se intentaron (o no hay indice): ir directo al grupo cartografia_ve_pdf
      wmsImage = await this.cartographyHelper.fetchAtomicWmsImage(
        bbox3857,
        PDF_MAP_WMS_WIDTH,
        PDF_MAP_WMS_HEIGHT,
        PDF_MAP_WMS_DPI,
        null
      );
    }

    const vectorCanvas = wmsImage ? await this.renderVectorOverlayCanvas(clonedFeatures, bbox3857) : null;

    if (!wmsImage) {
      return '';
    }

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = PDF_MAP_WMS_WIDTH;
    finalCanvas.height = PDF_MAP_WMS_HEIGHT;
    const ctx = finalCanvas.getContext('2d');
    if (!ctx) {
      return '';
    }

    ctx.fillStyle = PDF_MAP_WATER_BG;
    ctx.fillRect(0, 0, PDF_MAP_WMS_WIDTH, PDF_MAP_WMS_HEIGHT);
    ctx.drawImage(wmsImage, 0, 0, PDF_MAP_WMS_WIDTH, PDF_MAP_WMS_HEIGHT);
    if (vectorCanvas) {
      ctx.drawImage(vectorCanvas, 0, 0, PDF_MAP_WMS_WIDTH, PDF_MAP_WMS_HEIGHT);
    }
    return finalCanvas.toDataURL(mime, 1.0);
  }

  private cloneFeaturesIn3857(features: Feature[]): { clonedFeatures: Feature[]; rawExtent3857: Extent } {
    const clonedFeatures: Feature[] = [];
    const rawExtent3857 = createEmpty();
    for (const feature of features) {
      const geom = feature?.getGeometry?.();
      if (!geom) {
        continue;
      }
      const clone = feature.clone();
      clone.setStyle(feature.getStyle());
      const cloneGeom = clone.getGeometry();
      if (!cloneGeom) {
        continue;
      }
      const ext = cloneGeom.getExtent();
      if (
        ext &&
        ext.every(v => Number.isFinite(v)) &&
        Math.abs(ext[0]) <= 180 &&
        Math.abs(ext[1]) <= 90 &&
        Math.abs(ext[2]) <= 180 &&
        Math.abs(ext[3]) <= 90 &&
        (ext[0] !== 0 || ext[1] !== 0)
      ) {
        cloneGeom.transform('EPSG:4326', 'EPSG:3857');
      }
      const ext3857 = cloneGeom.getExtent();
      if (ext3857 && ext3857.every(v => Number.isFinite(v))) {
        extend(rawExtent3857, ext3857);
        clonedFeatures.push(clone);
      }
    }
    return { clonedFeatures, rawExtent3857 };
  }

  private extractVectorFeaturesFromMap(olMap?: Map): Feature[] {
    if (!olMap?.getLayers) {
      return [];
    }
    const collected: Feature[] = [];
    for (const layer of olMap.getLayers().getArray()) {
      if (layer instanceof VectorLayer) {
        const source = layer.getSource?.();
        if (source?.getFeatures) {
          for (const f of source.getFeatures()) {
            const inner = f?.get?.('features');
            if (Array.isArray(inner)) {
              collected.push(...inner);
            } else if (f) {
              collected.push(f);
            }
          }
        }
      }
    }
    return collected;
  }

  private async renderVectorOverlayCanvas(clonedFeatures: Feature[], bbox3857: Extent): Promise<HTMLCanvasElement | null> {
    const resolution = (bbox3857[2] - bbox3857[0]) / PDF_MAP_LOGICAL_WIDTH;
    await this.ensureFeatureIconsLoaded(clonedFeatures, resolution);

    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-10000px';
    host.style.top = '0';
    host.style.width = `${PDF_MAP_LOGICAL_WIDTH}px`;
    host.style.height = `${PDF_MAP_LOGICAL_HEIGHT}px`;
    host.style.pointerEvents = 'none';
    document.body.appendChild(host);

    const vectorSource = new VectorSource<Geometry>({ features: clonedFeatures });
    const vectorLayer = new VectorLayer({ source: vectorSource });
    let vectorMap: Map | null = null;

    try {
      vectorMap = new Map({
        target: host,
        pixelRatio: PDF_MAP_PIXEL_RATIO,
        controls: [],
        interactions: [],
        layers: [vectorLayer],
        view: new View({
          projection: 'EPSG:3857',
          center: [(bbox3857[0] + bbox3857[2]) / 2, (bbox3857[1] + bbox3857[3]) / 2],
          resolution,
          constrainResolution: false
        })
      });
      vectorMap.setSize([PDF_MAP_LOGICAL_WIDTH, PDF_MAP_LOGICAL_HEIGHT]);
      vectorMap.renderSync();

      const olCanvas = host.querySelector('canvas');
      if (!olCanvas || olCanvas.width === 0 || olCanvas.height === 0) {
        return null;
      }
      const out = document.createElement('canvas');
      out.width = PDF_MAP_WMS_WIDTH;
      out.height = PDF_MAP_WMS_HEIGHT;
      const outCtx = out.getContext('2d');
      if (!outCtx) {
        return null;
      }
      outCtx.drawImage(olCanvas, 0, 0, PDF_MAP_WMS_WIDTH, PDF_MAP_WMS_HEIGHT);
      return out;
    } catch (err) {
      console.warn('[PISAC] Error renderizando superposición vectorial para el PDF:', err);
      return null;
    } finally {
      if (vectorMap) {
        vectorMap.setTarget(null);
      }
      vectorSource.clear();
      host.remove();
    }
  }

  private async ensureFeatureIconsLoaded(features: Feature[], resolution: number): Promise<void> {
    const pendingLoads: Promise<void>[] = [];
    for (const feature of features) {
      const styleOrFn = feature.getStyle();
      const rawStyles = typeof styleOrFn === 'function'
        ? styleOrFn(feature, resolution)
        : styleOrFn;
      const styles = Array.isArray(rawStyles) ? rawStyles : (rawStyles ? [rawStyles] : []);
      for (const style of styles) {
        const imgStyle: any = style?.getImage?.();
        if (!imgStyle || typeof imgStyle.getImageState !== 'function') {
          continue;
        }
        if (typeof imgStyle.getImage === 'function') {
          imgStyle.getImage(PDF_MAP_PIXEL_RATIO);
        }
        if (imgStyle.getImageState() === 0 && typeof imgStyle.load === 'function') {
          imgStyle.load();
        }
        if (imgStyle.getImageState() === 1 && typeof imgStyle.listenImageChange === 'function') {
          pendingLoads.push(new Promise<void>(resolve => {
            let settled = false;
            const onStateChange = () => {
              if (!settled && imgStyle.getImageState() >= 2) {
                settled = true;
                imgStyle.unlistenImageChange?.(onStateChange);
                resolve();
              }
            };
            imgStyle.listenImageChange(onStateChange);
            setTimeout(() => {
              if (!settled) {
                settled = true;
                imgStyle.unlistenImageChange?.(onStateChange);
                resolve();
              }
            }, 1000);
          }));
        }
      }
    }
    if (pendingLoads.length > 0) {
      await Promise.all(pendingLoads);
    }
  }

  /**
   * Resuelve cuando OpenLayers termina de dibujar todas las capas (evento 'rendercomplete') y el mapa base
   * (MapLibre, que carga sus teselas por su cuenta) queda en reposo, o al vencer el tiempo.
   */
  private waitForMapRender(olMap: Map): Promise<void> {
    const olRendered = new Promise<void>(resolve => {
      olMap.once('rendercomplete', () => resolve());
      olMap.render();
    });
    const basemapsIdle = olMap.getLayers().getArray()
      .filter(layer => typeof (layer as any).waitForIdle === 'function')
      .map(layer => (layer as any).waitForIdle() as Promise<void>);
    const timeout = new Promise<void>(resolve => setTimeout(resolve, PDF_MAP_RENDER_TIMEOUT));
    return Promise.race([Promise.all([olRendered, ...basemapsIdle]).then(() => undefined), timeout])
      // un cuadro más para que OpenLayers vuelva a componer el fondo ya cargado
      .then(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  }

  private createPdf(htmlContent: string, pdfName: string, linkUrl?: string, isSingleItemModal = false): void {
    const safePdfName = this.ensureSanitizedPdfFilename(pdfName);
    const isEn = this.translate?.currentLang === 'en';
    const defaultStyles = {
      h1: {
        fontSize: 12,
        bold: false
      },
      h2: {
        fontSize: 11,
        bold: false
      },
      li: {
        marginBottom: 2.5
      },
      'infosource-detail-label': {
        bold: true
      }
    };
    const pdfmakeOptions = {
      tableAutoSize: false,
      defaultStyles,
      removeExtraBlanks: true
    };
    const pdfMakeContent = htmlToPdfmake(htmlContent, pdfmakeOptions);
    const docDefinition = {
      pageSize: 'A4',
      pageOrientation: 'portrait',
      content: pdfMakeContent,
      footer: (currentPage: number, pageCount: number): Object => {
        const platformLine = isEn
          ? 'PISAC - Aquatic Safety Information Platform (SHOMAR Venezuela)'
          : 'PISAC - Plataforma de Información de Seguridad Acuática (SHOMAR Venezuela)';
        const generatedDateTime = this.buildGeneratedDateTime();
        const genPrefix = isEn ? 'Generated on ' : 'Generado el ';
        const pageSuffix = pageCount > 1 ? `  ·  ${currentPage}/${pageCount}` : '';

        const stackItems: Object[] = [
          {
            canvas: [
              {
                type: 'line',
                x1: 0,
                y1: 0,
                x2: 519,
                y2: 0,
                lineWidth: 0.5,
                lineColor: PDF_FOOTER_LINE_HEX
              }
            ],
            margin: [0, 0, 0, 4]
          }
        ];

        if (linkUrl && currentPage === 1) {
          stackItems.push({ text: `${linkUrl}`, style: 'footer', margin: [0, 0, 0, 1] });
        }
        stackItems.push({
          text: `${platformLine}\n${genPrefix}${generatedDateTime}${pageSuffix}`,
          style: 'footer'
        });

        return {
          margin: [38, 4, 38, 0],
          stack: stackItems
        };
      },
      pageMargins: [38, 24, 38, 58],
      styles: {
        footer: {
          alignment: 'center',
          fontSize: 8.5,
          color: PDF_FOOTER_MUTED_HEX,
          lineHeight: 1.15
        },
        'map-carto': {
          marginBottom: 10
        },
        qrCode: {
          alignment: 'right'
        },
        'infosource-detail-label': {
          bold: true
        }
      },
      pageBreakBefore: (currentNode) => {
        if (isSingleItemModal) {
          return false;
        }
        return currentNode.pageNumbers.length > 1 && currentNode.startPosition && currentNode.startPosition.verticalRatio > 0.4;
      }
    };
    this.pdfMake.createPdf(docDefinition, PDF_TABLE_LAYOUTS).download(safePdfName);
  }

  private convertWarningToTableWarning(warning: Warning): TableWarning {
    return {
      id: warning.id,
      nameOfSeries: warning.nameOfSeries,
      warningNumber: warning.warningNumber,
      year: warning.year,
      generalAreas: warning.generalAreas,
      localities: warning.localities,
      warningTypeDetails: warning.globalWarningType,
      warningHazardTypeGeneral: warning.warningHazardTypeGeneral,
      publicationTime: warning.publicationTime,
      featureParts: warning.featureParts,
      cancellationDate: warning.cancellationDate,
      cancelledWarnings: warning.cancelledWarnings,
      status: warning.status
    };
  }

  private resolveWarningStatusDisplay(status?: string): { text: string; color: string } {
    const isEn = this.translate?.currentLang === 'en';
    const upper = (status ?? 'PUBLISHED').toUpperCase();
    if (upper === 'CANCELLED') {
      return { text: isEn ? 'Cancelled' : 'Cancelado', color: PDF_CANCELLED_HEX };
    }
    if (upper === 'PUBLISHED') {
      return { text: isEn ? 'In force' : 'En vigencia', color: PDF_IN_FORCE_HEX };
    }
    return {
      text: this.translate.instant('enum.warning-status.' + upper.toLowerCase()),
      color: PDF_PENDING_HEX
    };
  }

  private buildWarningHtml(warning: TableWarning, isDetailsWarningTable = false): string {
    const isEn = this.translate?.currentLang === 'en';
    const isCancelled = (warning?.status ?? '').toUpperCase() === 'CANCELLED';
    const formattedNum = this.escapeHtml(this.formatWarningNumberPipe.transform(warning));
    const formattedArea = this.escapeHtml(this.formatWarningTitlePipe.transform(warning));
    const formattedCategory = this.escapeHtml(translatedTypeDetails(this.translate, warning.warningHazardTypeGeneral));

    const metadataLines: string[] = [
      this.buildLabeledParagraphHtml(this.translate.instant('detail.number'), formattedNum, true)
    ];
    if (formattedArea) {
      metadataLines.push(this.buildLabeledParagraphHtml(this.translate.instant('detail.general-area'), formattedArea));
    }
    if (formattedCategory) {
      metadataLines.push(this.buildLabeledParagraphHtml(this.translate.instant('detail.general-category'), formattedCategory));
    }
    if (warning.cancelledWarnings?.length) {
      const refs = warning.cancelledWarnings
        .map(w => this.formatWarningNumberPipe.transform(w))
        .filter(Boolean)
        .join(', ');
      if (refs) {
        const cancelRefLabel = isEn ? 'Cancels warnings' : 'Cancela advertencias';
        metadataLines.push(this.buildLabeledParagraphHtml(cancelRefLabel, this.escapeHtml(refs)));
      }
    }
    if (warning.cancellationDate) {
      const cancelDateLabel = isCancelled
        ? (isEn ? 'Cancelled on' : 'Cancelado el')
        : (isEn ? 'Scheduled cancellation' : 'Cancelación programada');
      metadataLines.push(this.buildLabeledParagraphHtml(cancelDateLabel, this.escapeHtml(this.formatUtcDateTime(warning.cancellationDate))));
    }

    let metadataBlockHtml = metadataLines.join('');
    if (isDetailsWarningTable) {
      const currentSharedLinkUrl = getSharedLinkUrl(warning.id, window.location.href);
      const imageQrcode = QrCodeService.getImageQrcode(currentSharedLinkUrl, 75);
      const tableProps = JSON.stringify({ widths: ['*', 60], layout: PDF_HEADER_TABLE_LAYOUT, margin: [0, 0, 0, 2] });
      metadataBlockHtml = `<table data-pdfmake='${tableProps}'>
                            <tr>
                              <td style="border: none;">${metadataBlockHtml}</td>
                              <td style="border: none;" class="qrCode"><p data-pdfmake='{"alignment": "right", "margin": [0, 0, 0, 0]}'>${imageQrcode}</p></td>
                            </tr>
                          </table>`;
    }

    const detailsHeadingLabel = isEn ? 'Details' : 'Detalles';
    const statusDisplay = this.resolveWarningStatusDisplay(warning.status);
    const stateLabel = this.escapeHtml(this.translate.instant('detail.state'));
    const stateParagraph = `<p data-pdfmake='{"fontSize": 9.5, "margin": [0, 6, 0, 2]}'><span data-pdfmake='{"bold": true}'>${stateLabel} : </span><span data-pdfmake='{"bold": true, "color": "${statusDisplay.color}"}'>${this.escapeHtml(statusDisplay.text)}</span></p>`;
    const publishedParagraph = warning.publicationTime
      ? this.buildLabeledParagraphHtml(isEn ? 'Published' : 'Publicado', this.escapeHtml(this.formatUtcDateTime(warning.publicationTime)))
      : '';

    return `<div>
              ${metadataBlockHtml}
              <p data-pdfmake='{"fontSize": 10, "bold": true, "margin": [0, 6, 0, 4]}'>${detailsHeadingLabel} :</p>
              ${this.buildWarningDetailsFeaturePartHtml(warning.featureParts)}
              ${stateParagraph}
              ${publishedParagraph}
            </div>`;
  }

  private buildSurveyHtml(survey: SurveyDetails): string {
    return `<div>
              ${this.buildLabeledParagraphHtml(this.translate.instant('detail.number'), this.escapeHtml(survey?.nameAndLocation ?? ''), true)}
            </div>`;
  }

  private buildInfosourceHtml(infosource: InfosourceWithParts, infosourceNumberHtml: string): string {
    const infosourceObjectHtml = !infosource.object || isEmpty(infosource.object)
      ? ''
      : this.buildInfosourceObjectHtml(infosource, infosource.timezone);
    const infosourceObject = !infosourceObjectHtml
      ? ''
      : `<p data-pdfmake='{"fontSize": 10, "bold": true, "margin": [0, 6, 0, 4]}'>${this.escapeHtml(this.translate.instant('object.title'))} :</p>${infosourceObjectHtml}`;

    const featureDetailsHtml = !infosource.featureParts?.length
      ? ''
      : this.buildInfosourceDetailsFeaturePartHtml(infosource.featureParts, infosource.timezone, infosource.nature === InfosourceNature.GEOREGULATION);
    const featureDetails = !featureDetailsHtml
      ? ''
      : `<p data-pdfmake='{"fontSize": 10, "bold": true, "margin": [0, 6, 0, 4]}'>${this.escapeHtml(this.translate.instant('detail.title'))} :</p>${featureDetailsHtml}`;

    const reportedBy = this.buildInfosourceReporterHtml(infosource);
    const creationDate = !infosource.creationDate
      ? ''
      : this.buildLabeledParagraphHtml(this.translate.instant('infosource.details.creationDate'), this.escapeHtml(this.formatUtcDateTime(infosource.creationDate)));
    const lastUpdate = !infosource.lastUpdate
      ? ''
      : this.buildLabeledParagraphHtml(this.translate.instant('infosource.details.lastUpdate'), this.escapeHtml(this.formatUtcDateTime(infosource.lastUpdate)));
    const validationTime = !infosource.validationTime
      ? ''
      : this.buildLabeledParagraphHtml(this.translate.instant('infosource.details.status-sent'), this.escapeHtml(this.formatUtcDateTime(infosource.validationTime)));

    return `<div>
              ${infosourceNumberHtml}
              ${reportedBy}
              ${this.buildLabeledParagraphHtml(this.translate.instant('infosource.details.nature'), this.escapeHtml(this.translate.instant(this.getInfosourceNature(infosource))))}
              ${infosourceObject}
              ${featureDetails}
              ${this.buildLabeledParagraphHtml(this.translate.instant('detail.state'), this.escapeHtml(this.translate.instant(this.getStatus(infosource.status))))}
              ${creationDate}
              ${lastUpdate}
              ${validationTime}
            </div>`;
  }

  private formatInfosourceCorrelativeNumber(rawNumber: string): string {
    if (!rawNumber) {
      return '';
    }
    const legacyMatch = rawNumber.match(/^.+[_].*-(\d+)-(\d{4})$/);
    if (legacyMatch) {
      return `REP-${legacyMatch[1].padStart(4, '0')}-${legacyMatch[2]}`;
    }
    return rawNumber;
  }

  private buildInfosourceReporterHtml(infosource: InfosourceWithParts): string {
    const fullName = [infosource?.issuingUserFirstname, infosource?.issuingUserLastname]
      .filter(Boolean)
      .join(' ')
      .trim();
    const serviceName = infosource?.issuingServiceName?.trim();
    let reporterText = '';
    if (fullName && serviceName) {
      reporterText = `${fullName} (${serviceName})`;
    } else if (fullName) {
      reporterText = fullName;
    } else if (serviceName) {
      reporterText = serviceName;
    }
    if (!reporterText) {
      return '';
    }
    const reportedByLabel = this.translate.currentLang === 'en' ? 'Reported by' : 'Reportado por';
    return this.buildLabeledParagraphHtml(reportedByLabel, this.escapeHtml(reporterText));
  }

  private formatMercatorCoordToDms(coord: number[]): string {
    if (!coord || coord.length < 2) {
      return '';
    }
    const lonLat = (Math.abs(coord[0]) > 180 || Math.abs(coord[1]) > 90)
      ? toLonLat([coord[0], coord[1]])
      : [coord[0], coord[1]];
    const lat = `${decimalToDegMin(lonLat[1], 'DD-MM.mm', 2, 2)}${lonLat[1] >= 0 ? 'N' : 'S'}`;
    const lon = `${decimalToDegMin(lonLat[0], 'DD-MM.mm', 2, 3)}${lonLat[0] >= 0 ? 'E' : 'W'}`;
    return `${lat}\u00A0${lon}`;
  }

  private buildInfosourceCoordinatesHtml(featurePart: InfosourcePart): string {
    if (!featurePart?.localisation?.length) {
      return '';
    }
    const isEn = this.translate.currentLang === 'en';
    const coordItems: string[] = [];

    for (const feature of featurePart.localisation) {
      const geom = feature?.getGeometry?.();
      if (!geom) {
        continue;
      }
      const geomType = geom.getType();
      if (geomType === 'Point') {
        const flat = (geom as any).getFlatCoordinates?.() || (geom as any).getCoordinates?.();
        const dms = this.formatMercatorCoordToDms(flat);
        if (dms) {
          coordItems.push(dms);
        }
      } else if (geomType === 'LineString') {
        const coords: number[][] = (geom as any).getCoordinates?.() || [];
        const formatted = coords.map(c => this.formatMercatorCoordToDms(c)).filter(Boolean);
        if (formatted.length) {
          coordItems.push(formatted.join(' - '));
        }
      } else if (geomType === 'Circle') {
        const center = (geom as any).getCenter?.();
        const dms = this.formatMercatorCoordToDms(center);
        if (dms) {
          coordItems.push(dms);
        }
      } else if (geomType === 'Polygon') {
        const rings: number[][][] = (geom as any).getCoordinates?.() || [];
        const outerRing = rings[0] || [];
        const vertices = outerRing.length > 1 ? outerRing.slice(0, -1) : outerRing;
        if (vertices.length > 0 && vertices.length <= 10) {
          const formatted = vertices.map(c => this.formatMercatorCoordToDms(c)).filter(Boolean);
          if (formatted.length) {
            coordItems.push(formatted.join(', '));
          }
        } else if (vertices.length > 10) {
          const extent = geom.getExtent?.();
          if (extent && extent.length === 4) {
            const center = [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2];
            const dms = this.formatMercatorCoordToDms(center);
            if (dms) {
              coordItems.push(`${isEn ? 'Center' : 'Centro'}: ${dms}`);
            }
          }
        }
      } else {
        const extent = geom.getExtent?.();
        if (extent && extent.length === 4) {
          const center = [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2];
          const dms = this.formatMercatorCoordToDms(center);
          if (dms) {
            coordItems.push(dms);
          }
        }
      }
    }

    if (!coordItems.length) {
      return '';
    }
    const label = isEn ? 'Coordinates' : 'Coordenadas';
    return `<div><span class="infosource-detail-label" style="font-weight: bold;">${label} :</span> ${coordItems.join(' ; ')}</div>`;
  }

  getInfosourceNature(infosource: InfosourceWithParts): string {
    return TRANSLATIONS_LIST_INFOSOURCE_NATURE.find(type => type.key === infosource.nature).value;
  }

  getStatus(infosourceStatusKey: string): string {
    return getI18nValue(TRANSLATIONS_LIST_INFOSOURCE_STATUS, infosourceStatusKey);
  }

  getInfosourceUserName(infosource: InfosourceWithParts): string {
    return `(${infosource.issuingUserFirstname} ${infosource.issuingUserLastname})`;
  }

  private getWarningListPdfHeader(title: string[] | Object[]): string {
    if (!Array.isArray(title) || !title.length) {
      return '';
    }
    const [mainTitle, ...subtitles] = title;
    let header = this.buildHeadingHtml(String(mainTitle ?? ''));
    subtitles.forEach(item => {
      header += `<p data-pdfmake='{"fontSize": 9.5, "color": "${PDF_FOOTER_MUTED_HEX}", "margin": [0, 0, 0, 4]}'>${this.escapeHtml(String(item ?? ''))}</p>`;
    });
    return header;
  }

  private buildWarningDetailsFeaturePartHtml(featureParts: WarningFeaturePart[]): string {
    const parts = featureParts ?? [];
    const total = parts.length;
    return parts.reduce((acc, featurePart, idx) => {
      acc += this.buildFeaturePartHtml(featurePart, total > 1 ? idx + 1 : 0);
      return acc;
    }, '');
  }

  private buildInfosourceDetailsFeaturePartHtml(featureParts: InfosourcePart[], timezone: string, isNatureGeoregulation: boolean): string {
    return (featureParts ?? []).reduce((acc, featurePart) => {
      const partHtml = this.buildInfosourceFeaturePartHtml(featurePart, timezone, isNatureGeoregulation);
      if (partHtml) {
        acc += partHtml;
      }
      return acc;
    }, '');
  }

  private addDateRanges(dateRanges: Array<DateRange>): string {
    if (!dateRanges?.length) { return ''; }
    const isEn = this.translate?.currentLang === 'en';
    const label = isEn ? 'Validity period' : 'Período de validez';
    const formatted = dateRanges.map(dr => this.formatDateRangePipe.transform(dr)).filter(Boolean).join(' ; ');
    if (!formatted) { return ''; }
    return `<p data-pdfmake='{"fontSize": 9, "margin": [0, 2, 0, 0]}'><span data-pdfmake='{"bold": true}'>${label} : </span>${this.escapeHtml(formatted)}</p>`;
  }

  private hasCoordinatesInText(text: string): boolean {
    if (!text) {
      return false;
    }
    // S-53 (DD-MM.mmN / DDD-MM.mmW) o grados con símbolo °/º (DMS, DM, DD)
    const s53CoordRegex = /\b\d{1,3}-\d{1,2}(?:[.,]\d+)?\s*[NSEWO]\b/i;
    const degCoordRegex = /\b\d{1,3}(?:[.,]\d+)?\s*[°º˚]\s*(?:\d{1,2}(?:[.,]\d+)?\s*['′’´]\s*(?:\d{1,2}(?:[.,]\d+)?\s*(?:"|″|”|“|'')\s*)?)?[NSEWO]\b/i;
    return s53CoordRegex.test(text) || degCoordRegex.test(text);
  }

  private static readonly SINGLE_COORD_SOURCE =
    '(?:\\d{1,3}-\\d{1,2}(?:[.,]\\d+)?\\s*[NSEWO]'
    + '|\\d{1,3}(?:[.,]\\d+)?\\s*[°º˚]\\s*(?:\\d{1,2}(?:[.,]\\d+)?\\s*[\'′’´]\\s*(?:\\d{1,2}(?:[.,]\\d+)?\\s*(?:"|″|”|“|\'\')\\s*)?)?[NSEWO])';

  private static readonly COORD_ONLY_LINE_REGEX = new RegExp(
    '^\\s*(?:(?:[-*•]|[A-Za-z0-9]{1,3}[.)])\\s+)?'
    + ExportPdfService.SINGLE_COORD_SOURCE
    + '(?:(?:\\s*(?:[-–—,;/:&]|y|and)\\s*|\\s+)' + ExportPdfService.SINGLE_COORD_SOURCE + ')+'
    + '(?:[\\s,]*(?:\\(\\s*(?:datum\\s*)?(?:wgs|gws|gs)[\\s-]*84(?:\\s*datum)?\\s*\\)|(?:datum\\s*)?(?:wgs|gws|gs)[\\s-]*84(?:\\s*datum)?))?'
    + '\\s*[.,;]?\\s*$',
    'i'
  );

  private static readonly LAT_LON_PAIR_REGEX = new RegExp(
    '(' + ExportPdfService.SINGLE_COORD_SOURCE.replace(/\[NSEWO\]/g, '[NS]') + ')'
    + '[ \\t]+'
    + '(' + ExportPdfService.SINGLE_COORD_SOURCE.replace(/\[NSEWO\]/g, '[EWO]') + ')',
    'gi'
  );

  /** Línea que inicia con la cláusula introductoria insertada por el botón «Geometrías» / «Zonas afectadas». */
  private static readonly GEOM_INTRO_LINE_REGEX = new RegExp(
    '^\\s*(?:'
    + '(?:[áa]rea(?:\\s+afectada)?\\s+(?:delimitada\\s+por|dentro\\s+de\\s+un\\s+radio\\s+de))'
    + '|(?:l[íi]nea(?:\\s+afectada)?\\s+que\\s+une)'
    + '|(?:en\\s+(?:la\\s+)?posici[óo]n\\b)'
    + '|(?:(?:affected\\s+)?area\\s+(?:bounded\\s+by|within\\s+(?:a\\s+radius\\s+of|\\d)))'
    + '|(?:(?:affected\\s+)?line\\s+joining)'
    + '|(?:(?:in|at)\\s+position\\b)'
    + ')',
    'i'
  );

  private static readonly TRAILING_CONNECTOR_REGEX =
    /\b(?:en|el|la|los|las|del|al|por|de|con|sobre|hacia|entre|in|the|at|within|of|by|to|on|into|and|y)\s*$/i;

  private static readonly LEADING_PREPOSITION_REGEX = /^(?:en|in|at)\b/i;

  /**
   * PISAC: exclusivamente para el PDF, une la cláusula introductoria de geometría (ej. «área delimitada por:»)
   * con la oración previa si esta quedó abierta sin punto final, y compacta bloques consecutivos de líneas
   * de coordenadas en flujo continuo separado por comas con espacio duro (\u00A0) dentro de cada par LAT LON.
   */
  private compactCoordinateLinesForPdf(text: string): string {
    if (!text) {
      return '';
    }
    const rawLines = text.split(/\r?\n/);
    const outLines: string[] = [];
    let coordBuffer: string[] = [];

    const flushCoordBuffer = () => {
      if (!coordBuffer.length) {
        return;
      }
      const normalized = coordBuffer.map((line, idx) => {
        const isLast = idx === coordBuffer.length - 1;
        let cleaned = line.trim().replace(/[ \t]{2,}/g, ' ');
        cleaned = isLast
          ? cleaned.replace(/[,;]+\s*$/, '')
          : cleaned.replace(/[.,;]+\s*$/, '');
        return cleaned.replace(ExportPdfService.LAT_LON_PAIR_REGEX, '$1\u00A0$2');
      });
      const joined = normalized.join(', ');
      if (outLines.length > 0 && /:\s*$/.test(outLines[outLines.length - 1])) {
        outLines[outLines.length - 1] = `${outLines[outLines.length - 1].trimEnd()} ${joined}`;
      } else {
        outLines.push(joined);
      }
      coordBuffer = [];
    };

    for (const line of rawLines) {
      if (ExportPdfService.COORD_ONLY_LINE_REGEX.test(line)) {
        coordBuffer.push(line);
      } else {
        flushCoordBuffer();
        const protectedLine = line.replace(ExportPdfService.LAT_LON_PAIR_REGEX, '$1\u00A0$2');
        const trimmedCurr = protectedLine.trim();
        const prevLine = outLines.length > 0 ? outLines[outLines.length - 1] : '';
        const prevTrimmed = prevLine.trim();

        if (
          prevTrimmed.length > 0 &&
          !/[.!?;:]\s*$/.test(prevTrimmed) &&
          ExportPdfService.GEOM_INTRO_LINE_REGEX.test(trimmedCurr)
        ) {
          if (/,\s*$/.test(prevTrimmed)) {
            const lowered = trimmedCurr.charAt(0).toLowerCase() + trimmedCurr.slice(1);
            outLines[outLines.length - 1] = `${prevTrimmed} ${lowered}`;
          } else if (
            ExportPdfService.TRAILING_CONNECTOR_REGEX.test(prevTrimmed) ||
            ExportPdfService.LEADING_PREPOSITION_REGEX.test(trimmedCurr)
          ) {
            const lowered = trimmedCurr.charAt(0).toLowerCase() + trimmedCurr.slice(1);
            outLines[outLines.length - 1] = `${prevTrimmed} ${lowered}`;
          } else {
            const lowered = trimmedCurr.charAt(0).toLowerCase() + trimmedCurr.slice(1);
            outLines[outLines.length - 1] = `${prevTrimmed}, ${lowered}`;
          }
        } else {
          outLines.push(protectedLine);
        }
      }
    }
    flushCoordBuffer();

    return outLines.join('\n');
  }

  private buildWarningCoordinatesHtml(featurePart: WarningFeaturePart): string {
    if (!featurePart?.geometries?.length) {
      return '';
    }
    const isEn = this.translate.currentLang === 'en';
    const blocks: string[] = [];

    for (const feature of featurePart.geometries) {
      const geom = (feature as any)?.getGeometry?.();
      if (!geom) {
        continue;
      }
      const geomType = geom.getType();
      if (geomType === 'Point') {
        const flat = (geom as any).getFlatCoordinates?.() || (geom as any).getCoordinates?.();
        const dms = this.formatMercatorCoordToDms(flat);
        if (dms) {
          blocks.push(`${isEn ? 'in position ' : 'en posición '}${dms}`);
        }
      } else if (geomType === 'Polygon') {
        const rings: number[][][] = (geom as any).getCoordinates?.() || [];
        const outerRing = rings[0] || [];
        const vertices = outerRing.length > 3 ? outerRing.slice(0, -1) : outerRing;
        const formatted = vertices.map(c => this.formatMercatorCoordToDms(c)).filter(Boolean);
        if (formatted.length) {
          blocks.push(`${isEn ? 'area bounded by:' : 'área delimitada por:'} ${formatted.join(', ')}`);
        }
      } else if (geomType === 'LineString') {
        const coords: number[][] = (geom as any).getCoordinates?.() || [];
        const formatted = coords.map(c => this.formatMercatorCoordToDms(c)).filter(Boolean);
        if (formatted.length) {
          blocks.push(`${isEn ? 'line joining:' : 'línea que une:'} ${formatted.join(', ')}`);
        }
      } else if (geomType === 'Circle') {
        const center = (geom as any).getCenter?.();
        const radiusMeters = (geom as any).getRadius?.();
        const dms = this.formatMercatorCoordToDms(center);
        if (dms && Number.isFinite(radiusMeters)) {
          const radiusNm = (radiusMeters / 1852).toFixed(1);
          blocks.push(isEn
            ? `area within a radius of ${radiusNm} NM of ${dms}`
            : `área dentro de un radio de ${radiusNm} MN de ${dms}`);
        } else if (dms) {
          blocks.push(`${isEn ? 'in position ' : 'en posición '}${dms}`);
        }
      }
    }

    if (!blocks.length) {
      return '';
    }
    const coordLabel = isEn ? 'Coordinates (WGS-84)' : 'Coordenadas (WGS-84)';
    return `<p style="white-space: pre-line;" data-pdfmake='{"fontSize": 9, "margin": [0, 2, 0, 2]}'><span data-pdfmake='{"bold": true}'>${coordLabel} : </span>${this.escapeHtml(blocks.join(' ; '))}</p>`;
  }

  private wrapInPartCardHtml(innerHtml: string): string {
    const props = JSON.stringify({ widths: ['*'], layout: PDF_PART_CARD_LAYOUT, margin: [0, 0, 0, 6] });
    return `<table class="html-feature" data-pdfmake='${props}'><tr><td style="border: none;">${innerHtml}</td></tr></table>`;
  }

  private buildFeaturePartHtml(featurePart: WarningFeaturePart, partIndex = 0): string {
    const isEn = this.translate?.currentLang === 'en';
    const partHeaderHtml = partIndex > 0
      ? `<p data-pdfmake='{"fontSize": 9, "bold": true, "color": "${PDF_NAVY_HEX}", "margin": [0, 0, 0, 3]}'>${isEn ? 'Part' : 'Parte'} ${partIndex}</p>`
      : '';
    const hazardText = featurePart.typeDetails?.length
      ? this.formatFeaturePartDetailsPipe.transform(featurePart.typeDetails)
      : '';
    const hazardLabel = isEn ? 'Hazard details' : 'Detalles del peligro';
    const hazardHtml = hazardText
      ? `<p data-pdfmake='{"fontSize": 9.5, "margin": [0, 0, 0, 3]}'><span data-pdfmake='{"bold": true}'>${hazardLabel} : </span>${this.escapeHtml(hazardText)}</p>`
      : '';

    const rawInformation = !isEmpty(featurePart.information)
      ? this.formatLocalizedTextPipe.transform(featurePart.information)
      : '';
    const formattedInformation = this.compactCoordinateLinesForPdf(rawInformation);
    const infoHtml = formattedInformation
      ? `<div style="white-space: pre-line;" data-pdfmake='{"fontSize": 9.5, "lineHeight": 1.2, "margin": [0, 0, 0, 4]}'>${formattedInformation}</div>`
      : '';
    const coordinatesHtml = !this.hasCoordinatesInText(rawInformation)
      ? this.buildWarningCoordinatesHtml(featurePart)
      : '';
    const validityHtml = this.addDateRanges(featurePart.dateRanges);

    return this.wrapInPartCardHtml(`${partHeaderHtml}${hazardHtml}${infoHtml}${coordinatesHtml}${validityHtml}`);
  }

  private buildInfosourceFeaturePartHtml(featurePart: InfosourcePart, timezone: string, isNatureGeoregulation: boolean): string {
    if (!featurePart?.object && !featurePart?.description && !featurePart?.internationalDescription && !featurePart?.localisation?.length) { return ''; }
    let features = '';
    if (featurePart?.object) {
      for (const [key, value] of Object.entries(featurePart.object)) {
        if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) {
          continue;
        }
        const details = this.infosourcePartFormatDetailsModalObjectPipe
          .transform({ key, value }, featurePart.object, isNatureGeoregulation, timezone, true)
          ?.replaceAll('class="infosource-detail-label"', 'class="infosource-detail-label" style="font-weight: bold;"');
        features += details ? `<div data-pdfmake='{"fontSize": 9.5, "margin": [0, 0, 0, 2]}'>${details}</div>` : '';
      }
    }
    features += this.buildInfosourceCoordinatesHtml(featurePart);
    if (!isNatureGeoregulation && featurePart?.description) {
      features += `<div style="white-space: pre-line;" data-pdfmake='{"fontSize": 9.5, "lineHeight": 1.2, "margin": [0, 4, 0, 0]}'>${featurePart.description}</div>`;
    }
    if (featurePart?.internationalDescription) {
      features += `<div style="white-space: pre-line;" data-pdfmake='{"fontSize": 9.5, "lineHeight": 1.2, "margin": [0, 4, 0, 0]}'>${featurePart.internationalDescription}</div>`;
    }
    if (!features) { return ''; }
    return this.wrapInPartCardHtml(features);
  }

  private buildInfosourceObjectHtml(infosource: InfosourceWithParts, timezone: string): string {
    if (!infosource?.object) { return ''; }
    let features = '';
    for (const [key, value] of Object.entries(infosource.object)) {
      if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) {
        continue;
      }
      const details = this.infosourcePartFormatDetailsModalObjectPipe
        .transform({ key, value }, infosource.object, true, timezone, true)
        ?.replaceAll('class="infosource-detail-label"', 'class="infosource-detail-label" style="font-weight: bold;"');
      features += details ? `<div data-pdfmake='{"fontSize": 9.5, "margin": [0, 0, 0, 2]}'>${details}</div>` : '';
    }
    if (!features) { return ''; }
    return this.wrapInPartCardHtml(features);
  }

  async exportWarningTableDetailsFromWarningList(warnings: TableWarning[], pdfName: string, headerTitle: string[]): Promise<void> {
    await this.loadPdfMaker();
    const logoDataUrl = await this.getLogoBase64();
    const logoHtml = this.buildPdfHeaderHtml(logoDataUrl);

    const warningsHtml = warnings.reduce((acc, warning, index) => {
      acc += `${this.buildWarningHtml(warning, true)}`;
      if (index < warnings.length - 1) {
        acc += this.buildNavyDividerHtml();
      }
      return acc;
    }, '');

    const htmlContent = `${logoHtml}${this.getWarningListPdfHeader(headerTitle)}${this.buildNavyDividerHtml()}<div>${warningsHtml}</div>`;
    this.createPdf(htmlContent, pdfName);
  }

  async exportWarningTableFromJsData(jsData: Array<Array<string>>, headers: Array<Array<string>>, pdfName: string, title: string, appliedFilters: string): Promise<void> {
    const logoDataUrl = await this.getLogoBase64();
    const pdf = new jsPDF('portrait', 'px', 'a4');
    const pageSize = pdf.internal.pageSize;
    const pageHeight = pageSize.getHeight();
    const pageWidth = pageSize.getWidth();
    const middleWidth = pageWidth / 2;
    const marginHorizontal = 10;

    // set font color to black
    pdf.setTextColor('#000000');

    // header (PISAC): logos a la izquierda y texto institucional centrado en el espacio restante.
    // El tamaño de letra se ajusta para que el nombre completo del SHN quepa en una sola línea.
    const institutionalLines = [
      'República Bolivariana de Venezuela',
      'Ministerio del Poder Popular para la Defensa',
      'Armada Bolivariana',
      'Servicio de Hidrografía, Oceanografía, Meteorología y Cartografiado Náutico'
    ];
    let textLeft = marginHorizontal;
    let headerBottom = 16;
    if (logoDataUrl) {
      const logoWidth = 135;
      const logoHeight = Math.round(logoWidth * 841 / 2420);
      pdf.addImage(logoDataUrl, 'PNG', marginHorizontal, 8, logoWidth, logoHeight);
      textLeft = marginHorizontal + logoWidth + 6;
      headerBottom = 8 + logoHeight;
    }
    const textAreaWidth = pageWidth - marginHorizontal - textLeft;
    const textCenter = textLeft + textAreaWidth / 2;
    pdf.setFont('helvetica', 'normal');
    let fontSize = 8.5;
    pdf.setFontSize(fontSize);
    const longestWidth = Math.max(...institutionalLines.map(text => pdf.getTextWidth(text)));
    if (longestWidth > textAreaWidth) {
      fontSize = Math.max(6, fontSize * textAreaWidth / longestWidth);
      pdf.setFontSize(fontSize);
    }
    // Interlineado en unidades del documento (el tamaño de letra está en pt)
    const lineStep = (pdf.getLineHeight() / pdf.internal.scaleFactor) * 1.05;
    let textY = 8 + Math.max(0, (headerBottom - 8 - lineStep * institutionalLines.length) / 2) + lineStep * 0.8;
    institutionalLines.forEach((text, index) => {
      pdf.setFont('helvetica', index === 0 ? 'bold' : 'normal');
      pdf.text(text, textCenter, textY, { align: 'center' });
      textY += lineStep;
    });
    pdf.setFont('helvetica', 'normal');
    let yPos = Math.max(headerBottom, textY) + 12;

    // title + navy divider
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(0, 43, 92);
    pdf.setFontSize(11);
    pdf.text(title, marginHorizontal, yPos);
    pdf.setDrawColor(0, 43, 92);
    pdf.setLineWidth(0.6);
    pdf.line(marginHorizontal, yPos + 3, pageWidth - marginHorizontal, yPos + 3);

    // applied filters
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.setFontSize(9.5);
    const lineHeight = pdf.getLineHeight() / pdf.internal.scaleFactor;
    const appliedFiltersSplittedText = pdf.splitTextToSize(appliedFilters, pageWidth - 35, {});
    yPos += 13;
    pdf.text(appliedFiltersSplittedText, marginHorizontal, yPos);
    pdf.setTextColor('#000000');

    const blockHeight = appliedFiltersSplittedText.length * lineHeight;
    yPos += blockHeight;

    autoTable(pdf, {
      startY: yPos,
      head: headers,
      body: jsData,
      headStyles: { fillColor: [0, 43, 92], textColor: 255 },
      useCss: false,
      pageBreak: 'auto',
      showHead: 'everyPage',
      didDrawPage: () => {
        const isEn = this.translate?.currentLang === 'en';
        const pingText = isEn
          ? 'PISAC - Aquatic Safety Information Platform (SHOMAR Venezuela)'
          : 'PISAC - Plataforma de Información de Seguridad Acuática (SHOMAR Venezuela)';
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.4);
        pdf.line(marginHorizontal, pageHeight - 36, pageWidth - marginHorizontal, pageHeight - 36);
        pdf.setTextColor(71, 85, 105);
        pdf.setFontSize(8.5);
        pdf.text(pingText, middleWidth, pageHeight - 28, { align: 'center' });

        const generatedDateTime = `${isEn ? 'Generated on ' : 'Generado el '}${this.buildGeneratedDateTime()}`;
        pdf.text(generatedDateTime, middleWidth, pageHeight - 19, { align: 'center' });
        pdf.setTextColor('#000000');
      },
      margin: {
        top: 25,
        left: marginHorizontal,
        right: marginHorizontal
      }
    });

    const totalPages = pdf.getNumberOfPages();
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      pdf.setPage(pageNumber);
      pdf.setTextColor(71, 85, 105);
      pdf.setFontSize(8.5);
      pdf.text(`${pageNumber}/${totalPages}`, middleWidth, pageHeight - 10, { align: 'center' });
    }

    this.openJsPdf(pdf, pdfName);
  }

  private openJsPdf(pdf: jsPDF, pdfName: string): void {
    pdf.save(this.ensureSanitizedPdfFilename(pdfName));
  }

  private buildWarningTablePdfTitle(serie: Serie, isDetails = false): string {
    const inForce = this.isFrLang() ? 'en vigencia' : 'in force';
    const tableContext = isDetails ? (this.isFrLang() ? 'Detalles' : 'Details') : (this.isFrLang() ? 'Lista' : 'List');
    return `${this.getSerieNameForCurrentLang(serie)} ${inForce} (${tableContext})`;
  }

  private isFrLang(): boolean {
    return this.translate.currentLang === 'es';
  }

  private buildWarningTablePdfNameFromSerie(serie: Serie): string {
    const cleanSerie = this.sanitizePdfFilenameToken(this.getSerieNameForCurrentLang(serie), 'SERIE');
    return `${cleanSerie}_${format(new Date(), 'yyyyMMdd')}.pdf`;
  }

  private getSerieNameForCurrentLang(serie: Serie): string {
    return this.isFrLang() ? serie.name : (serie.internationalName ?? serie.name);
  }

  private buildWarningTableFiltersDescription(appliedFilterValues: TableFilterValues): string {
    const serieFilter = `${this.translate.instant('filter.filter-form.serie')} ${this.getSerieNameForCurrentLang(appliedFilterValues.serie)}`;
    let filtersDescription = serieFilter;
    if (appliedFilterValues.categories?.length) {
      filtersDescription += this.buildCategoriesFilterDescription(appliedFilterValues.categories);
    }
    if (appliedFilterValues.subAreaIds?.length) {
      const filteredSubAreas = (appliedFilterValues.serie.subAreas as SubArea[]).filter(subArea => appliedFilterValues.subAreaIds.includes(subArea.id));
      filtersDescription += this.buildAreasFilterDescription(filteredSubAreas);
    }
    if (appliedFilterValues.publishDate) { filtersDescription += this.buildPublishDateFilter(appliedFilterValues.publishDate); }
    if (appliedFilterValues.period?.startDate || appliedFilterValues.period?.endDate) {
      filtersDescription += this.buildPeriodFilter(appliedFilterValues.period.startDate, appliedFilterValues.period.endDate);
    }

    return filtersDescription;
  }

  private buildCategoriesFilterDescription(categories: string[]): string {
    const categoriesFilter = categories.reduce((acc, val) => {
      acc.push(translatedTypeDetails(this.translate, val));
      return acc;
    }, []).join(', ');
    return ` - ${this.translate.instant('filter.filter-form.categories')}${categoriesFilter}`;
  }

  private buildAreasFilterDescription(areas: SubArea[]): string {
    const areasFilter = areas.reduce((acc, val) => {
      acc.push(this.isFrLang() ? val.name : val.internationalName);
      return acc;
    }, []).join(', ');
    return ` - ${this.translate.instant('filter.filter-form.sub-areas')}${areasFilter}`;
  }

  private buildPublishDateFilter(publishDate: Date): string {
    return ` - ${this.translate.instant('filter.filter-form.published-since')} ${format(publishDate, DISPLAYED_DATE_FORMAT)}`;
  }

  private buildPeriodFilter(startDate?: Date, endDate?: Date): string {
    if (!startDate && !endDate) { return ''; }
    let periodDescription = ` - ${this.translate.instant('filter.filter-form.event-period')}:`;
    if (startDate) {
      periodDescription += ` ${this.translate.instant('filter.filter-form.start')} ${format(startDate, DISPLAYED_DATE_FORMAT)}`;
    }

    if (endDate) {
      periodDescription += ` ${this.translate.instant('filter.filter-form.end')} ${format(endDate, DISPLAYED_DATE_FORMAT)}`;
    }

    return periodDescription;
  }

  private getWarningTableList(appliedFilterValues: TableFilterValues, totalRecords: number, isDetailedTable = false): Observable<ModelItemTablePage<TableWarning>> {
    return this.warningTableFacade.loadFilteredPage$({ page: 0, rows: totalRecords }, appliedFilterValues, isDetailedTable);
  }

  private buildWarningTableList(appliedFilterValues: TableFilterValues, totalRecords: number): Observable<Array<Array<string>>> {
    return this.getWarningTableList(appliedFilterValues, totalRecords, false).pipe(
      mergeMap(warningTablePage => warningTablePage.modelItems),
      reduce((acc, val) => {
        acc.push([this.formatWarningNumberPipe.transform(val), `${this.formatWarningTitlePipe.transform(val)} - ${translatedTypeDetails(this.translate, val.warningTypeDetails)}`]);
        return acc;
      }, [])
    );
  }

  private buildWarningTableDetailsList(appliedFilterValues: TableFilterValues, totalRecords: number): Observable<TableWarning[]> {
    return this.getWarningTableList(appliedFilterValues, totalRecords, true).pipe(
      map(warningTablePage => warningTablePage.modelItems)
    );
  }

  exportWarningTableDetails(appliedFilterValues: TableFilterValues, totalRecords: number): void {
    const serie = appliedFilterValues.serie;
    if (!serie) { return; }
    const formattedTitle = this.buildWarningTablePdfTitle(serie, true);
    const formattedFilterValues = this.buildWarningTableFiltersDescription(appliedFilterValues);
    const pdfName = this.buildWarningTablePdfNameFromSerie(serie);
    this.buildWarningTableDetailsList(appliedFilterValues, totalRecords).subscribe(
      tableWarnings => this.exportWarningTableDetailsFromWarningList(tableWarnings, pdfName, [formattedTitle, formattedFilterValues])
    );
  }

  exportWarningTable(appliedFilterValues: TableFilterValues, totalRecords: number, columns: Column[]): void {
    const serie = appliedFilterValues.serie;
    if (!serie) { return; }
    const formattedTitle = this.buildWarningTablePdfTitle(serie);
    const formattedFilterValues = this.buildWarningTableFiltersDescription(appliedFilterValues);
    const pdfName = this.buildWarningTablePdfNameFromSerie(serie);
    const headers = columns.reduce((acc, val) => {
      acc.push(this.translate.instant(val.translateKey));
      return acc;
    }, []);
    this.buildWarningTableList(appliedFilterValues, totalRecords).subscribe(
      jsData => this.exportWarningTableFromJsData(jsData, [headers], pdfName, formattedTitle, formattedFilterValues)
    );
  }

  getMapAsImage(cssSelectors: string, olMap: Map, mimeType = 'image/jpeg', options = { backgroundColor: 'white', quality: 0.9 }, scale = 1): string {
    const backgroundColor = options.backgroundColor;
    const mapCanvas = document.createElement('canvas');

    const size = olMap.getSize();
    const cssWidth = size && size[0] > 0 ? size[0] : 600;
    const cssHeight = size && size[1] > 0 ? size[1] : 400;
    // PISAC: `scale` > 1 genera la imagen con más píxeles (más nítida al ampliarla en el PDF)
    mapCanvas.width = Math.round(cssWidth * scale);
    mapCanvas.height = Math.round(cssHeight * scale);
    const context = mapCanvas.getContext('2d');

    const viewport = olMap.getViewport ? olMap.getViewport() : null;
    let canvases: NodeListOf<HTMLCanvasElement> = viewport
      ? viewport.querySelectorAll('.ol-layer canvas, canvas.ol-layer')
      : document.querySelectorAll(cssSelectors);
    if (!canvases || canvases.length === 0) {
      canvases = viewport ? viewport.querySelectorAll('canvas') : document.querySelectorAll(cssSelectors);
    }

    // Select all map canvas from the target olMap viewport and exclude overview map
    Array.prototype.forEach.call(
      canvases,
      (canvas: HTMLCanvasElement) => {
        // PISAC: una capa servida sin CORS «contamina» el lienzo y toDataURL fallaría, dejando el PDF sin mapa.
        // Se omite solo esa capa y el resto del mapa (fondo, cartografía y geometrías del aviso) se conserva.
        if (canvas.width > 0 && ExportPdfService.isCanvasReadable(canvas)) {
          const opacity = (canvas.parentNode as HTMLElement)?.style?.opacity || canvas.style.opacity;
          context.globalAlpha = opacity === '' ? 1 : Number(opacity);
          const transform = canvas.style.transform;
          const matrixMatch = transform ? transform.match(/^matrix\(([^\(]*)\)$/) : null;
          if (matrixMatch) {
            const matrix = matrixMatch[1].split(',').map(Number).map(v => v * scale);
            CanvasRenderingContext2D.prototype.setTransform.apply(context, matrix);
            context.drawImage(canvas, 0, 0);
          } else {
            // PISAC: una capa sin transformación (p. ej. el mapa base) tiene el tamaño del lienzo en píxeles del
            // dispositivo (más grande que el mapa con zoom de pantalla > 100 %). Antes se copiaba sin escalar y el
            // PDF salía recortado a la derecha y abajo; ahora se ajusta al tamaño visible del mapa.
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.drawImage(canvas, 0, 0, mapCanvas.width, mapCanvas.height);
          }
        }
      }
    );
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;

    const w = mapCanvas.width;
    const h = mapCanvas.height;
    let data;
    const compositeOperation = context.globalCompositeOperation;
    if (backgroundColor) {
      //get the current ImageData for the canvas.
      data = context.getImageData(0, 0, w, h);
      //store the current globalCompositeOperation
      //set to draw behind current content
      context.globalCompositeOperation = 'destination-over';
      //set background color
      context.fillStyle = backgroundColor;
      //draw background / rect on entire canvas
      context.fillRect(0, 0, w, h);
    }

    //get the image data from the canvas
    const imageData = mapCanvas.toDataURL(mimeType, options.quality);
    if (backgroundColor) {
      //clear the canvas
      context.clearRect(0, 0, w, h);
      //restore it with original / cached ImageData
      context.putImageData(data, 0, 0);
      //reset the globalCompositeOperation to what it was
      context.globalCompositeOperation = compositeOperation;
    }

    //return the Base64 encoded data url string
    return imageData;
  }

  /** PISAC: true si el contenido del lienzo se puede leer (no está contaminado por una imagen sin CORS). */
  private static isCanvasReadable(canvas: HTMLCanvasElement): boolean {
    try {
      const probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      const probeContext = probe.getContext('2d');
      probeContext.drawImage(canvas, 0, 0, 1, 1);
      probeContext.getImageData(0, 0, 1, 1);
      return true;
    } catch {
      console.warn('[PISAC] Capa del mapa omitida en el PDF: su origen no permite capturarla (CORS)');
      return false;
    }
  }
}
