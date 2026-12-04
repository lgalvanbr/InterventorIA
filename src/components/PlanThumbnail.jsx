import React from 'react';
import { useProject } from '../context/ProjectContext';
import { usePlanos, nivelDeFrente } from '../data/planos';

// Miniatura de la planta del nivel de un frente (proyectos de edificio), en lugar del mapa estático.
export default function PlanThumbnail({ frenteId, className = '', alt }) {
  const project = useProject();
  const { planos } = usePlanos();
  const nivel = nivelDeFrente(project, frenteId);
  const plano = planos?.niveles?.[nivel];

  if (!plano) {
    return (
      <div className={`w-full h-full grid place-items-center bg-slate-100 text-[11px] font-semibold text-slate-600 ${className}`}>
        {planos ? 'Sin planta clave' : 'Cargando planta…'}
      </div>
    );
  }
  return (
    <div className={`w-full h-full bg-white grid place-items-center ${className}`}>
      <div className="relative h-full max-w-full" style={{ aspectRatio: String(plano.aspecto) }}>
        <img src={plano.img} alt={alt || `Planta clave del nivel ${nivel}`} className="absolute inset-0 w-full h-full object-contain" loading="lazy" decoding="async" />
        {plano.espacios.map(s => (
          <span
            key={s.ficha}
            aria-hidden="true"
            className="absolute"
            style={{ left: `${s.caja[0]}%`, top: `${s.caja[1]}%`, width: `${s.caja[2]}%`, height: `${s.caja[3]}%`, background: 'rgb(var(--brand-rgb, 122 59 30) / 0.18)', outline: '1px solid rgb(var(--brand-rgb, 122 59 30) / 0.45)' }}
          />
        ))}
      </div>
    </div>
  );
}
