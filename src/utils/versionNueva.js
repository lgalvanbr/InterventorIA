import { useEffect, useState } from 'react';

// ¿Hay una versión nueva publicada? Un celular puede tener la app abierta por días sin recargar
// (y seguir sellando fotos con el código viejo). Al volver a la pestaña, y cada 10 minutos, se
// compara el script principal de la página publicada con el que está corriendo.
const scriptActual = () =>
  [...document.querySelectorAll('script[type="module"][src]')]
    .map(s => new URL(s.src, location.href).pathname)
    .find(p => /\/assets\/index-[^/]+\.js$/.test(p)) || null;

export function useVersionNueva() {
  const [nueva, setNueva] = useState(false);
  useEffect(() => {
    const actual = scriptActual();
    if (!actual) return undefined; // en desarrollo no hay script con hash
    let vivo = true;
    const revisar = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text();
        const publicado = html.match(/\/assets\/index-[^"']+\.js/)?.[0];
        if (vivo && publicado && publicado !== actual) setNueva(true);
      } catch { /* sin conexión: se revisa después */ }
    };
    revisar();
    document.addEventListener('visibilitychange', revisar);
    const t = setInterval(revisar, 10 * 60 * 1000);
    return () => { vivo = false; document.removeEventListener('visibilitychange', revisar); clearInterval(t); };
  }, []);
  return nueva;
}
