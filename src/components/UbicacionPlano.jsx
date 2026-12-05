import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MapPin, X, RotateCw, Plus, Minus } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { usePlanos, nivelDeFrente, espacioEn, textoUbicacion, orientacionDe, anguloLegible } from '../data/planos';
import { Brujula, Calle } from './OrientacionPlano';

// Ubicación de una foto en la planta del nivel:
//   { punto, etiqueta, nivel, x, y, espacio, ficha }   (x, y en % de la planta sin girar)
// "punto" es un punto de registro: se crea la primera vez y se reutiliza en visitas siguientes,
// así las fotos del mismo sitio forman una secuencia en el tiempo.

// Marcador sobre la planta
function Pin({ left, top, activo = true }) {
  return (
    <span aria-hidden="true" className="absolute -translate-x-1/2 -translate-y-full pointer-events-none" style={{ left: `${left}%`, top: `${top}%` }}>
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
      <img src={plano.img} alt={`Planta con la ubicación de la foto en ${textoUbicacion(ubicacion)}`} className="absolute inset-0 w-full h-full object-contain" />
      <Pin left={ubicacion.x} top={ubicacion.y} />
    </div>
  );
}

// Etiqueta legible de un punto nuevo: "S18 · P2" (P = número de punto dentro del espacio)
function nuevaEtiqueta(puntosNivel, espacio) {
  const base = espacio || 'Nivel';
  const usados = puntosNivel.filter(p => (p.espacio || 'Nivel') === base).length;
  return `${base} · P${usados + 1}`;
}

// Selector a pantalla completa. En celular vertical la planta (más ancha que alta) se gira 90°
// para aprovechar toda la pantalla; el botón de girar lo cambia. Los puntos ya registrados en el
// nivel se muestran numerados y se pueden reutilizar.
export default function UbicacionPlanoPicker({ frenteId, valor = null, puntos = [], titulo = 'Ubicación de la foto', onGuardar, onCerrar, onSinPunto = null }) {
  const project = useProject();
  const { planos, error } = usePlanos();
  const nivel = nivelDeFrente(project, frenteId) || valor?.nivel || '';
  const plano = planos?.niveles?.[nivel];
  const puntosNivel = useMemo(() => puntos.filter(p => p.nivel === nivel), [puntos, nivel]);
  const [sel, setSel] = useState(valor && valor.nivel === nivel ? valor : null);
  const [zoom, setZoom] = useState(1);
  const [girar, setGirar] = useState(null); // null = automático

  // Tamaño disponible para la planta
  const areaRef = useRef(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const medir = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [plano]);

  // Recorte al contorno del edificio (cajas de los espacios + margen): la lámina trae mucho blanco
  const orientacion = orientacionDe(project);
  // Con calles, el recorte deja margen alrededor del edificio para escribirlas (puede salirse de la lámina)
  const recorte = useMemo(() => {
    const cajas = plano?.espacios?.map(s => s.caja) || [];
    if (!cajas.length) return { x: 0, y: 0, w: 100, h: 100 };
    const pad = orientacion.calles ? 7 : 2;
    const x0 = Math.min(...cajas.map(c => c[0])) - pad, y0 = Math.min(...cajas.map(c => c[1])) - pad;
    const x1 = Math.max(...cajas.map(c => c[0] + c[2])) + pad, y1 = Math.max(...cajas.map(c => c[1] + c[3])) + pad;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, pad };
  }, [plano, orientacion.calles]);
  const a = (plano?.aspecto || 1.5) * (recorte.w / recorte.h); // proporción del recorte
  const rot = girar ?? (area.h > area.w && a > 1);
  const aw = Math.max(0, area.w - 16), ah = Math.max(0, area.h - 16);
  const Wp = (rot ? Math.min(ah, aw * a) : Math.min(aw, ah * a)) * zoom; // ancho del recorte sin girar
  const Hp = Wp / a;
  const footW = rot ? Hp : Wp, footH = rot ? Wp : Hp;
  // Planta (x, y % de la lámina) -> recorte (%) -> pantalla (%), con giro de 90° a la derecha
  const enRecorte = (x, y) => ({ rx: ((x - recorte.x) / recorte.w) * 100, ry: ((y - recorte.y) / recorte.h) * 100 });
  const pantalla = (x, y) => {
    const { rx, ry } = enRecorte(x, y);
    return rot ? { left: 100 - ry, top: rx } : { left: rx, top: ry };
  };

  const marcar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * 100;
    const sy = ((e.clientY - r.top) / r.height) * 100;
    if (sx < 0 || sx > 100 || sy < 0 || sy > 100) return;
    const rx = rot ? sy : sx, ry = rot ? 100 - sx : sy;
    const x = Math.round((recorte.x + (rx * recorte.w) / 100) * 100) / 100;
    const y = Math.round((recorte.y + (ry * recorte.h) / 100) * 100) / 100;
    const s = espacioEn(plano, x, y);
    setSel({ punto: null, etiqueta: '', nivel, x, y, espacio: s?.nombre || '', ficha: s?.ficha || '' });
  };

  const guardar = () => {
    if (!sel) return;
    if (sel.punto) { onGuardar(sel); return; }
    onGuardar({ ...sel, punto: `pt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, etiqueta: nuevaEtiqueta(puntosNivel, sel.espacio) });
  };

  const nombreNivel = useMemo(() => {
    for (const c of project?.contratos || []) {
      const f = (c.frentes || []).find((_, j) => `${c.prefijo}_${j + 1}` === frenteId);
      if (f) return f.alias || f.eje;
    }
    return '';
  }, [project, frenteId]);

  const btn = 'h-11 w-11 grid place-items-center rounded-lg bg-white/15 text-white';

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900 flex flex-col text-white" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{titulo}</p>
          <p className="text-xs text-white/75 truncate">{nombreNivel ? `${nombreNivel} · ` : ''}{puntosNivel.length ? 'toca un punto guardado o marca uno nuevo' : 'toca la planta donde estás'}</p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="h-11 w-11 shrink-0 grid place-items-center rounded-full bg-white/15"><X className="h-5 w-5" aria-hidden="true" /></button>
      </div>

      <div ref={areaRef} className="relative flex-1 min-h-0 overflow-auto overscroll-contain bg-slate-200">
        {error && <p className="p-6 text-sm text-slate-800">No se pudieron cargar los planos ({error}).</p>}
        {!error && !planos && <p className="p-6 text-sm text-slate-700">Cargando planta…</p>}
        {planos && !plano && <p className="p-6 text-sm text-slate-800">Este nivel no tiene planta clave en las fichas; describe la ubicación en la foto.</p>}
        {plano && Wp > 0 && (
          <div className="min-w-full min-h-full grid place-items-center p-2" style={{ width: footW + 16, height: footH + 16 }}>
            <div className="relative bg-white shadow cursor-crosshair touch-manipulation" style={{ width: footW, height: footH }} onClick={marcar}>
              {/* Planta (girada si corresponde) con las cajas de los espacios */}
              <div className="absolute origin-center overflow-hidden" style={{ width: Wp, height: Hp, left: (footW - Wp) / 2, top: (footH - Hp) / 2, transform: rot ? 'rotate(90deg)' : 'none' }}>
                <div className="absolute" style={{ width: `${10000 / recorte.w}%`, height: `${10000 / recorte.h}%`, left: `${(-recorte.x * 100) / recorte.w}%`, top: `${(-recorte.y * 100) / recorte.h}%` }}>
                <img src={plano.img} alt={`Planta de ${nombreNivel || nivel}`} className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none" draggable="false" />
                {plano.espacios.map(s => (
                  <span key={s.ficha} aria-hidden="true" className="absolute pointer-events-none"
                    style={{ left: `${s.caja[0]}%`, top: `${s.caja[1]}%`, width: `${s.caja[2]}%`, height: `${s.caja[3]}%`,
                      outline: `1px solid ${sel?.ficha === s.ficha ? 'rgba(220,38,38,0.9)' : 'rgba(185,28,28,0.3)'}`,
                      background: sel?.ficha === s.ficha ? 'rgba(220,38,38,0.12)' : 'transparent' }} />
                ))}
                </div>
              </div>
              {/* Puntos guardados del nivel (sin girar, para leer el número) */}
              {puntosNivel.map((p, i) => {
                const { left, top } = pantalla(p.x, p.y);
                const activo = sel?.punto === p.punto;
                return (
                  <button key={p.punto} type="button" onClick={(e) => { e.stopPropagation(); setSel(p); }}
                    aria-label={`Punto ${p.etiqueta}`} aria-pressed={activo}
                    className="absolute -translate-x-1/2 -translate-y-1/2 h-11 w-11 grid place-items-center"
                    style={{ left: `${left}%`, top: `${top}%` }}>
                    <span className={`h-7 min-w-7 px-1 rounded-full grid place-items-center text-[11px] font-black border-2 shadow ${activo ? 'bg-red-600 border-white text-white' : 'bg-white border-slate-800 text-slate-900'}`}>{i + 1}</span>
                  </button>
                );
              })}
              {sel && !sel.punto && <Pin {...pantalla(sel.x, sel.y)} />}
              {/* Calles alrededor del edificio (en el margen del recorte) y norte, siguiendo el giro */}
              {orientacion.calles && (() => {
                const m = recorte.pad / 2;
                const x0 = recorte.x + m, x1 = recorte.x + recorte.w - m, y0 = recorte.y + m, y1 = recorte.y + recorte.h - m;
                const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
                const giro = rot ? 90 : 0;
                return [
                  [orientacion.calles.arriba, cx, y0, 0],
                  [orientacion.calles.abajo, cx, y1, 0],
                  [orientacion.calles.izquierda, x0, cy, -90],
                  [orientacion.calles.derecha, x1, cy, 90]
                ].map(([texto, px, py, ang]) => {
                  const { left, top } = pantalla(px, py);
                  return <Calle key={texto} texto={texto} left={`${left}%`} top={`${top}%`} angulo={anguloLegible(ang + giro)} />;
                });
              })()}
              {orientacion.tiene && <Brujula grados={orientacion.norteGrados + (rot ? 90 : 0)} size={46} className="absolute right-2 top-2 pointer-events-none" />}
            </div>
          </div>
        )}
      </div>

      <div className="p-3 flex flex-col gap-2 bg-slate-900" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-2 text-sm min-h-[44px]" aria-live="polite">
          <MapPin className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0 truncate">
            {sel
              ? (sel.punto ? <><b>{sel.etiqueta}</b> · punto guardado</> : <><b>{sel.espacio || 'Punto sin espacio'}</b> · punto nuevo{sel.ficha ? ` · ficha ${sel.ficha}` : ''}</>)
              : <span className="text-white/75">Sin ubicación marcada</span>}
          </span>
          {plano && (
            <span className="flex gap-1 shrink-0">
              <button type="button" onClick={() => setGirar(!rot)} aria-label="Girar planta" aria-pressed={rot} className={btn}><RotateCw className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" onClick={() => setZoom(z => Math.max(1, z - 0.5))} aria-label="Alejar" className={btn}><Minus className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" onClick={() => setZoom(z => Math.min(4, z + 0.5))} aria-label="Acercar" className={btn}><Plus className="h-5 w-5" aria-hidden="true" /></button>
            </span>
          )}
        </div>
        <div className="flex gap-2">
          {valor && (
            <button type="button" onClick={() => onGuardar(null)} className="h-11 px-4 rounded-xl bg-white/15 text-sm font-bold">Quitar</button>
          )}
          {onSinPunto && (
            <button type="button" onClick={onSinPunto} className="h-11 px-4 rounded-xl bg-white/15 text-sm font-bold">Sin punto</button>
          )}
          <button type="button" onClick={guardar} disabled={!sel} className="flex-1 h-11 rounded-xl bg-white text-slate-900 text-sm font-bold disabled:opacity-40">
            {sel && !sel.punto ? 'Guardar punto nuevo' : 'Usar este punto'}
          </button>
        </div>
      </div>
    </div>
  );
}
