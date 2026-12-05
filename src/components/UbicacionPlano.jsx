import React, { useMemo, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { usePlanos, nivelDeFrente, espacioEn } from '../data/planos';

// Ubicación de una foto en la planta del nivel: { nivel, x, y, espacio, ficha } (x, y en % de la planta).

// Marcador sobre la planta
function Pin({ x, y, activo = true }) {
  return (
    <span
      aria-hidden="true"
      className="absolute -translate-x-1/2 -translate-y-full pointer-events-none"
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <MapPin className={`h-8 w-8 drop-shadow ${activo ? 'text-red-600 fill-red-600/25' : 'text-slate-700'}`} strokeWidth={2.5} />
    </span>
  );
}

// Miniatura de la planta con el punto donde se tomó la foto
export function PlanoConPunto({ ubicacion, className = '' }) {
  const { planos } = usePlanos();
  const plano = planos?.niveles?.[ubicacion?.nivel];
  if (!ubicacion || !plano) return null;
  return (
    <div className={`relative bg-white rounded ${className}`} style={{ aspectRatio: String(plano.aspecto) }}>
      <img src={plano.img} alt={`Planta con la ubicación de la foto${ubicacion.espacio ? ` en ${ubicacion.espacio}` : ''}`} className="absolute inset-0 w-full h-full object-contain" />
      <Pin x={ubicacion.x} y={ubicacion.y} />
    </div>
  );
}

// Selector a pantalla completa: se toca la planta del nivel del frente para marcar dónde se toma la foto
export default function UbicacionPlanoPicker({ frenteId, valor = null, titulo = 'Ubicación de la foto', onGuardar, onCerrar }) {
  const project = useProject();
  const { planos, error } = usePlanos();
  const nivel = nivelDeFrente(project, frenteId) || valor?.nivel || '';
  const plano = planos?.niveles?.[nivel];
  const [punto, setPunto] = useState(valor && valor.nivel === nivel ? valor : null);
  const [zoom, setZoom] = useState(1);

  const marcar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * 10000) / 100;
    const y = Math.round(((e.clientY - r.top) / r.height) * 10000) / 100;
    if (x < 0 || x > 100 || y < 0 || y > 100) return;
    const s = espacioEn(plano, x, y);
    setPunto({ nivel, x, y, espacio: s?.nombre || '', ficha: s?.ficha || '' });
  };

  const nombreNivel = useMemo(() => {
    for (const c of project?.contratos || []) {
      const f = (c.frentes || []).find((_, j) => `${c.prefijo}_${j + 1}` === frenteId);
      if (f) return f.alias || f.eje;
    }
    return '';
  }, [project, frenteId]);

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/95 flex flex-col text-white" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{titulo}</p>
          <p className="text-xs text-white/75 truncate">{nombreNivel ? `${nombreNivel} · ` : ''}toca la planta donde estás tomando la foto</p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="h-11 w-11 shrink-0 grid place-items-center rounded-full bg-white/15"><X className="h-5 w-5" aria-hidden="true" /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto overscroll-contain bg-slate-100">
        {error && <p className="p-6 text-sm text-slate-800">No se pudieron cargar los planos ({error}).</p>}
        {!error && !planos && <p className="p-6 text-sm text-slate-700">Cargando planta…</p>}
        {planos && !plano && <p className="p-6 text-sm text-slate-800">Este nivel no tiene planta clave en las fichas; describe la ubicación en la foto.</p>}
        {plano && (
          <div className="p-2" style={{ width: `${zoom * 100}%` }}>
            <div
              className="relative w-full bg-white rounded shadow cursor-crosshair touch-manipulation"
              style={{ aspectRatio: String(plano.aspecto) }}
              onClick={marcar}
            >
              <img src={plano.img} alt={`Planta de ${nombreNivel || nivel}`} className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none" draggable="false" />
              {plano.espacios.map(s => (
                <span key={s.ficha} aria-hidden="true" className="absolute pointer-events-none"
                  style={{ left: `${s.caja[0]}%`, top: `${s.caja[1]}%`, width: `${s.caja[2]}%`, height: `${s.caja[3]}%`,
                    outline: `1px solid ${punto?.ficha === s.ficha ? 'rgba(220,38,38,0.9)' : 'rgba(185,28,28,0.35)'}`,
                    background: punto?.ficha === s.ficha ? 'rgba(220,38,38,0.15)' : 'transparent' }} />
              ))}
              {punto && <Pin x={punto.x} y={punto.y} />}
            </div>
          </div>
        )}
      </div>

      <div className="p-3 flex flex-col gap-2 bg-slate-900" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-2 text-sm min-h-[24px]" aria-live="polite">
          <MapPin className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
          {punto ? <span><b>{punto.espacio || 'Punto sin espacio'}</b>{punto.ficha ? ` · ficha ${punto.ficha}` : ''}</span> : <span className="text-white/75">Sin ubicación marcada</span>}
          {plano && (
            <span className="ml-auto flex gap-1">
              <button type="button" onClick={() => setZoom(z => Math.max(1, z - 0.5))} aria-label="Alejar" className="h-11 w-11 rounded-lg bg-white/15 font-bold">−</button>
              <button type="button" onClick={() => setZoom(z => Math.min(3, z + 0.5))} aria-label="Acercar" className="h-11 w-11 rounded-lg bg-white/15 font-bold">+</button>
            </span>
          )}
        </div>
        <div className="flex gap-2">
          {valor && (
            <button type="button" onClick={() => onGuardar(null)} className="h-11 px-4 rounded-xl bg-white/15 text-sm font-bold">Quitar</button>
          )}
          <button type="button" onClick={() => onGuardar(punto)} disabled={!punto} className="flex-1 h-11 rounded-xl bg-white text-slate-900 text-sm font-bold disabled:opacity-40">
            Guardar ubicación
          </button>
        </div>
      </div>
    </div>
  );
}
