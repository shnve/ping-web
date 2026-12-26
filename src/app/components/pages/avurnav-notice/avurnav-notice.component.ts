import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '@app/auth/auth.service';
import { Localize, OnChangeLang } from '@app/core/localize';
import { WarningModalComponent } from '@app/shared/components/warning-modal/warning-modal.component';
import { PageInfo } from '@app/shared/models/paginated-table-view.model';
import { checkIfDeviceIsMobile, isLocalLangSelected, translatedTypeDetails } from '@app/shared/ui-utils';
import { DisclaimerService } from '@app/states/disclaimer.service';
import { NotificationState } from '@app/states/notification.state';
import { StaticSectionApi } from '@app/static-section/api/static-section.api';
import { StaticSection } from '@app/static-section/models/static-section.model';
import { TranslateService } from '@ngx-translate/core';
import { ChipValue } from '@shared/components/filter-banner/filter-banner.component';
import { MapComponent } from '@sig/components/map/map.component';
import { getSelectedSubAreaExtent } from '@sig/utils/geometry';
import { format } from 'date-fns';
import { DeviceDetectorService } from 'ngx-device-detector';
import Feature from 'ol/Feature';
import { createEmpty, extend, Extent, isEmpty } from 'ol/extent';
import { Observable, Subscription } from 'rxjs';
import { catchError, shareReplay, take, tap } from 'rxjs/operators';
import { WarningApi } from '../../../api/warning.api';
import { AlertMessageService } from '../../../core/alert-message.service';
import { AreasFacade } from '../../../facades/areas.facade';
import { MapWarningsFacade } from '../../../facades/map-warnings.facade';
import { SeriesFacade } from '../../../facades/series.facade';
import { WarningTableFacade } from '../../../facades/warnings-table.facade';
import Area from '../../../models/area.model';
import { Serie } from '../../../models/serie.model';
import {
  MapFilterValues, TableFilterValues,
  defaultValuesMapFilter, defaultValuesTableFilter
} from '../../../models/warning-filters.model';
import { JsonWarning, MainWarningPart, MapWarning, TableWarning } from '../../../models/warning.model';
import { TableState } from '../../../states/table.state';
import { ModelItemFilterState } from '../../../states/warning-filter.state';

export enum VisualizationMode {
  MAP = 'map',
  TABLE = 'table'
}

@Localize()
@Component({
  selector: 'app-avurnav-notice',
  styleUrls: ['./avurnav-notice.component.scss'],
  templateUrl: './avurnav-notice.component.html',
  providers: [
    { provide: ModelItemFilterState },
    { provide: WarningTableFacade, deps: [WarningApi] },
    { provide: TableState }
  ]
})
export class AvurnavNoticeComponent implements OnInit, OnDestroy, OnChangeLang {
  @ViewChild('modal', { static: false }) modal: WarningModalComponent;
  @ViewChild('map', { static: false }) map: MapComponent;
  /** Aviso abierto en el panel de detalle (resaltado en la lista del mapa). */
  selectedWarningId: string;
  visualisationMode: VisualizationMode = VisualizationMode.MAP;
  mapWarnings$: Observable<MapWarning[]>;
  tableWarnings: TableWarning[] | JsonWarning[];
  totalWarnings = 0;
  tableLoading = true;
  private readonly subscriptions: Subscription;
  public readonly mapFilterState: ModelItemFilterState<MapFilterValues>;
  public readonly tableFilterState: ModelItemFilterState<TableFilterValues>;
  warnings: Partial<MainWarningPart>[];
  selectedArea$: Observable<Area>;
  selectedAreaExtent: Extent;
  series: Serie[];
  showModal = false;
  isDetailedTable = false;
  displayMapDisclaimer: boolean;
  displayTableDisclaimer: boolean;
  displayDeviceOrientationModeDisclaimer = false;
  mapDisclaimerContent: string;
  currentMapDisclaimerId: string;
  isRendering = true;

  private staticSectionDisclaimer: StaticSection;
  /**
   * Aviso que llegó por enlace directo (/avurnav-notice/:warningId, p. ej. desde el correo de notificación) o por
   * notificación en la aplicación, pendiente de centrar en el mapa cuando lleguen los avisos del mapa.
   */
  private pendingFocusWarningId: string | null = null;
  /** Últimos avisos recibidos para el mapa (los mismos que muestran el mapa y la lista lateral). */
  private lastMapWarnings: MapWarning[] = [];
  /**
   * Espera antes de centrar en el aviso del enlace: el mapa aplica la extensión de la zona con 500 ms de retraso y
   * 1 s de animación (MapComponent.fitToGivenExtent); si se centra antes, esa animación lo deshace.
   */
  private static readonly DEEP_LINK_FOCUS_DELAY_MS = 1200;

  constructor(private readonly mapWarningsFacade: MapWarningsFacade,
    private readonly alertMessages: AlertMessageService,
    private readonly warningTableFacade: WarningTableFacade,
    private readonly tableState: TableState,
    private readonly areasFacade: AreasFacade,
    private readonly seriesFacade: SeriesFacade,
    private readonly route: ActivatedRoute,
    private readonly translate: TranslateService,
    private readonly disclaimerService: DisclaimerService,
    private readonly notificationState: NotificationState,
    private readonly deviceDetectorService: DeviceDetectorService,
    private readonly authService: AuthService,
    private readonly staticSectionApi: StaticSectionApi
  ) {
    this.mapFilterState = new ModelItemFilterState<MapFilterValues>();
    this.tableFilterState = new ModelItemFilterState<TableFilterValues>();

    // Initialize filters with defaultValues
    this.mapFilterState.initFilter(defaultValuesMapFilter);
    this.tableFilterState.initFilter(defaultValuesTableFilter);
    this.subscriptions = this.mapFilterState.getValues$().subscribe(this.loadMapWarnings.bind(this));
    this.subscriptions.add(this.tableFilterState.getValues$().subscribe(this.tableFilterChange.bind(this)));
    this.displayDeviceOrientationModeDisclaimer = checkIfDeviceIsMobile(this.deviceDetectorService) && this.disclaimerService.showDisplayDeviceOrientationModeDisclaimer();

    this.showGlobalDisclaimerOnMap();
    this.selectedArea$ = this.areasFacade.getSelectedArea$();
    this.subscriptions.add(this.selectedArea$.pipe(
      tap(area => this.displayTableDisclaimer = !!this.getTableDisclaimerContent(area)?.length && this.disclaimerService.showDisplayTableDisclaimerForArea(area.id))
    ).subscribe(this.onSelectArea.bind(this)));

    this.subscriptions.add(
      this.notificationState.getNotificationObjectId$().subscribe((warningId: string) => {
        this.displayWarningModal([{ id: warningId }]);
        this.requestFocusOnWarning(warningId);
      })
    );

    this.staticSectionApi.findOneByKey$('home-page-global-disclaimer-warning')
      .pipe(take(1))
      .subscribe((staticSection: StaticSection) => {
        this.staticSectionDisclaimer = staticSection;
        this.loadMapGlobalDisclaimerContent();
      });

    this.isRendering = false;
  }

  ngOnInit(): void {
    // Get warningId from url if there is one
    const warningId = this.route.snapshot.paramMap.get('warningId');
    if (warningId !== null) {
      this.displayWarningModal([{ id: warningId }]);
      // PISAC: además de abrir el detalle, centrar el mapa en el aviso (igual que «Ver en el mapa y detalle»)
      this.requestFocusOnWarning(warningId);
    }
  }

  /**
   * PISAC: centra el mapa en un aviso conocido solo por su id (enlace del correo o notificación). Si los avisos
   * del mapa ya están cargados se centra enseguida; si no, cuando lleguen (ver loadMapWarnings).
   */
  private requestFocusOnWarning(warningId: string): void {
    this.pendingFocusWarningId = warningId;
    this.focusPendingWarning();
  }

  private focusPendingWarning(): void {
    if (!this.pendingFocusWarningId) {
      return;
    }
    const warning = this.lastMapWarnings.find(w => w.id === this.pendingFocusWarningId);
    if (!warning) {
      // Todavía no han llegado los avisos, o el aviso no está en el mapa (p. ej. cancelado o de otra zona):
      // se mantiene el detalle abierto sin mover el mapa
      return;
    }
    this.pendingFocusWarningId = null;
    setTimeout(
      () => this.focusFeaturesOnMap([...(warning.geometries ?? []), ...(warning.affectedAreas ?? [])]),
      AvurnavNoticeComponent.DEEP_LINK_FOCUS_DELAY_MS
    );
  }

  loadMapWarnings(filterValues: MapFilterValues) {
    if (filterValues.disableFilter) {
      return;
    }
    this.mapWarnings$ = this.mapWarningsFacade.getFiltredMapWarnings$(filterValues).pipe(
      tap(filteredWarnings => {
        this.lastMapWarnings = filteredWarnings ?? [];
        this.focusPendingWarning();

        if (!filteredWarnings.length && !this.mapFilterState.getValues().disableFilter) {
          this.alertMessages.add({
            severity: 'warn',
            summary: 'message.summary.warn.filter.no-warning-found',
            detail: 'message.warn.filter.no-warning.found'
          });
        }
      }),
      catchError((err, caught) => {
        this.alertMessages.add({
          severity: 'error',
          summary: 'message.summary.error',
          detail: 'message.error.api.filter.cannot-get-warnings'
        });
        throw caught;
      }),
      // El mapa y el panel de lista (F4) comparten la misma respuesta
      shareReplay({ bufferSize: 1, refCount: true })
    );
  }

  tableFilterChange() {
    this.tableState.setPageInfo({ page: 0 });
    this.loadTableWarnings();
  }

  tableChange(pageInfo: PageInfo) {
    this.tableState.setPageInfo({ ...pageInfo });
    this.loadTableWarnings();
  }

  loadTableWarnings() {
    // Serie is required to load warnings
    if (!this.tableFilterState.getValues().serie) {
      return;
    }
    this.tableLoading = true;
    this.warningTableFacade.loadFilteredPage$(this.tableState.getValues().pageInfo, this.tableFilterState.getValues(), this.isDetailedTable).pipe(
      tap(warningPage => {
        if (!warningPage?.modelItems?.length && !this.tableFilterState.getValues().disableFilter) {
          this.alertMessages.add({
            severity: 'warn',
            summary: 'message.summary.warn.filter.no-warning-found',
            detail: 'message.warn.filter.no-warning.found'
          });
        }
      })
    ).subscribe(warningPage => {
      this.tableWarnings = warningPage.modelItems;
      this.totalWarnings = warningPage.totalElements;
      this.tableLoading = false;
    }, () => {
      this.tableWarnings = [];
      this.tableLoading = false;
      this.alertMessages.add({
        severity: 'error',
        summary: 'message.summary.error',
        detail: 'message.error.api.filter.cannot-get-warnings'
      });
    });
  }

  onSelectArea(area: Area) {
    this.selectedAreaExtent = getSelectedSubAreaExtent(area);
    this.tableFilterState.clearFilter();
    this.mapFilterState.clearFilter();
    this.seriesFacade.getSeriesByAreaId$(area.id).subscribe(series => this.series = series);
    this.updateMapDisclaimer(area);
  }

  displayWarningModal(warnings?: Partial<MainWarningPart>[]) {
    this.warnings = warnings;
    this.selectedWarningId = warnings?.length === 1 ? warnings[0].id : null;
    this.showModal = true;
  }

  onStatusChangeAction(): void {
    this.showModal = false;
    if (this.visualisationMode === VisualizationMode.TABLE) {
      this.loadTableWarnings();
    } else {
      this.loadMapWarnings(this.mapFilterState.getValues());
    }
  }

  /** PISAC (F4): aviso elegido en la lista del mapa → centrar el mapa en sus geometrías y abrir el detalle. */
  onWarningListSelect(warning: MapWarning): void {
    this.focusFeaturesOnMap([...(warning.geometries ?? []), ...(warning.affectedAreas ?? [])]);
    this.displayWarningModal([warning]);
  }

  /**
   * PISAC (F4): centra el mapa principal en las geometrías indicadas (aviso completo o una parte,
   * desde el panel de detalle). El margen derecho deja libre el panel de detalle.
   */
  focusFeaturesOnMap(features: Feature[]): void {
    const extent = this.getFeaturesExtent(features);
    if (!extent) {
      return;
    }
    // En móvil el detalle ocupa toda la pantalla: margen normal
    const rightPadding = window.innerWidth > 768 ? Math.min(600, window.innerWidth) + 40 : 60;
    this.map?.fitToGivenExtent(extent, [60, rightPadding, 60, 60]);
  }

  /** El mapa cambia de ancho al plegar/desplegar el panel: OpenLayers recalcula su tamaño con 'resize'. */
  onMapPanelToggle(): void {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
  }

  /**
   * PISAC (F4): abre el listado completo de avisos (filtros avanzados por serie, subzona, categoría...,
   * vista detallada y exportación PDF / S-124 / GPX). Sustituye al antiguo selector Mapa/Tabla.
   */
  showTableView(): void {
    this.showModal = false;
    this.visualisationMode = VisualizationMode.TABLE;
  }

  /** PISAC (F4): vuelve al visor map-first desde el listado completo. */
  showMapView(): void {
    this.showModal = false;
    this.visualisationMode = VisualizationMode.MAP;
  }

  private getFeaturesExtent(features: Feature[]): Extent | null {
    const extent = createEmpty();
    (features ?? [])
      .map(feature => feature?.getGeometry?.())
      .filter(geometry => !!geometry)
      .forEach(geometry => extend(extent, geometry.getExtent()));
    return isEmpty(extent) ? null : extent;
  }

  /**
   * Generate chip in filter banner for table
   * @param filterValues
   * @returns
   */
  generateTableFilterChipsText(filterValues: TableFilterValues): ChipValue[] {
    const chips: ChipValue[] = [];
    if (filterValues.serie) {
      chips.push({
        key: 'serie',
        translateKey: 'filter.filter-bar.chip.serie',
        translateParams: {
          serie: isLocalLangSelected(this.translate) ? filterValues.serie.name : filterValues.serie.internationalName
        }
      });
    }
    if (filterValues.subAreaIds.length) {
      chips.push({
        key: 'subAreaIds',
        translateKey: 'filter.filter-bar.chip.sub-areas',
        translateParams: { count: filterValues.subAreaIds.length },
        translateKeyOne: 'filter.filter-bar.chip.sub-area'
      });
    }
    if (filterValues.categories?.length) {
      chips.push({
        key: 'categories',
        translateKey: 'filter.filter-bar.chip.categories',
        translateParams: { count: filterValues.categories.length }
      });
    }
    if (filterValues.period?.startDate || filterValues?.period?.endDate) {
      chips.push(this.transformDatePeriodeToChip(filterValues.period));
    }
    if (filterValues.publishDate) {
      chips.push({
        key: 'publishDate',
        translateKey: 'filter.filter-bar.chip.publish-date',
        translateParams: { date: format(filterValues.publishDate, 'dd/MM/yy') }
      });
    }

    if (filterValues.concernedMaritimeEntityIds?.length) {
      chips.push({
        key: 'concernedMaritimeEntityIds',
        translateKey: 'filter.filter-bar.chip.maritime-entities',
        translateKeyOne: 'filter.filter-bar.chip.maritime-entity',
        translateParams: { count: filterValues.concernedMaritimeEntityIds.length }
      });
    }

    if (filterValues.entityCoverIds?.length) {
      chips.push({
        key: 'entityCoverIds',
        translateKey: 'filter.filter-bar.chip.maritime-entities-cover',
        translateKeyOne: 'filter.filter-bar.chip.maritime-entity-cover',
        translateParams: { count: filterValues.entityCoverIds.length }
      });
    }

    if (filterValues.reservationNumberAndYear) {
      chips.push({
        key: 'reservationNumberAndYear',
        translateKey: 'filter.filter-bar.chip.warning-number',
        translateParams: { number: filterValues.reservationNumberAndYear }
      });
    }
    return chips;
  }

  protected transformDatePeriodeToChip({ startDate, endDate }: { startDate?: Date, endDate?: Date }): ChipValue {
    const periodFormated = [
      startDate ? format(startDate, 'dd/MM/yy') : '',
      endDate ? format(endDate, 'dd/MM/yy') : '',
    ];
    return {
      key: 'period',
      translateKey: 'filter.filter-bar.chip.period',
      translateParams: { period: periodFormated.join(' - ') }
    };
  }

  translatedWarningTypeDetails(typeDetails: string): string {
    return translatedTypeDetails(this.translate, typeDetails);
  }

  onChangeTableView(isDetailedTable: boolean) {
    this.tableWarnings = []; // Prevent rendering view with inconsistent model
    this.isDetailedTable = isDetailedTable;
    this.loadTableWarnings();
  }

  ngOnDestroy(): void {
    this.subscriptions && this.subscriptions.unsubscribe();
  }

  protected onCloseMapDisclaimer(neverShowAgain: boolean): void {
    this.displayMapDisclaimer = false;
    if (neverShowAgain) {
      this.disclaimerService.neverShowAgainDisplayMapDisclaimerForArea(this.currentMapDisclaimerId);
    }
  }

  protected onCloseTableDisclaimer(neverShowAgain: boolean, areaId: string): void {
    this.displayTableDisclaimer = false;
    if (neverShowAgain) {
      this.disclaimerService.neverShowAgainDisplayTableDisclaimerForArea(areaId);
    }
  }

  protected onCloseDeviceOrientationModeDisclaimer(neverShowAgain: boolean): void {
    this.displayDeviceOrientationModeDisclaimer = false;
    if (neverShowAgain) {
      this.disclaimerService.neverShowAgainDisplayDeviceOrientationModeDisclaimer();
    }
  }

  protected getTableDisclaimerContent(currArea: Area): string {
    return isLocalLangSelected(this.translate) ? currArea.disclaimer : currArea.internationalDisclaimer;
  }

  private showGlobalDisclaimerOnMap(): void {
    this.displayMapDisclaimer = this.disclaimerService.showDisplayMapDisclaimerForArea('global');
    if (this.displayMapDisclaimer) {
      this.loadMapGlobalDisclaimerContent();
      this.currentMapDisclaimerId = 'global';
    }
  }

  private loadMapGlobalDisclaimerContent(): void {
    this.mapDisclaimerContent = isLocalLangSelected(this.translate) ? this.staticSectionDisclaimer?.content : this.staticSectionDisclaimer?.internationalContent;
  }

  onChangeLang(): void {
    this.loadMapGlobalDisclaimerContent();
  }

  private updateMapDisclaimer(currArea: Area): void {
    if (!this.isRendering || !this.currentMapDisclaimerId) {
      this.mapDisclaimerContent = isLocalLangSelected(this.translate) ? currArea.disclaimer : currArea.internationalDisclaimer;
      this.currentMapDisclaimerId = currArea.id;
      this.displayMapDisclaimer = !!this.mapDisclaimerContent?.length && this.disclaimerService.showDisplayMapDisclaimerForArea(this.currentMapDisclaimerId);
    }
  }
}
