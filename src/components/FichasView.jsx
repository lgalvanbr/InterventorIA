import React, { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useProject } from '../context/ProjectContext';

// Registro fotográfico del proyecto (p. ej. fichas de Revit por niveles del Edificio Pedro A. López).
// La app de fichas es independiente (config.fichas.url); aquí se muestra embebida y cada nivel
// (frente con fichaInicial) salta a su primera ficha con #F###.
export default function FichasView({ initialFrenteId = null }) {
  const project = useProject();
  const fichas = project?.fichas;
  const niveles = useMemo(
    () => (project?.contratos || []).flatMap(c => (c.frentes || []).map((f, i) => ({
      id: `${c.prefijo}_${i + 1}`,
      nombre: f.alias || f.eje,
      ficha: f.fichaInicial
    }))).filter(n => n.ficha),
    [project]
  );
  const inicial = niveles.find(n => n.id === initialFrenteId) || null;
  const [activo, setActivo] = useState(inicial?.id || null);

  if (!fichas?.url) {
    return <div className="p-8 text-sm text-slate-600">Este proyecto no tiene registro fotográfico configurado.</div>;
  }

  const base = fichas.url.split('#')[0];
  const ficha = niveles.find(n => n.id === activo)?.ficha;
  const src = ficha ? `${base}#${ficha}` : base;

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 md:p-6 gap-3" style={{ minHeight: 'calc(100svh - 64px)' }}>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-black font-headline tracking-tight text-slate-900">{fichas.titulo || 'Registro fotográfico'}</h2>
          <p className="text-sm text-slate-600">
            {[fichas.codigo, fichas.resumen].filter(Boolean).join(' · ')}
          </p>
        </div>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary self-start lg:self-auto"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Abrir en pestaña nueva
        </a>
      </div>

      {niveles.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Ir a las fichas de un nivel">
          {niveles.map(n => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActivo(n.id)}
              aria-pressed={activo === n.id}
              className={`shrink-0 min-h-[44px] px-4 rounded-full border text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                activo === n.id ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300 hover:border-primary'
              }`}
            >
              {n.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-[70svh] rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm">
        <iframe
          src={src}
          title={`${fichas.titulo || 'Registro fotográfico'} – ${project.nombre}`}
          className="w-full h-full min-h-[70svh] block"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
}
