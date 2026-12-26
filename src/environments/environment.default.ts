import packageInfo from '../../package.json';

/**
 * Default environment contains all environment keys/value.
 * If a key is not defined in an inheriting environment, the value will be which is defined in this file
 */
export const environment = {
  production: false,
  availableLanguages: ['es', 'en'],
  defaultLanguage: 'es',
  defaultToasterLifetimeInMilliseconds: 10000,
  sseEventsTimeout: 900000,
  sseHeartbeatTimeout: 35000,
  xsrfHeaderName: 'X-XSRF-TOKEN',
  emailRegexPattern: '^[a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,4}$',
  staticPagePathRegexPattern: '^[a-z\\d-]+$',
  staticFilePathRegexPattern: '^[a-z\\d-]+$',
  kmlFixRegexPatternId: '<Placemark[^>]*?(/?)>',
  infosourceTruncatedDescriptionLength: 60,
  georegulationSharedUrlContext: 'georegulation-visu',
  warningsSharedUrlContext: 'avurnav-notice',
  infosourcesSharedUrlContext: 'infosource/tables',
  folderSharedUrlContext: 'folder/tables',
  followedFolderSharedUrlContext: 'folder/followed',
  surveySharedUrlContext: 'survey/tables',
  enableBathyDangersIntegration: false,
  enableSurveyModule: 'false',
  minYearForWarningNumber: 2000,
  tableDefaultRowsCount: 20,
  tableRowsPerPageOptions: [5, 10, 15, 20],
  staticPageEditorConfig: {
    height: '320px',
    styleTags: ['p', 'h1', 'h2', 'h3'],
    toolbar: [
      ['para', ['style', 'ul', 'ol', 'paragraph']],
      ['fontsize', ['fontsize', 'color']],
      ['style', ['bold', 'italic', 'underline', 'clear']],
      ['insert', ['picture', 'link', 'hr']],
      ['misc', ['codeview', 'undo', 'redo']]
    ]
  },
  staticLogoFormConfig: {
    minHeight: 5,
    maxHeight: 500
  },
  carto: {
    defaultCenter: [-65.47, 12.40],
    projection: 'EPSG:3857',
    defaultZoom: 7.2,
    // PISAC: permite zoom-out suficiente para visualizar Isla de Aves (~15.67°N, 63.62°W) junto con costa firme
    minZoom: 5.5,
    band2Extent: [-76.02, 5.82, -54.92, 20.70],
    defaultRadiusForPointExtent: 16,
    baseLayerId: 'XXXX',
    pdfLayerId: 'pisac_shn:cartografia_ve_pdf',
    rasterMarineLayerName: 'Raster Marine',
    westAfricaRasterMarineId: 'XXXX',
    westAfricaRasterMarineLayerName: 'Assemblage des cartes marines Afrique de l\'Ouest',
    detectionLayerOpacity: 0.9,
    getCapBaseMapUrl: 'https://XXXX/{{key}}/wmts?service=wmts&version=1.0.0&request=GetCapabilities',
    getWmsImage: {
      url: 'https://XXXX/geoserver/wms',
      ratio: 1,
      layers: {
        subAreasParents: 'ping:sub_areas_parents',
        subAreasSeries: 'ping:sub_areas_series',
        viewParamsSerieNamePrefix: 'SERIE_NAME:'
      }
    },
    getCswImage: {
      url: 'https://XXXX/{{key}}/wms/v',
      name: 'ZONEX'
    },
    circleDistanceUnit: {
      kilometers: 'km',
      meters: 'm',
      nauticMiles: 'NM'
    },
    drawingModule: {
      drawingLayerZindex: 1000,
      polygonMaxVerticesForIsBathy: 4,
      centerTool: {
        paddingLeft: 50,
        paddingTop: 30,
        paddingRight: 50,
        paddingBottom: 30,
        maxZoom: 12
      },
      formatFunction: {
        kilometersFractionDigits: 3,
        milesNautiqueFractionDigits: 3
      }
    },
    measurementModule: {
      formatFunction: {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3
      }
    },
    aggregation: {
      distance: 40,
      maxZoomLevel: 10,
      feautreExtentSizeMuliplier: 1
    },
    polygonFromCircleSides: 64,
    availableTools: {
      forGeometryMode: ['point', 'path', 'polygon', 'circle', 'dragging', 'center'],
      forAffectedArea: ['polygon', 'circle', 'dragging', 'center']

    },
    kmlImport: {
      acceptableFileExtensions: '.kml,.xml'
    },
    legendUrl: '/static/legende',
    mapDataUrl: '/map/'
  },
  api: {
    areas: 'api/areas',
    bulletins: 'api/bulletins',
    cartography: {
      bandExtents: 'api/cartography/band-extents'
    },
    epsgGeometric: 'api/epsg/geometric',
    epsgProjection: 'api/epsg/projection',
    maritimeEntities: 'api/maritime-entities',
    maritimeServices: 'api/maritime-services',
    subAreas: 'api/sub-areas',
    warnings: {
      list: 'api/warnings',
      map: 'api/warnings/map',
      tableView: 'api/warnings/table',
      detailedTableView: 'api/warnings/detailed-table',
      downloadGeometries: 'api/warnings/{{id}}/geometries/{{format}}?lang={{lang}}',
      downloadS124: 'nw/v2/Get_NW_Message',
      downloadS124Messages: 'nw/v2/Get_NW_Messages',
      // PISAC: paquete S-124 firmado (.ZIP, inglés) de una advertencia publicada
      downloadS124ExchangeSet: 'api/warnings/{{id}}/s124',
      downloadGpxZip: 'api/warnings/download-gpx-zip'
    },
    series: 'api/series',
    users: 'api/users',
    maritimeServiceTypes: 'api/maritime-service-types',
    staticPage: 'api/static-pages',
    staticFile: {
      download: 'api/static-file/{{path}}'
    },
    attachments: {
      uploadChunk: 'attachments/chunk',
      chunkSize: 4 * 1024 * 1024,
      delete: 'attachments/{{id}}',
      create: 'attachments',
      download: 'attachments/{{id}}',
      maxFileSize: 5000000,
      fileTypes: '.csv,.xyz,.pts,.lgz,.glz,.asc,.rar,.dat,.csar,.LAS,.odt,.ods,.gml,.gpkg,.dxf,.dwg,.tiff,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.tar,.7z,.zip,.gz,.eml,.pdf,.txt,.xml,.jpg,.png,.gif,.jfif,.kml,.shp,.gpx,.dbf,.shx,.sbn,.sbx,.fbn,.fbx,.ain,.aih,.prj,.shp.xml,.atx,.ixs,.mxs,.cpg,.qix',
      checkFileRequirements: 'attachments/check-file-requirements?filename={{filename}}&fileSize={{fileSize}}&isBathy={{isBathy}}&isSurvey={{isSurvey}}&isTechnicalMetadata={{isTechnicalMetadata}}',
      downloadPublicFileByNotionType: 'api/attachments/{{id}}?notionType={{notionType}}&notionItemId={{notionItemId}}'
    },
    georegulations: {
      modalDetails: 'api/georegulations/{{id}}/modal-details',
      map: 'api/georegulations/map',
      downloadGeometries: 'api/georegulations/{{id}}/geometries/{{format}}?lang={{lang}}'
    },
    events: {
      securedApi: 'secured-api/events?userId={{userId}}',
      adminApi: 'admin-api/events?userId={{userId}}'
    },
    staticSection: {
      findByKey: 'api/static-sections'
    },
    staticLogo: {
      findByKey: 'api/static-logos'
    }
  },
  securedApi: {
    userEnable: 'secured-api/users/enable',
    userMe: 'secured-api/users/me',
    userUpdate: 'secured-api/users',
    resetPassword: 'secured-api/users/reset-password',
    infosources: {
      create: 'infosources',
      update: 'infosources',
      tableView: 'infosources',
      getDetailsById: 'infosources/{{id}}/details-view',
      send: 'infosources/{{id}}/send',
      getStatusByService: 'infosources/{{id}}/service-statuses',
      getInfosourceReportById: 'infosources/{{id}}',
      delete: 'infosources/{{id}}'
    },
    notifications: {
      findAll: 'notifications',
      updateReadStatus: 'notifications/update',
      delete: 'notifications/delete'
    },
    surveys: {
      tableView: 'surveys',
      createOrUpdateDeposit: 'surveys/deposit',
      createOrUpdateTest: 'surveys/notdeposit',
      getSurveyModalById: 'surveys/{{id}}/details-view',
      clone: 'surveys/{{id}}/clone',
      deleteDeposit: 'surveys/deposit/{{id}}',
      report: 'surveys/{{id}}/report'
    }
  },
  adminApi: {
    userMe: 'admin-api/users/me',
    maritimeEntities: 'admin-api/maritime-entities',
    getAvailableEntitiesToLink: 'admin-api/maritime-entities/available-entities-to-link?serieId={{serieId}}',
    areas: 'admin-api/areas',
    maritimeServices: 'admin-api/maritime-services',
    getAvailableAuthorities: 'admin-api/maritime-services/{{serviceId}}/authorities',
    maritimeServiceTags: 'maritime-service-tags',
    maritimeEntityReference: 'maritime-entity-references',
    warningLinks: 'warning-links',
    subAreas: 'admin-api/sub-areas',
    addLocality: 'admin-api/sub-areas/{{parentSubAreaId}}/localities',
    series: 'series',
    entitiesManagedOrObservedToDisplayOnMap: 'maritime-entities/entities-managed-or-observed',
    seriesByUser: 'admin-api/series/by-user',
    isWarningNumberAvailable: 'admin-api/series/{{serieId}}/isWarningNumberAvailable',
    nextAvailableNumber: 'admin-api/series/{{serieId}}/nextAvailableNumber',
    serviceUsers: 'admin-api/service-users',
    proUser: 'admin-api/users',
    staticPage: {
      crud: 'admin-api/static-pages'
    },
    staticFile: {
      crud: 'static-file'
    },
    staticSection: {
      crud: 'admin-api/static-sections'
    },
    publicUsers: 'admin-api/public-users',
    warnings: {
      tableView: 'warnings',
      create: 'warnings',
      one: 'warnings/{{warningId}}',
      get: 'warnings/{{id}}/details-view',
      cancellable: 'warnings/cancellable',
      replaceable: 'warnings/replaceable',
      referenceable: 'warnings/referenceable',
      publish: 'warnings/{{id}}/publish',
      requestApproval: 'warnings/{{id}}/request-approval',
      approve: 'warnings/{{id}}/approve',
      reject: 'warnings/{{id}}/reject',
      delete: 'warnings/{{id}}',
      cancel: 'warnings/{{id}}/cancel',
      clone: 'warnings/{{id}}/clone',
      telex: 'warnings/{{id}}/telex',
      navtex: 'warnings/{{id}}/navtex',
      entitiesToFilter: 'warnings/entities-to-filter',
      entitiesManagedOrObservedToFilter: 'warnings/entities-managed-or-observed-to-filter',
      linkedEntitiesForCoverFiltering: 'warnings/linked-entities',
      foldersToFilter: 'warnings/folders-to-filter',
      setReviewed: 'warnings/{{id}}/set-reviewed',
      getAvailableAttachmentsToLinkAsWarningReference: 'warnings/available-attachments-to-link-as-reference',
      getAvailableEntitiesReferencesToLinkAsWarningReference: 'warnings/available-entities-references-to-link-as-reference',
      getAvailableWarningsReferencesAsPublicReference: 'warnings/available-warnings-references-to-link-as-reference',
      getWarningIdsWhichCanBeCancelled: 'warnings/get-warning-ids-which-can-be-cancelled'
    },
    subscriptions: {
      tableView: 'subscriptions',
      createWarning: 'subscriptions/warning',
      createGeoregulation: 'subscriptions/georegulation',
      getDetailsById: 'subscriptions/{{id}}',
      delete: 'subscriptions/{{id}}'
    },
    infosources: {
      create: 'infosources',
      update: 'infosources',
      tableView: 'infosources',
      getDetailsById: 'infosources/{{id}}/details-view',
      reject: 'infosources/{{id}}/reject',
      send: 'infosources/{{id}}/send',
      getRoutingServices: 'infosources/{{id}}/routing-services',
      getStatusByService: 'infosources/{{id}}/service-statuses',
      apiUpdateServiceStatus: 'infosources/{{id}}/service-statuses',
      apiGetTransferableServices: 'infosources/{{id}}/transferable-services',
      apiTransfer: 'infosources/{{id}}/transfer',
      apiClone: 'infosources/{{id}}/clone',
      getRecipientsFromSentInfosources: 'infosources/available-recipients-sent?issuingServiceId={{issuingServiceId}}&state={{infosourceState}}',
      getInfosourceReportById: 'infosources/{{id}}',
      createWarning: 'infosources/{{id}}/create-warning?serieId={{serieId}}&copyDataFromInfosource={{copyDataFromInfosource}}',
      getAvailableInfosourcesToLink: 'infosources/available-infosources-to-link?serieId={{serieId}}',
      getAvailableEntitiesForCreation: 'infosources/available-entities-for-creation?serviceId={{serviceId}}',
      getTagsFromInfosources: 'infosources/available-tags?issuingServiceId={{issuingServiceId}}&state={{infosourceState}}',
      delete: 'infosources/{{id}}',
      linkTagsToInfosource: 'infosources/{{id}}/tags',
      getTagsIdsFromInfosourceId: 'infosources/{{id}}/tags'
    },
    folders: {
      tableView: 'folders',
      getById: 'folders/{{id}}',
      getDetailById: 'folders/{{id}}/details',
      create: 'folders',
      update: 'folders/{{id}}',
      delete: 'folders/{{id}}',
      getAvailableByNotion: 'folders/available-by-notion?notionId={{notionId}}&type={{type}}',
      addFolderToNotion: 'folders/{{id}}/notions?notionId={{notionId}}&type={{type}}',
      removeNotionFromFolder: 'folders/{{id}}/notions/{{notionId}}',
      addAttachmentToFolder: 'folders/{{id}}/attachment',
      updateFolderAttachment: 'folders/attachment/{{folderAttachmentId}}',
      deleteAttachmentFromFolder: 'folders/attachment/{{folderAttachmentId}}',
      clone: 'folders/{{id}}/clone',
      notify: 'folders/{{id}}/notify',
      getAvailableMaritimeServicesToFollow: 'folders/available-maritime-services?folderId={{folderId}}',
      follow: 'folders/{{id}}/follow',
      unFollow: 'folders/{{id}}/un-follow?serviceId={{serviceId}}'
    },
    studies: {
      create: 'studies',
      updateStatus: 'studies/{{id}}/status',
      delete: 'studies/{{id}}'
    },
    georegulations: {
      createOrUpdate: 'georegulations',
      getGeoregulationsByTypeForCreationMap: 'georegulations/for-creation-map',
      tableView: 'georegulations',
      authoritiesToSelect: 'georegulations/authorities-to-select',
      authoritiesToFilter: 'georegulations/authorities-to-filter',
      entitiesToFilter: 'georegulations/entities-to-filter',
      modalDetails: 'georegulations/{{id}}/modal-details',
      publish: 'georegulations/{{id}}/publish',
      repeal: 'georegulations/{{id}}/repeal',
      getRecipients: 'georegulations/{{id}}/recipients',
      send: 'georegulations/{{id}}/send',
      byId: 'georegulations/{{id}}',
      getAvailableGeoregulationsToLink: 'georegulations/available-georegulations-to-link',
      updateSummary: 'georegulations/{{id}}/summary-and-restriction-categories',
      delete: 'georegulations/{{id}}',
      clone: 'georegulations/{{id}}/clone',
      getAvailableGeoregulationsToLinkAsWarningReference: 'georegulations/available-georegulations-to-link-as-reference',
    },
    attachments: {
      uploadChunk: 'attachments/chunk',
      delete: 'attachments/{{id}}',
      create: 'attachments',
      download: 'attachments/{{id}}',
      maxFileSize: 5000000,
      fileTypes: 'image/*,.csv,.pdf'
    },
    notifications: {
      findAll: 'notifications',
      updateReadStatus: 'notifications/update',
      delete: 'notifications/delete'
    },
    staticLogo: {
      crud: 'admin-api/static-logos'
    },
    // PISAC (spec-005 V11-09): endpoints de gobernanza criptografica OHI S-100 / SECOM exclusivos para functional-admin
    secom: {
      certificatesStatus: 'secom/certificates-status',
      resignPublished: 'secom/resign-published',
      signatureAudit: 'secom/signature-audit'
    },
    // PISAC (spec-009): endpoints CRUD de destinatarios de distribucion automatica por correo (PDF / S-124 en ingles)
    distributionRecipients: {
      root: 'distribution-recipients',
      eligibleSeries: 'distribution-recipients/eligible-series'
    },
    surveys: {
      tableView: 'surveys',
      createOrUpdateDeposit: 'surveys/deposit',
      createOrUpdateTest: 'surveys/notdeposit',
      getSurveyModalById: 'surveys/{{id}}/details-view',
      clone: 'surveys/{{id}}/clone',
      deleteDeposit: 'surveys/deposit/{{id}}',
      report: 'surveys/{{id}}/report',
      transmitDeposit: 'surveys/{{id}}/transmit',
      download: 'surveys/{{id}}/download',
      updateBriInternalComment: 'surveys/{{id}}/comment'
    }
  },
  keycloak: {
    // PISAC: PKCE (S256) obligatorio en el cliente ping-web (ver ping-api/db/keycloak-seguridad-sesion.sh)
    urlLogin: '{{root_url}}/realms/{{realm}}/protocol/openid-connect/auth?client_id=ping-web&response_type=code&state={{state}}&nonce={{nonce}}&redirect_uri={{redirect_uri}}&ui_locales={{lang}}&scope=openid&code_challenge={{code_challenge}}&code_challenge_method=S256',
    urlLogout: '{{root_url}}/realms/{{realm}}/protocol/openid-connect/logout?id_token_hint={{id_token_hint}}&post_logout_redirect_uri={{redirect_uri}}&ui_locales={{lang}}',
    urlToken: '{{root_url}}/realms/{{realm}}/protocol/openid-connect/token',
    // PISAC (spec-003): recuperacion silenciosa de la sesion SSO (prompt=none en iframe oculto del mismo origen)
    urlSilentLogin: '{{root_url}}/realms/{{realm}}/protocol/openid-connect/auth?client_id=ping-web&response_type=code&response_mode=query&scope=openid&prompt=none&state={{state}}&nonce={{nonce}}&redirect_uri={{redirect_uri}}&code_challenge={{code_challenge}}&code_challenge_method=S256',
    silentRedirectPath: '/assets/auth/silent-check-sso.html',
    silentSsoTimeoutMs: 3000,
    siblingTabWaitMs: 200,
    sessionRestoreTimeoutMs: 6000,
    publicRealm: 'ping-public',
    proRealm: 'ping-pro',
    clientId: 'ping-web',
    authMethod: {
      code: 'authorization_code'
    },
    // PISAC: cierre de sesión por inactividad. Debe coincidir con "SSO Session Idle" de cada realm en Keycloak.
    idleTimeoutMinutes: {
      pro: 10,
      public: 30
    },
    // Aviso previo al cierre por inactividad
    idleWarningSeconds: 120
  },
  survey: {
    attachments: {
      maxFileSize: 10 * 1024 * 1024 * 1024,
      misc: {
        fileTypes: '.csv,.txt,.xyz,.pts,.lgz,.glz,.asc,.zip,.7z,.gz,.rar,.dat,.csar,.LAS,.pdf,.xls,.xlsx,.doc,.docx,.odt,.ods,.gml,.shp,.gpkg,.dxf,.dwg,.tiff,.png'
      },
      bathy: {
        fileTypes: '.csv,.txt,.xyz,.pts,.lgz,.glz,.asc,.zip,.7z,.gz,.rar,.dat'
      }
    }
  },
  templates: {
    information: {
      warning: {
        informationRootTranslationKey: 'admin-warning.creation.parts.information.templates.',
        informationChildrenTranslationsKeys: [
          'currentWarning', 'noOtherWarning', 'category', 'published', 'fullPeriods', 'startPeriod', 'endPeriod', 'autoCancellation',
          'polylineWithoutLabel', 'polylineWithLabel', 'polygonWithoutLabel', 'polygonWithLabel',
          'polygonWithoutLabelAffected', 'polygonWithLabelAffected', 'circleWithoutLabelInNq', 'circleWithLabelInNq',
          'circleWithoutLabelInNqAffected', 'circleWithLabelInNqAffected', 'bathy.polygon.withDepthAndZ', 'bathy.polygon.withObstructionAndZ',
          'bathy.polygon.withDepthWithoutZ', 'bathy.polygon.withObstructionWithoutZ', 'bathy.point.withDepthAndZ', 'bathy.point.withShoalAndZ', 'bathy.point.withWreckAndZ',
          'bathy.point.withObstructionAndZ', 'bathy.point.withDepthWithoutZ', 'bathy.point.withShoalWithoutZ', 'bathy.point.withWreckWithoutZ', 'bathy.point.withObstructionWithoutZ',
          'bathy.circle.withDepthAndZ', 'bathy.circle.withObstructionAndZ', 'bathy.circle.withDepthWithoutZ', 'bathy.circle.withObstructionWithoutZ'
        ]
      },
      infosource: {
        informationRootTranslationKey: 'infosource.information.templates.',
        informationChildrenTranslationsKeys: [
          'fullPeriods', 'startPeriod', 'endPeriod',
          'polylineWithoutLabel', 'polylineWithLabel', 'polygonWithoutLabel', 'polygonWithLabel',
          'circleWithoutLabelInNq', 'circleWithLabelInNq'
        ]
      },
      georegulation: {
        informationRootTranslationKey: 'georegulation.information.templates.',
        informationChildrenTranslationsKeys: [
          'polylineWithoutLabel', 'polylineWithLabel', 'polygonWithoutLabel', 'polygonWithLabel',
          'circleWithoutLabelInNq', 'circleWithLabelInNq'
        ]
      }
    }
  },
  version: packageInfo.version,
  wmts: {
    baseUrl: 'http://localhost:8082/geoserver/gwc/service/wmts',
    layerName: 'pisac_shn:cartografia_ve',
    matrixSet: 'EPSG:900913',
    style: '',
    format: 'image/png'
  },
  loadingSpinnerTimeout: 200
};
