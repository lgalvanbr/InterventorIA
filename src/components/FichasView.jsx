import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileImage, Search, ExternalLink } from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { useFichas, fotoUrl, laminaUrl, COLOR_ESTADO, CORTO_ESTADO } from '../data/fichas';
import FotoLightbox from './FotoLightbox';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Registro fotográfico dentro de InterventorIA: fichas en secuencia (F000…F213) agrupadas por
// nivel, con sus fotos anidadas, filtro por estado y visor a pantalla completa.
export default function FichasView({ fichaInicial = null }) {
  const project = useProject();
  const meta = project?.fichas || {};
  const { fichas: datos, error } = useFichas();

  const [fichaId, setFichaId] = useState(fichaInicial);
  const [grupo, setGrupo] = useState(null);
  const [estado, setEstado] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [visor, setVisor] = useState(null); // { fotos, indice }

  // Ficha inicial: la pedida desde otra vista, o la primera del sótano
  useEffect(() => {
    if (!datos) return;
    const pedida = fichaInicial && datos.porId[fichaInicial];
    const f = pedida || datos.fichas.find(x => x.grupo === 'SOTANO') || datos.fichas[0];
    setFichaId(f.id);
    setGrupo(f.grupo);
  }, [datos, fichaInicial]);

  const ficha = datos?.porId[fichaId] || null;

  // Deja visible en la lista la ficha actual (desplaza solo la lista, no la página)
  const listaRef = useRef(null);
  useEffect(() => {
    const ul = listaRef.current;
    const it = ul?.querySelector('[aria-current="true"]');
    if (!ul || !it) return;
    const a = ul.getBoundingClientRect(), b = it.getBoundingClientRect();
    if (b.top < a.top) ul.scrollTop += b.top - a.top - 8;
    else if (b.bottom > a.bottom) ul.scrollTop += b.bottom - a.bottom + 8;
  }, [fichaId, grupo]);

  // Fichas del grupo, filtradas por búsqueda y estado
  const lista = useMemo(() => {
    if (!datos || !grupo) return [];
    const q = norm(busqueda.trim());
    // Con búsqueda se buscan todas las fichas; sin ella, las del nivel elegido
    return datos.fichas.filter(f => q || f.grupo === grupo)
      .filter(f => !q || norm(`${f.id} ${f.titulo}`).includes(q) || f.fotos.some(p => norm(p.texto).includes(q)))
      .filter(f => !estado || f.fotos.some(p => p.estados.includes(estado)));
  }, [datos, grupo, busqueda, estado]);

  // Conteo de fotos por estado en el grupo (para los filtros)
  const conteo = useMemo(() => {
    const c = {};
    (datos?.fichas || []).filter(f => f.grupo === grupo).forEach(f => f.fotos.forEach(p => p.estados.forEach(k => { c[k] = (c[k] || 0) + 1; })));
    return c;
  }, [datos, grupo]);

  // Secuencia completa para anterior / siguiente (cruza de un nivel al otro)
  const pos = datos && ficha ? datos.fichas.findIndex(f => f.id === ficha.id) : -1;
  const ir = (f) => { if (!f) return; setFichaId(f.id); setGrupo(f.grupo); };

  if (!meta.datos) return <div className="p-8 text-sm text-slate-700">Este proyecto no tiene registro fotográfico configurado.</div>;
  if (error) return <div className="p-8 text-sm text-slate-700">No se pudieron cargar las fichas ({error}).</div>;
  if (!datos || !ficha) return <div className="p-8 text-sm text-slate-600">Cargando fichas…</div>;

  const fotosVisor = ficha.fotos.map(p => ({
    src: fotoUrl(project, ficha.id, p.n),
    srcPequena: fotoUrl(project, ficha.id, p.n, true),
    titulo: `${ficha.id} · ${ficha.titulo} · F${String(p.n).padStart(2, '0')}`,
    texto: p.texto
  }));
  const nombreGrupo = (g) => datos.grupos.find(x => x.id === g)?.nombre || g;
  const chip = 'shrink-0 min-h-[44px] px-4 rounded-full border text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

  return (
    <div className="flex-1 p-3 md:p-6 flex flex-col gap-4 max-w-[1600px] mx-auto w-full">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-2">
        <div>
          <h2 className="text-xl md:text-2xl font-black font-headline tracking-tight text-slate-900">{meta.titulo || 'Registro fotográfico'}</h2>
          <p className="text-sm text-slate-600">{[meta.codigo, meta.resumen].filter(Boolean).join(' · ')}</p>
        </div>
        <label className="relative w-full md:w-80">
          <span className="sr-only">Buscar en las fichas</span>
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar: S17, humedad, granito…"
            className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-300 text-base md:text-sm focus:border-primary focus:ring-primary"
          />
        </label>
      </header>

      {/* Niveles */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Nivel">
        {datos.grupos.map(g => (
          <button key={g.id} type="button" aria-pressed={grupo === g.id}
            onClick={() => { setGrupo(g.id); const f = datos.fichas.find(x => x.grupo === g.id); if (f) setFichaId(f.id); }}
            className={`${chip} ${grupo === g.id ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300 hover:border-primary'}`}>
            {g.nombre}
          </button>
        ))}
      </div>

      {/* Estados */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Filtrar por estado">
        {Object.entries(datos.estados).map(([k, nombre]) => (
          <button key={k} type="button" aria-pressed={estado === k} title={nombre}
            onClick={() => setEstado(estado === k ? null : k)}
            className={`shrink-0 min-h-[44px] px-3 rounded-full border text-sm inline-flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${estado === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR_ESTADO[k] }} aria-hidden="true" />
            {CORTO_ESTADO[k]}
            <span className={`text-xs tabular-nums ${estado === k ? 'text-white/80' : 'text-slate-500'}`}>{conteo[k] || 0}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 items-start">
        {/* Secuencia de fichas del nivel */}
        <nav aria-label={busqueda.trim() ? 'Resultados de la búsqueda' : `Fichas de ${nombreGrupo(grupo)}`} className="lg:sticky lg:top-4">
          <label className="lg:hidden block">
            <span className="sr-only">Ficha</span>
            <select value={ficha.id} onChange={(e) => ir(datos.porId[e.target.value])} className="w-full min-h-[44px] rounded-lg border-slate-300 text-base">
              {(lista.some(f => f.id === ficha.id) ? lista : [ficha, ...lista]).map(f => (
                <option key={f.id} value={f.id}>{f.id} · {f.titulo} ({f.fotos.length} fotos)</option>
              ))}
            </select>
          </label>
          <ul ref={listaRef} className="hidden lg:block max-h-[calc(100svh-120px)] overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {lista.length === 0 && <li className="p-4 text-sm text-slate-600">Sin fichas con este filtro.</li>}
            {lista.map(f => {
              const activa = f.id === ficha.id;
              const est = [...new Set(f.fotos.flatMap(p => p.estados))];
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => ir(f)} aria-current={activa ? 'true' : undefined}
                    className={`w-full min-h-[44px] text-left px-3 py-2 flex items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${activa ? 'bg-primary/10' : 'hover:bg-slate-50'}`}>
                    <span className={`text-xs font-bold tabular-nums ${activa ? 'text-primary' : 'text-slate-500'}`}>{f.id}</span>
                    <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate">{f.titulo}</span>
                    <span className="flex gap-0.5" aria-hidden="true">
                      {est.slice(0, 4).map(k => <span key={k} className="h-2 w-2 rounded-full" style={{ background: COLOR_ESTADO[k] }} />)}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">{f.fotos.length}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Ficha con sus fotos */}
        <article className="rounded-xl border border-slate-200 bg-white p-3 md:p-5 min-w-0" aria-labelledby="ficha-titulo">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
            <div className="flex-1 min-w-[200px]">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{ficha.id} · {nombreGrupo(ficha.grupo)}{ficha.fecha ? ` · ${ficha.fecha}` : ''}</p>
              <h3 id="ficha-titulo" className="text-xl font-black text-slate-900">{ficha.titulo}</h3>
            </div>
            <button type="button" onClick={() => setVisor({ fotos: [{ src: laminaUrl(project, ficha.id), titulo: `Lámina ${ficha.id} · ${ficha.titulo}` }], indice: 0 })}
              className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:border-primary">
              <FileImage className="h-4 w-4" aria-hidden="true" /> Ver lámina
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => ir(datos.fichas[pos - 1])} disabled={pos <= 0} aria-label="Ficha anterior"
                className="h-11 w-11 grid place-items-center rounded-lg border border-slate-300 text-slate-700 hover:border-primary disabled:opacity-40"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
              <button type="button" onClick={() => ir(datos.fichas[pos + 1])} disabled={pos >= datos.fichas.length - 1} aria-label="Ficha siguiente"
                className="h-11 w-11 grid place-items-center rounded-lg border border-slate-300 text-slate-700 hover:border-primary disabled:opacity-40"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
            </div>
          </div>

          {ficha.fotos.length === 0 ? (
            <p className="text-sm text-slate-600">Esta lámina no tiene fotos de registro (portada o plano general). Usa “Ver lámina”.</p>
          ) : (
            <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {ficha.fotos.map((p, i) => {
                const atenuada = estado && !p.estados.includes(estado);
                return (
                  <li key={p.n} className={`flex flex-col gap-2 transition-opacity motion-reduce:transition-none ${atenuada ? 'opacity-35' : ''}`}>
                    <button type="button" onClick={() => setVisor({ fotos: fotosVisor, indice: i })}
                      aria-label={`Ampliar foto F${String(p.n).padStart(2, '0')}`}
                      className="relative block w-full aspect-[4/3] overflow-hidden rounded-lg bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                      <img src={fotoUrl(project, ficha.id, p.n, true)} alt="" loading={i < 3 ? 'eager' : 'lazy'} decoding="async"
                        className="absolute inset-0 w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none" />
                      <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-xs font-bold text-white">F{String(p.n).padStart(2, '0')}</span>
                    </button>
                    <p className="text-sm text-slate-700 leading-snug">{p.texto}</p>
                    {p.estados.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5" aria-label="Estados">
                        {p.estados.map(k => (
                          <li key={k} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                            <span className="h-2 w-2 rounded-full" style={{ background: COLOR_ESTADO[k] }} aria-hidden="true" />{CORTO_ESTADO[k]}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {meta.url && (
            <p className="mt-5 text-xs text-slate-500">
              También disponible en la <a href={`${meta.url.split('#')[0]}#${ficha.id}`} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1">app de fichas <ExternalLink className="h-3 w-3" aria-hidden="true" /></a>.
            </p>
          )}
        </article>
      </div>

      {visor && <FotoLightbox fotos={visor.fotos} indice={visor.indice} onIndice={(i) => setVisor(v => ({ ...v, indice: i }))} onCerrar={() => setVisor(null)} />}
    </div>
  );
}
