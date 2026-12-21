import { Subject } from 'rxjs';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { LocalBasemapService } from './local-basemap.service';

/**
 * PISAC (spec-006 §6.2): invariantes de neutralidad geopolítica del mapa base local (MapLibre GL + PMTiles).
 * Funciones puras sobre el estilo generado: no requiere WebGL ni crea instancias de MapLibre.
 */
describe('LocalBasemapService', () => {
  const POLITICAL_IDS = ['places_country', 'places_region', 'places_locality', 'places_subplace'];
  let langChange: Subject<LangChangeEvent>;
  let service: LocalBasemapService;

  const layersFor = (lang: 'es' | 'en'): any[] => (service as any).basemapLayers(lang);
  const sourceOf = (layer: any): string => layer.source;

  beforeEach(() => {
    langChange = new Subject<LangChangeEvent>();
    const translate = {
      currentLang: 'es',
      defaultLang: 'es',
      onLangChange: langChange
    } as unknown as TranslateService;
    service = new LocalBasemapService(translate);
  });

  (['es', 'en'] as const).forEach(lang => {
    describe(`basemapLayers('${lang}')`, () => {
      it('no contiene capas de fronteras ni de lugares (source-layer boundaries/places)', () => {
        const offending = layersFor(lang).filter(l => l['source-layer'] === 'boundaries' || l['source-layer'] === 'places');
        expect(offending.map(l => l.id)).toEqual([]);
      });

      it('no contiene etiquetas políticas places_country/region/locality/subplace', () => {
        const offending = layersFor(lang).filter(l => POLITICAL_IDS.some(id => l.id === `world_${id}` || l.id === `detail_${id}` || l.id === id));
        expect(offending.map(l => l.id)).toEqual([]);
      });

      it('la fuente detail (venezuela.pmtiles) no contiene capas background', () => {
        const detailBackgrounds = layersFor(lang).filter(l => l.type === 'background' && (l.id.startsWith('detail_') || sourceOf(l) === 'detail'));
        expect(detailBackgrounds.length).toBe(0);
      });

      it('world conserva exactamente una capa background y es la primera', () => {
        const all = layersFor(lang);
        const backgrounds = all.filter(l => l.type === 'background');
        expect(backgrounds.length).toBe(1);
        expect(backgrounds[0].id.startsWith('world_')).toBeTrue();
        expect(all[0].type).toBe('background');
      });

      it('apila world debajo de detail y aplica minzoom >= 6 a detail', () => {
        const all = layersFor(lang);
        const lastWorld = all.map(l => l.id.startsWith('world_')).lastIndexOf(true);
        const firstDetail = all.findIndex(l => l.id.startsWith('detail_'));
        expect(firstDetail).toBeGreaterThan(lastWorld);
        all.filter(l => l.id.startsWith('detail_')).forEach(l => expect(l.minzoom).toBeGreaterThanOrEqual(6));
        all.filter(l => l.type !== 'background').forEach(l => expect(['world', 'detail']).toContain(sourceOf(l)));
      });

      it('genera identificadores únicos', () => {
        const ids = layersFor(lang).map(l => l.id);
        expect(new Set(ids).size).toBe(ids.length);
      });
    });
  });

  it('buildStyle declara solo las fuentes pmtiles world y detail', () => {
    const style = service.buildStyle('es');
    expect(style.version).toBe(8);
    expect(Object.keys(style.sources).sort()).toEqual(['detail', 'world']);
    expect((style.sources.world as any).url).toMatch(/^pmtiles:\/\/.*world\.pmtiles$/);
    expect((style.sources.detail as any).url).toMatch(/^pmtiles:\/\/.*venezuela\.pmtiles$/);
    expect(style.layers.length).toBe(layersFor('es').length);
  });

  it('setLanguage y onLangChange no lanzan errores sin mapas activos', () => {
    expect(() => service.setLanguage('en')).not.toThrow();
    expect(() => langChange.next({ lang: 'es', translations: {} })).not.toThrow();
  });

  it('createBasemapLayer no inicializa MapLibre hasta el primer render (sin WebGL en la prueba)', () => {
    const layer: any = service.createBasemapLayer({ lang: 'es', zIndex: 0 });
    expect(layer).toBeTruthy();
    expect(typeof layer.waitForIdle).toBe('function');
    expect(typeof layer.disposeBasemap).toBe('function');
    expect(() => layer.disposeBasemap()).not.toThrow();
  });
});
