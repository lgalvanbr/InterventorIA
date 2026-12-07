import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Minus, Plus, Maximize2, Layers, ArrowRight, MapPin } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { usePlanos, urlFicha, nivelDeFrente, ESTADOS_FRENTE, textoUbicacion, orientacionDe, contornoEdificio } from '../data/planos';
import { Brujula, Calle } from './OrientacionPlano';
import { useFichas, fotoUrl, puedeAbrirFicha, abrirFicha } from '../data/fichas';
import FotoLightbox from './FotoLightbox';
import { frentePhotoList } from '../data/reportsMerge';

// Reemplazo del mapa geográfico en proyectos de edificio: los frentes son niveles y cada uno
// se ve sobre su planta clave, con los espacios registrados en las fichas fotográficas.
// Recibe las mismas props que MapView (las de ubicar en el mapa no aplican a un edificio).
export default function PlanosView({ frentes = [], activeFrenteId = null, onFrenteSelect = () => {} }) {
  const project = useProject();
  const { planos, error } = usePlanos();

  // Del nivel más alto al más bajo, como se lee un corte del edificio
  const niveles = useMemo(
    () => [...frentes].sort((a, b) => (Number(b.frente) || 0) - (Number(a.frente) || 0)),
    [frentes]
  );
  // Los frentes de los informes semanales pueden no traer nivelPlano: se toma de la configuración
  const nivelOf = (f) => f?.nivelPlano || nivelDeFrente(project, f?.id);
  const conPlano = (f) => !!planos?.niveles?.[nivelOf(f)];
  const orientacion = orientacionDe(project);
  const [propio, setPropio] = useState(null);
  const elegidoId = activeFrenteId || propio;
  const elegido = niveles.find(f => f.id === elegidoId)
    || [...niveles].reverse().find(conPlano)
    || niveles[niveles.length - 1]
    || null;
  const plano = elegido ? planos?.niveles?.[nivelOf(elegido)] : null;

  const [espacio, setEspacio] = useState(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => { setEspacio(null); setZoom(1); setVisor(null); setVisorObra(null); }, [elegido?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // En celular los niveles van en una fila con desplazamiento: deja visible el elegido (sin mover la página)
  const listaRef = useRef(null);
  useEffect(() => {
    const ul = listaRef.current;
    const b = ul?.querySelector('[aria-pressed="true"]');
    if (!ul || !b || ul.scrollWidth <= ul.clientWidth) return;
    ul.scrollLeft = b.offsetLeft - (ul.clientWidth - b.offsetWidth) / 2;
  }, [elegido?.id]);

  const elegir = (f) => { setPropio(f.id); onFrenteSelect(f.id); };
  const estado = ESTADOS_FRENTE[elegido?.status] || ESTADOS_FRENTE['al-dia'];
  // Fotos de la ficha del espacio elegido, dentro del plano
  const { fichas } = useFichas();
  const fichaEspacio = espacio ? fichas?.porId?.[espacio.ficha] : null;
  const [visor, setVisor] = useState(null);
  const fotosVisor = fichaEspacio ? fichaEspacio.fotos.map(p => ({
    src: fotoUrl(project, fichaEspacio.id, p.n),
    srcPequena: fotoUrl(project, fichaEspacio.id, p.n, true),
    titulo: `${fichaEspacio.id} · ${fichaEspacio.titulo} · F${String(p.n).padStart(2, '0')}`,
    texto: p.texto
  })) : [];
  const enApp = puedeAbrirFicha();

  // Fotos de obra ubicadas por los inspectores en esta planta (portal de inspectores)
  const fotosObra = useMemo(() => {
    if (!elegido) return [];
    const nivel = nivelOf(elegido);
    return frentePhotoList(elegido)
      .filter(f => f.ubicacion && f.ubicacion.nivel === nivel && Number.isFinite(Number(f.ubicacion.x)))
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }, [elegido, project]); // eslint-disable-line react-hooks/exhaustive-deps
  // Una marca por punto de registro con sus fotos en orden cronológico (cómo avanza ese sitio)
  const puntosObra = useMemo(() => {
    const m = new Map();
    fotosObra.forEach(f => {
      const u = f.ubicacion;
      const key = u.punto || `${u.x},${u.y}`;
      if (!m.has(key)) m.set(key, { key, u, fotos: [] });
      m.get(key).fotos.push(f);
    });
    return [...m.values()];
  }, [fotosObra]);
  const [verObra, setVerObra] = useState(true);
  const [visorObra, setVisorObra] = useState(null); // { fotos, indice }
  const abrirPunto = (pt) => setVisorObra({
    indice: pt.fotos.length - 1, // la más reciente; con ← se recorre hacia atrás en el tiempo
    fotos: pt.fotos.map((f, i) => ({
      src: f.url,
      srcPequena: f.thumb || '',
      titulo: `${textoUbicacion(pt.u)} · ${i + 1} de ${pt.fotos.length}${f.date ? ` · ${f.date}` : ''}${f.semana ? ` · semana ${f.semana}` : ''}`,
      texto: f.caption || ''
    }))
  });
  const fichaUrl = espacio && !fichaEspacio ? urlFicha(project, espacio.ficha) : '';

  return (
    <div className="planos-wrapper min-h-[480px] w-full bg-white rounded-lg border border-slate-200 overflow-hidden flex flex-col lg:flex-row">
      {/* Corte del edificio: un botón por nivel */}
      <nav aria-label="Niveles del edificio" className="lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 p-3">
        <p className="hidden lg:flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" /> Niveles
        </p>
        <ul ref={listaRef} className="relative flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible -mx-1 px-1 pb-1 lg:pb-0">
          {niveles.map(f => {
            const e = ESTADOS_FRENTE[f.status] || ESTADOS_FRENTE['al-dia'];
            const activo = f.id === elegido?.id;
            const pct = Math.max(0, Math.min(100, Number(f.progress) || 0));
            return (
              <li key={f.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => elegir(f)}
                  aria-pressed={activo}
                  className={`w-full min-h-[44px] min-w-[112px] text-left rounded-md border px-3 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                    activo ? 'bg-primary text-white border-primary' : 'bg-white text-slate-800 border-slate-200 hover:border-primary'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold truncate">{f.alias}</span>
                    <span className={`text-xs font-bold tabular-nums ${activo ? 'text-white' : 'text-slate-600'}`}>{pct}%</span>
                  </span>
                  <span className={`mt-1 block h-1 rounded-full ${activo ? 'bg-white/30' : 'bg-slate-200'}`}>
                    <span className="block h-1 rounded-full" style={{ width: `${pct}%`, background: activo ? '#fff' : e.color }} />
                  </span>
                  {!conPlano(f) && planos && (
                    <span className={`mt-0.5 block text-[11px] ${activo ? 'text-white/85' : 'text-slate-500'}`}>Sin planta clave</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Planta del nivel elegido */}
      <section className="flex-1 min-w-0 flex flex-col" aria-label={elegido ? `Planta de ${elegido.alias}` : 'Planta'}>
        {elegido && (
          <header className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 pb-2">
            <h3 className="text-lg font-black tracking-tight text-slate-900">{elegido.alias}</h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: estado.color }} aria-hidden="true" />
              {estado.label}
            </span>
            <span className="text-xs text-slate-600 tabular-nums">
              Avance {Number(elegido.progress) || 0}% · programado {Number(elegido.plannedProgress) || 0}%
            </span>
            {plano && <span className="text-xs text-slate-600">{plano.espacios.length} espacios · toca uno</span>}
            {plano && fotosObra.length > 0 && (
              <button type="button" onClick={() => setVerObra(v => !v)} aria-pressed={verObra}
                className={`ml-auto inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-xs font-semibold ${verObra ? 'border-red-300 bg-red-50 text-red-900' : 'border-slate-300 text-slate-700'}`}>
                <MapPin className="h-4 w-4 text-red-600" aria-hidden="true" /> {puntosObra.length} {puntosObra.length === 1 ? 'punto' : 'puntos'} · {fotosObra.length} fotos
              </button>
            )}
          </header>
        )}

        <div className="relative flex-1 min-h-[320px] bg-slate-100 flex flex-col">
          {error && <p className="p-6 text-sm text-slate-700">No se pudieron cargar los planos ({error}).</p>}
          {!error && !planos && <p className="p-6 text-sm text-slate-600">Cargando planos…</p>}
          {planos && !plano && elegido && (
            <div className="p-6 text-sm text-slate-700 space-y-2">
              <p><b>{elegido.alias}</b> no tiene planta clave en las fichas.</p>
              {enApp && elegido.fichaInicial ? (
                <button type="button" onClick={() => abrirFicha(elegido.fichaInicial)} className="inline-flex items-center gap-1.5 font-semibold text-primary underline min-h-[44px]">
                  Ver sus fichas <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : project?.fichas?.url && (
                <a className="inline-flex items-center gap-1.5 font-semibold text-primary underline min-h-[44px]" href={urlFicha(project, elegido.fichaInicial) || project.fichas.url} target="_blank" rel="noopener noreferrer">
                  Ver sus fichas <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
          {plano && (
            <div className="flex-1 overflow-auto overscroll-contain max-h-[78svh]">
              <div className={orientacion.calles ? 'px-9 py-8' : 'p-3'} style={{ width: `${zoom * 100}%` }}>
                <div className="relative w-full bg-white rounded shadow-sm" style={{ aspectRatio: String(plano.aspecto) }}>
                  {/* Calles alrededor del edificio y norte */}
                  {orientacion.calles && (() => {
                    const b = contornoEdificio(plano);
                    const cx = `${(b.x0 + b.x1) / 2}%`, cy = `${(b.y0 + b.y1) / 2}%`;
                    return (
                      <>
                        <Calle className="z-[5]" texto={orientacion.calles.arriba} left={cx} top={`calc(${b.y0}% - 14px)`} />
                        <Calle className="z-[5]" texto={orientacion.calles.abajo} left={cx} top={`calc(${b.y1}% + 14px)`} />
                        <Calle className="z-[5]" texto={orientacion.calles.izquierda} left={`calc(${b.x0}% - 14px)`} top={cy} angulo={-90} />
                        <Calle className="z-[5]" texto={orientacion.calles.derecha} left={`calc(${b.x1}% + 14px)`} top={cy} angulo={90} />
                      </>
                    );
                  })()}
                  {orientacion.tiene && <Brujula grados={orientacion.norteGrados} size={52} className="absolute left-[4%] top-[42%] z-10 pointer-events-none" />}
                  <img src={plano.img} alt={`Planta clave de ${elegido.alias}`} className="absolute inset-0 w-full h-full object-contain select-none" draggable="false" />
                  {plano.espacios.map(s => {
                    const [x, y, w, h] = s.caja;
                    const on = espacio?.ficha === s.ficha;
                    return (
                      <button
                        key={s.ficha}
                        type="button"
                        onClick={() => setEspacio(on ? null : s)}
                        aria-pressed={on}
                        aria-label={`${s.nombre}, ficha ${s.ficha}, ${s.fotos} fotos`}
                        title={`${s.nombre} · ${s.ficha}`}
                        className="absolute rounded-[2px] border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                        style={{
                          left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%`,
                          borderColor: on ? 'var(--brand, #7a3b1e)' : 'rgba(185, 28, 28, 0.55)',
                          background: on ? 'rgb(var(--brand-rgb, 122 59 30) / 0.35)' : 'rgba(185, 28, 28, 0.06)',
                          borderWidth: on ? 2 : 1
                        }}
                      />
                    );
                  })}
                  {verObra && puntosObra.map(pt => (
                    <button
                      key={pt.key}
                      type="button"
                      onClick={() => abrirPunto(pt)}
                      aria-label={`Punto ${textoUbicacion(pt.u)}: ${pt.fotos.length} ${pt.fotos.length === 1 ? 'foto' : 'fotos'}, la última del ${pt.fotos[pt.fotos.length - 1].date || 'sin fecha'}`}
                      title={`${textoUbicacion(pt.u)} · ${pt.fotos.length} fotos`}
                      className="absolute z-[6] -translate-x-1/2 -translate-y-full h-9 w-9 grid place-items-end justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
                      style={{ left: `${pt.u.x}%`, top: `${pt.u.y}%` }}
                    >
                      <MapPin className="h-7 w-7 text-red-600 fill-white drop-shadow" strokeWidth={2.5} aria-hidden="true" />
                      {pt.fotos.length > 1 && (
                        <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold grid place-items-center">{pt.fotos.length}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {plano && (
            <div className="absolute right-3 bottom-3 flex flex-col gap-1.5" role="group" aria-label="Zoom de la planta">
              <button type="button" aria-label="Acercar" onClick={() => setZoom(z => Math.min(4, z + 0.5))} className="h-11 w-11 grid place-items-center rounded-md bg-white border border-slate-300 text-slate-800 shadow-sm hover:border-primary"><Plus className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" aria-label="Alejar" onClick={() => setZoom(z => Math.max(1, z - 0.5))} className="h-11 w-11 grid place-items-center rounded-md bg-white border border-slate-300 text-slate-800 shadow-sm hover:border-primary"><Minus className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" aria-label="Ajustar" onClick={() => setZoom(1)} className="h-11 w-11 grid place-items-center rounded-md bg-white border border-slate-300 text-slate-800 shadow-sm hover:border-primary"><Maximize2 className="h-5 w-5" aria-hidden="true" /></button>
            </div>
          )}
        </div>

        {/* Espacio elegido */}
        <div className="min-h-[56px] px-4 py-2 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" aria-live="polite">
          {espacio ? (
            <div className="w-full flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <b className="text-slate-900">{espacio.nombre}</b>
                <span className="text-slate-600">Ficha {espacio.ficha} · {espacio.fotos} fotos</span>
                {fichaEspacio && enApp && (
                  <button type="button" onClick={() => abrirFicha(espacio.ficha)} className="ml-auto inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-md bg-primary text-white font-semibold hover:opacity-90">
                    Ver ficha completa <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                {fichaUrl && (
                  <a href={fichaUrl} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-md bg-primary text-white font-semibold hover:opacity-90">
                    Ver ficha <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                )}
              </div>
              {fichaEspacio && fichaEspacio.fotos.length > 0 && (
                <ol className="flex gap-2 overflow-x-auto pb-1" aria-label={`Fotos de ${espacio.nombre}`}>
                  {fichaEspacio.fotos.map((p, i) => (
                    <li key={p.n} className="shrink-0">
                      <button type="button" onClick={() => setVisor(i)} aria-label={`Ampliar foto F${String(p.n).padStart(2, '0')} de ${espacio.nombre}`}
                        className="relative block h-20 w-28 overflow-hidden rounded-md bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary">
                        <img src={fotoUrl(project, fichaEspacio.id, p.n, true)} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
                        <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[11px] font-bold text-white">F{String(p.n).padStart(2, '0')}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : (
            <span className="text-slate-600">{elegido?.description || 'Elige un nivel.'}</span>
          )}
        </div>
      </section>
      {visorObra && (
        <FotoLightbox fotos={visorObra.fotos} indice={visorObra.indice} onIndice={(i) => setVisorObra(v => ({ ...v, indice: i }))} onCerrar={() => setVisorObra(null)} />
      )}
      {visor !== null && fotosVisor.length > 0 && (
        <FotoLightbox fotos={fotosVisor} indice={visor} onIndice={setVisor} onCerrar={() => setVisor(null)} />
      )}
    </div>
  );
}
