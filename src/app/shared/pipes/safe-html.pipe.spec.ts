import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { SafeHtmlPipe } from './safe-html.pipe';

/**
 * PISAC (spec-006 §6.2): línea base del saneamiento XSS con DOMPurify antes y después de subir `dompurify` 2.x -> 3.x.
 * El pipe solo debe confiar (bypassSecurityTrustHtml) en la cadena YA sanitizada.
 */
describe('SafeHtmlPipe', () => {
  let sanitizer: jasmine.SpyObj<DomSanitizer>;
  let pipe: SafeHtmlPipe;

  const sanitize = (html: string): string => {
    pipe.transform(html);
    return sanitizer.bypassSecurityTrustHtml.calls.mostRecent().args[0];
  };

  const toDom = (html: string): HTMLElement => {
    const container = document.createElement('div');
    // Solo se inyecta la salida ya sanitizada en un nodo desconectado del documento (inspección de atributos)
    container.innerHTML = html;
    return container;
  };

  beforeEach(() => {
    sanitizer = jasmine.createSpyObj<DomSanitizer>('DomSanitizer', ['bypassSecurityTrustHtml']);
    sanitizer.bypassSecurityTrustHtml.and.callFake((value: string) => ({ trusted: value }) as unknown as SafeHtml);
    pipe = new SafeHtmlPipe(sanitizer);
  });

  it('elimina etiquetas <script> y su contenido', () => {
    const clean = sanitize('<p>Aviso</p><script>alert("xss")</script>');
    expect(clean).toContain('<p>Aviso</p>');
    expect(clean.toLowerCase()).not.toContain('<script');
    expect(clean).not.toContain('alert(');
  });

  it('elimina manejadores de eventos on* (img onerror, svg onload)', () => {
    const clean = sanitize('<img src="x" onerror="alert(1)"><svg onload="alert(2)"></svg><b onclick="alert(3)">b</b>');
    expect(clean.toLowerCase()).not.toContain('onerror');
    expect(clean.toLowerCase()).not.toContain('onload');
    expect(clean.toLowerCase()).not.toContain('onclick');
    expect(clean).not.toContain('alert(');
  });

  it('elimina href="javascript:..." pero conserva el texto del enlace', () => {
    const clean = sanitize('<a href="javascript:alert(1)">clic</a>');
    expect(clean.toLowerCase()).not.toContain('javascript:');
    expect(toDom(clean).textContent).toBe('clic');
  });

  it('elimina <iframe>, <object> y <embed>', () => {
    const clean = sanitize('<iframe src="https://evil.example"></iframe><object data="x"></object><embed src="y">ok');
    expect(clean.toLowerCase()).not.toContain('<iframe');
    expect(clean.toLowerCase()).not.toContain('<object');
    expect(clean.toLowerCase()).not.toContain('<embed');
    expect(clean).toContain('ok');
  });

  it('neutraliza mXSS clásico por anidación en <noscript>/<style>', () => {
    const clean = sanitize('<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>');
    const dom = toDom(clean);
    expect(dom.querySelector('img[onerror]')).toBeNull();
    expect(clean).not.toMatch(/<img[^>]*onerror/i);
  });

  it('conserva target="_blank" y rel="noopener noreferrer" en enlaces https', () => {
    const clean = sanitize('<a href="https://pisac.shn.gob.ve" target="_blank" rel="noopener noreferrer">PISAC</a>');
    const anchor = toDom(clean).querySelector('a');
    expect(anchor).not.toBeNull();
    expect(anchor.getAttribute('href')).toBe('https://pisac.shn.gob.ve');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('conserva el formato básico p/strong/em/ul/li/br', () => {
    const html = '<p><strong>Fuerte</strong> <em>énfasis</em><br></p><ul><li>uno</li><li>dos</li></ul>';
    const dom = toDom(sanitize(html));
    expect(dom.querySelector('p strong').textContent).toBe('Fuerte');
    expect(dom.querySelector('p em').textContent).toBe('énfasis');
    expect(dom.querySelector('p br')).not.toBeNull();
    expect(dom.querySelectorAll('ul > li').length).toBe(2);
  });

  it('convierte null/undefined en cadena vacía', () => {
    expect(sanitize(null)).toBe('');
    expect(sanitize(undefined)).toBe('');
  });

  it('llama a bypassSecurityTrustHtml una sola vez y solo con la cadena sanitizada', () => {
    const dirty = '<p>ok</p><img src=x onerror=alert(1)>';
    const result = pipe.transform(dirty);
    expect(sanitizer.bypassSecurityTrustHtml).toHaveBeenCalledTimes(1);
    const trustedArg = sanitizer.bypassSecurityTrustHtml.calls.mostRecent().args[0];
    expect(trustedArg).not.toBe(dirty);
    expect(trustedArg).not.toContain('onerror');
    expect(result).toEqual({ trusted: trustedArg } as unknown as SafeHtml);
  });
});
