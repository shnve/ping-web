import { environment as base } from './environment.default';

export const environment = {
  ...base,
  basePortalUrl: 'http://localhost:4200/',
  baseApiUrl: 'http://localhost:8080/',
  baseAdminApiUrl: 'http://localhost:8080/admin-api/',
  baseSecuredApiUrl: 'http://localhost:8080/secured-api/',
  enableSurveyModule: 'true',
  production: false,
  baseMapKey: 'http://localhost:8082/geoserver/sh1_124/wms',
  baseMapKeyForShomService: 'http://localhost:8082/geoserver/sh1_124/wms',
  keycloak: {
    ...base.keycloak,
    // PISAC (spec-003 D-2/D-8): mismo origen que el portal; proxy.conf.json reenvia /auth a Keycloak local (8180)
    rootUrl: 'http://localhost:4200/auth',
    redirectUri: {
      default: 'http://localhost:4200'
    }
  },
  // AQUÃ ESTÃ LA MAGIA: Sobreescribimos la ofuscaciÃ³n del Shom
  carto: {
    ...base.carto,
    // 1. Apuntamos al WMTS nativo de GeoServer (esto ignora el {{key}} problemÃ¡tico)
    getCapBaseMapUrl: 'http://localhost:8082/geoserver/gwc/service/wmts?request=GetCapabilities',

    // 2. Le decimos a PING exactamente quÃ© capa buscar dentro del XML que descargarÃ¡
    baseLayerId: 'pisac_shn:cartografia_ve',
    pdfLayerId: 'pisac_shn:cartografia_ve_pdf',
    westAfricaRasterMarineId: 'pisac_shn:cartografia_ve',

    // 3. Centramos la cámara en la Carta Banda 2 (Venezuela) por defecto (Longitud, Latitud)
    defaultCenter: [-65.47, 12.40],
    defaultZoom: 7.2,
    minZoom: 7.2,
    band2Extent: [-76.02, 5.82, -54.92, 20.70],

    // Configuracion Hibrida WMS
    localWmsUrl: 'http://localhost:8082/geoserver/pisac_shn/wms',
    layerRegionalEsequiba: 'pisac_shn:VE300700',
    layerDetalleLocal: 'pisac_shn:cartografia_costera_ve',
    detalleMinZoom: 11,
    localWfsUrl: 'http://localhost:8082/geoserver/pisac_shn/wfs'
  }
};