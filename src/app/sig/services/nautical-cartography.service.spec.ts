import { fromLonLat } from 'ol/proj';
import {
  BandExtentTuple,
  NauticalCartographyService,
  PDF_GEOMETRY_EXTENT_MULTIPLIER
} from './nautical-cartography.service';

describe('NauticalCartographyService', () => {
  let service: NauticalCartographyService;
  const sampleExtents: BandExtentTuple[] = [
    [6, -68.01131, 10.48282, -67.96827, 10.51838], // Puerto Cabello muelle (Banda 6)
    [5, -70.31022, 11.73716, -70.19341, 11.82711], // Punto Fijo puerto (Banda 5)
    [4, -68.16897, 10.41309, -67.72890, 10.75603], // Aproximación (Banda 4)
    [3, -68.55669, 10.23271, -65.86667, 12.50892], // Costera VE-300 (Banda 3)
    [2, -76.04139, 5.80105, -54.89532, 20.72081]   // General VE (Banda 2)
  ];

  beforeEach(() => {
    service = new NauticalCartographyService();
  });

  it('detects the highest covering band in memory (6 > 5 > 4 > 3 > 2)', () => {
    expect(service.findHighestCoveringBand(-67.99, 10.50, -67.99, 10.50, sampleExtents)).toBe(6);
    expect(service.findHighestCoveringBand(-70.25, 11.78, -70.25, 11.78, sampleExtents)).toBe(5);
    expect(service.findHighestCoveringBand(-67.85, 10.55, -67.85, 10.55, sampleExtents)).toBe(4);
    expect(service.findHighestCoveringBand(-66.50, 11.80, -66.50, 11.80, sampleExtents)).toBe(3);
    expect(service.findHighestCoveringBand(-64.00, 15.00, -64.00, 15.00, sampleExtents)).toBe(2);
  });

  it('computes optimal scale framing for a point according to highest available band', () => {
    const [x6, y6] = fromLonLat([-67.99, 10.50], 'EPSG:3857');
    const bboxBanda6 = service.computePdfExtent3857([x6, y6, x6, y6], 920, 600, 181, sampleExtents);
    const widthBanda6 = bboxBanda6[2] - bboxBanda6[0];

    const [x2, y2] = fromLonLat([-64.00, 15.00], 'EPSG:3857');
    const bboxBanda2 = service.computePdfExtent3857([x2, y2, x2, y2], 920, 600, 181, sampleExtents);
    const widthBanda2 = bboxBanda2[2] - bboxBanda2[0];

    // Banda 6 (~1:5.000 -> ~655 m proyectados) vs Banda 2 (~1:600.000 -> ~80 km proyectados)
    expect(widthBanda6).toBeGreaterThan(600);
    expect(widthBanda6).toBeLessThan(750);
    expect(widthBanda2).toBeGreaterThan(75000);
    expect(widthBanda2).toBeLessThan(85000);
    expect((bboxBanda6[2] - bboxBanda6[0]) / (bboxBanda6[3] - bboxBanda6[1])).toBeCloseTo(920 / 600, 3);
  });

  it('uses clean 1.25x framing for larger polygons without double margin', () => {
    const [minX, minY] = fromLonLat([-67.95, 10.52], 'EPSG:3857');
    const [maxX, maxY] = fromLonLat([-67.75, 10.62], 'EPSG:3857');
    const rawW = maxX - minX;
    const bbox = service.computePdfExtent3857([minX, minY, maxX, maxY], 920, 600, 181, sampleExtents);

    expect(bbox[2] - bbox[0]).toBeCloseTo(rawW * PDF_GEOMETRY_EXTENT_MULTIPLIER, 0);
  });

  it('selects single highest band and fits BBOX inside narrow portrait chart (Punto Fijo VE-106 vs VE-100)', () => {
    const puntoFijoExtents: BandExtentTuple[] = [
      [4, -70.2330, 11.6200, -70.1930, 11.6750], // VE-106 aproximación Guaranao-Cardón (~4.4 km E-W)
      [3, -71.8000, 10.8000, -69.5000, 12.6000], // VE-100 Golfo de Venezuela (Banda 3)
      [2, -76.0414, 5.8010, -54.8953, 20.7208]   // General VE (Banda 2)
    ];
    const [gx, gy] = fromLonLat([-70.21333, 11.66667], 'EPSG:3857'); // 11-40.00N 070-12.80W
    const frame = service.resolveSingleBandPdfFrame([gx, gy, gx, gy], 920, 600, 181, puntoFijoExtents);
    const [cMinX, cMinY] = fromLonLat([-70.2330, 11.6200], 'EPSG:3857');
    const [cMaxX, cMaxY] = fromLonLat([-70.1930, 11.6750], 'EPSG:3857');

    expect(frame.band).toBe(4);
    expect(frame.bbox3857[0]).toBeGreaterThanOrEqual(cMinX - 1);
    expect(frame.bbox3857[2]).toBeLessThanOrEqual(cMaxX + 1);
    expect(frame.bbox3857[1]).toBeGreaterThanOrEqual(cMinY - 1);
    expect(frame.bbox3857[3]).toBeLessThanOrEqual(cMaxY + 1);
  });

  it('steps down to lower band when a large coastal polygon overflows a local port/approach chart', () => {
    const puntoFijoExtents: BandExtentTuple[] = [
      [4, -70.2330, 11.6200, -70.1930, 11.6750], // VE-106 (Banda 4)
      [3, -71.8000, 10.8000, -69.5000, 12.6000], // VE-100 (Banda 3)
      [2, -76.0414, 5.8010, -54.8953, 20.7208]   // General VE (Banda 2)
    ];
    const [minX, minY] = fromLonLat([-70.65, 11.45], 'EPSG:3857');
    const [maxX, maxY] = fromLonLat([-70.20, 11.75], 'EPSG:3857');
    const frame = service.resolveSingleBandPdfFrame([minX, minY, maxX, maxY], 920, 600, 181, puntoFijoExtents);

    expect(frame.band).toBe(3);
  });

  describe('hotfix v1.0.3: margen sin datos de la carta (ADVERTENCIA LOCAL VE 16/26)', () => {
    // Datos reales de produccion: Muelle Mike (Puerto Cabello) cae a ~200 m del borde sur del rectangulo de la carta
    // de Banda 6, pero la carta real termina antes; la imagen de Banda 6 sale ~50 % vacia.
    const prodExtents: BandExtentTuple[] = [
      [6, -68.01131, 10.48282, -67.96827, 10.51838],
      [5, -68.01131, 10.48282, -67.96827, 10.51838],
      [5, -68.05682, 10.47022, -68.02109, 10.50315],
      [4, -68.16897, 10.41309, -67.72890, 10.75603],
      [2, -76.10823, 4.89711, -54.87642, 21.1625]
    ];
    const muelleMike = fromLonLat([-68.00202, 10.48461], 'EPSG:3857');
    const raw = [muelleMike[0], muelleMike[1], muelleMike[0], muelleMike[1]];
    const fakeImage = (band: number) => ({ band } as unknown as HTMLImageElement);

    it('limits the band search with maxBand', () => {
      expect(service.resolveSingleBandPdfFrame(raw, 920, 600, 181, prodExtents).band).toBe(6);
      expect(service.resolveSingleBandPdfFrame(raw, 920, 600, 181, prodExtents, 5).band).toBe(5);
      expect(service.resolveSingleBandPdfFrame(raw, 920, 600, 181, prodExtents, 4).band).toBe(4);
    });

    it('steps down to band 5 when band 6 image is mostly empty', async () => {
      const requested: string[] = [];
      spyOn<any>(service, 'requestSingleWmsGetMap').and.callFake((_url: string, layer: string) => {
        requested.push(layer);
        return Promise.resolve(fakeImage(Number(layer.slice(-1))));
      });
      spyOn(service, 'measureEmptyRatio').and.callFake((img: any) => (img.band === 6 ? 0.507 : 0));

      const result = await service.fetchBestSingleBandPdfImage(raw, 920, 600, 181, prodExtents);

      expect(requested).toEqual(['pisac_shn:banda6', 'pisac_shn:banda5']);
      expect(result?.band).toBe(5);
      expect(result?.bbox3857).toEqual(service.resolveSingleBandPdfFrame(raw, 920, 600, 181, prodExtents, 5).bbox3857);
    });

    it('keeps the most detailed band when its image is complete', async () => {
      spyOn<any>(service, 'requestSingleWmsGetMap').and.callFake((_u: string, layer: string) =>
        Promise.resolve(fakeImage(Number(layer.slice(-1)))));
      spyOn(service, 'measureEmptyRatio').and.returnValue(0.01);

      const result = await service.fetchBestSingleBandPdfImage(raw, 920, 600, 181, prodExtents);

      expect(result?.band).toBe(6);
    });

    it('returns the least empty band when no band meets the threshold', async () => {
      const ratios: Record<number, number> = { 6: 0.5, 5: 0.2, 4: 0.1, 2: 0.3 };
      spyOn<any>(service, 'requestSingleWmsGetMap').and.callFake((_u: string, layer: string) =>
        Promise.resolve(fakeImage(Number(layer.slice(-1)))));
      spyOn(service, 'measureEmptyRatio').and.callFake((img: any) => ratios[img.band]);

      const result = await service.fetchBestSingleBandPdfImage(raw, 920, 600, 181, prodExtents);

      expect(result?.band).toBe(4);
      expect(result?.emptyRatio).toBe(0.1);
    });

    it('returns null without coverage index or when every band request fails', async () => {
      expect(await service.fetchBestSingleBandPdfImage(raw, 920, 600, 181, [])).toBeNull();
      spyOn<any>(service, 'requestSingleWmsGetMap').and.returnValue(Promise.resolve(null));
      expect(await service.fetchBestSingleBandPdfImage(raw, 920, 600, 181, prodExtents)).toBeNull();
    });

    it('measures the transparent fraction of an image', () => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 40;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.fillStyle = '#336699';
      ctx.fillRect(0, 0, 40, 20); // mitad superior con datos, mitad inferior transparente
      expect(service.measureEmptyRatio(canvas, 40, 40)).toBeCloseTo(0.5, 2);
    });
  });
});
