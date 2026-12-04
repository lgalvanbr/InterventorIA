import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

// Visor de fotos a pantalla completa: muestra primero la versión pequeña (ya en caché) y encima
// la grande cuando carga. Teclado: ← → para recorrer, Esc para cerrar.
// fotos: [{ src, srcPequena, titulo, texto }]
export default function FotoLightbox({ fotos, indice, onIndice, onCerrar }) {
  const cerrarRef = useRef(null);
  const [cargada, setCargada] = useState(false);
  const foto = fotos[indice];
  const hay = (d) => indice + d >= 0 && indice + d < fotos.length;

  useEffect(() => {
    const previo = document.activeElement;
    cerrarRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      if (previo && typeof previo.focus === 'function') previo.focus();
    };
  }, []);

  useEffect(() => {
    setCargada(false);
    // Precarga las vecinas para que avanzar sea inmediato
    [indice - 1, indice + 1].forEach(i => { if (fotos[i]) { const im = new Image(); im.src = fotos[i].src; } });
  }, [indice, fotos]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCerrar();
      else if (e.key === 'ArrowRight' && hay(1)) onIndice(indice + 1);
      else if (e.key === 'ArrowLeft' && hay(-1)) onIndice(indice - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!foto) return null;
  const btn = 'h-11 w-11 grid place-items-center rounded-full bg-white/15 hover:bg-white/25 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30';

  return (
    <div className="fixed inset-0 z-[2000] bg-black/95 flex flex-col" role="dialog" aria-modal="true" aria-label={foto.titulo || 'Foto'}>
      <div className="flex items-center justify-between gap-3 px-3 py-2 text-white">
        <p className="text-sm font-semibold truncate">{foto.titulo}</p>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-white/80 tabular-nums">{indice + 1} / {fotos.length}</span>
          <button ref={cerrarRef} type="button" onClick={onCerrar} aria-label="Cerrar" className={btn}><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </div>
      <div className="relative flex-1 min-h-0 px-14 py-2" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
        <div className="relative w-full h-full">
          {foto.srcPequena && (
            <img src={foto.srcPequena} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-contain" />
          )}
          <img
            key={foto.src}
            src={foto.src}
            alt={foto.texto || foto.titulo || ''}
            onLoad={() => setCargada(true)}
            className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-200 motion-reduce:transition-none ${cargada ? 'opacity-100' : 'opacity-0'}`}
          />
        </div>
        <button type="button" onClick={() => onIndice(indice - 1)} disabled={!hay(-1)} aria-label="Foto anterior" className={`${btn} absolute left-2 top-1/2 -translate-y-1/2`}><ChevronLeft className="h-6 w-6" aria-hidden="true" /></button>
        <button type="button" onClick={() => onIndice(indice + 1)} disabled={!hay(1)} aria-label="Foto siguiente" className={`${btn} absolute right-2 top-1/2 -translate-y-1/2`}><ChevronRight className="h-6 w-6" aria-hidden="true" /></button>
      </div>
      {foto.texto && <p className="px-4 py-3 text-sm text-white/90 max-w-3xl mx-auto text-center leading-relaxed">{foto.texto}</p>}
    </div>
  );
}
