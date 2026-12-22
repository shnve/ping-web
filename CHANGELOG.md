# Registro de Cambios (CHANGELOG) — `ping-web` (PISAC)

> **Aviso de atribución y modificaciones conforme al Artículo 5 de la licencia EUPL v1.2:**
> Este componente forma parte de **PISAC** (*Plataforma de Información de Seguridad Acuática*) y constituye una obra derivada del proyecto de código abierto **PING** (`shom-fr/ping-web`), cuyos derechos de autor originales pertenecen a **© Shom (*Service Hydrographique et Océanographique de la Marine*, Francia), 2020–2025**, distribuido bajo la **Licencia Pública de la Unión Europea (EUPL v1.2)**.
> Las modificaciones posteriores documentadas en este archivo han sido desarrolladas e integradas por **SHOMAR Venezuela** (*Servicio de Hidrografía, Oceanografía, Meteorología y Cartografiado Náutico*), conservando los avisos de autoría originales y las condiciones de distribución de la licencia **EUPL v1.2**.

---

## [v1.1.0] — 2026-12-21 *(Modificaciones de SHOMAR Venezuela)*

### Seguridad OIDC en Cliente y Endurecimiento de Sesión
- **Tokens OIDC exclusivamente en memoria (`spec-003`):** reemplazo del almacenamiento persistente de tokens en `localStorage`/`sessionStorage` por custodia en RAM (`MemoryTokenStorage`), sincronización multi-pestaña mediante `BroadcastChannel` y `navigator.locks`, y recuperación transparente tras recarga (`F5`) mediante *Silent SSO* OIDC + PKCE (`S256`) en *iframe* oculto.
- **Deduplicación y endurecimiento de cliente (`spec-003`):** deduplicación de intentos fallidos de renovación de sesión, carga diferida de privilegios tras `APP_INITIALIZER`, validación estricta de redirecciones post-autenticación, control endurecido de reconexión SSE y validación preventiva de adjuntos.
- **Política de contraseñas y registro público:** actualización de reglas e indicadores bilingües (`es`/`en`) para la política de `10–128` caracteres con lista explícita de símbolos permitidos, `toggleMask` y manejo limpio de errores en formularios de alta.

### Gobernanza Criptográfica OHI S-124 / SECOM y Flujo Operativo
- **Consola administrativa S-124 / SECOM (`spec-005`):** nueva vista `/administration/s124-secom` (exclusiva para `functional-admin`) para inspección del estado de vigencia de los certificados X.509 activos (S-100 y SECOM), ejecución supervisada de re-firma masiva de advertencias publicadas en vigencia y consulta paginada/filtrada de la bitácora criptográfica OHI.
- **Consola administrativa de distribución automática por correo (`spec-009`):** nueva vista `/administration/distribution-recipients` protegida con `FunctionalAdminGuard` para administración CRUD de destinatarios institucionales externos, filtrado por estado/formato, validación reactiva de elegibilidad S-124 en inglés por serie (`S-124 + PDF` vs `Solo PDF`) y cobertura bilingüe `es`/`en`.
- **Validación de idiomas obligatorios en edición de avisos:** exigencia estricta de texto no vacío tras `.trim()` para todos los idiomas obligatorios configurados en la serie (`mandatoryLanguages`) en el Paso 1 del asistente, corrigiendo el resaltado visual de error cuando se seleccionan `typeDetails` sin texto descriptivo.

### Parches CVE, Compilación y DevSecOps
- **Actualización de dependencias de seguridad (`spec-006`):** actualización de `dompurify` (`3.5.2`), `jspdf` (`4.2.1`), `jspdf-autotable` (`5.0.9`), `lodash-es` (`4.18.1`) y `maplibre-gl` (`5.24.1`), manteniendo compilación de producción endurecida sin *source maps* (`--source-map=false`).
- **Versionado y *cache-busting* de traducciones (`spec-008`):** actualización de `version` en `package.json` a `1.1.0`, renovando automáticamente el parámetro `?v=1.1.0` de los diccionarios `/assets/i18n/{es,en}.json` en producción.
- **Integración continua y SBOM (`spec-007`):** flujo `.github/workflows/ci.yml` con escaneo `gitleaks` (`v8.24.2`), validación ESLint (`ng lint`), ejecución headless Karma/Chrome, verificación automática de `0` archivos `.map` en `dist/ping-web/browser` y generación de **SBOM CycloneDX 1.6** (`bom.json`).

### Identidad Institucional y Boletines Cartográficos PDF (`v1.0.3` – `v1.0.4`)
- **Identidad visual SHOMAR Venezuela (`v1.0.4`):** actualización de logotipos institucionales en portal web y exportación PDF.
- **Selección adaptativa de banda cartográfica en PDF (`v1.0.3`):** descenso automático a la siguiente banda disponible cuando el recuadro de captura WMS recae sobre márgenes sin cobertura útil de la carta.

---

## [v1.0.2] — 2026-11-26 *(Línea base productiva inicial de SHOMAR Venezuela sobre PING)*

- Motor cartográfico híbrido OpenLayers + MapLibre GL / PMTiles (`LocalBasemapService`) con mapa base vectorial local sin fronteras ni etiquetas políticas controvertidas y superposición WMTS/WMS de cartas oficiales en `EPSG:3857`.
- Bandeja y flujo de visto bueno obligatorio de cuatro ojos (`SERVICE_APPROVER`, con bloqueo de auto-aprobación en interfaz).
- Generación de boletines PDF institucionales bilingües (`es`/`en`) con captura atómica WMS `GetMap` por banda cartográfica (`1.25x`).
- Internacionalización completa Español (`es`, idioma por defecto, terminología oficial *"en vigencia"*) / Inglés (`en`) y tema institucional `pisac-lara-light`.
