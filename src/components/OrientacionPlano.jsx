import React from 'react';

// Norte y calles que rodean el edificio, para orientarse en las plantas.
// grados: norte real respecto de "arriba" en la planta (horario +), tomado de la flecha de norte
// de las láminas de Revit. calles: { arriba, derecha, abajo, izquierda } según la planta sin girar.

// Brújula con la flecha al norte; la "N" siempre queda derecha para leerla
export function Brujula({ grados = 0, size = 44, className = '' }) {
  const r = size / 2;
  const rad = (grados * Math.PI) / 180;
  const nx = r + Math.sin(rad) * (r - 9), ny = r - Math.cos(rad) * (r - 9);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={`Norte: ${Math.round(((grados % 360) + 360) % 360)} grados desde arriba`}>
      <circle cx={r} cy={r} r={r - 1.5} fill="rgba(255,255,255,0.92)" stroke="#334155" strokeWidth="1.5" />
      <g transform={`rotate(${grados} ${r} ${r})`}>
        <polygon points={`${r},${5} ${r + 5},${r + 2} ${r},${r - 2} ${r - 5},${r + 2}`} fill="#b91c1c" />
        <polygon points={`${r},${size - 5} ${r + 5},${r - 2} ${r},${r + 2} ${r - 5},${r - 2}`} fill="#94a3b8" />
      </g>
      <text x={nx} y={ny} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(9, size * 0.22)} fontWeight="800" fill="#0f172a" style={{ paintOrder: 'stroke' }} stroke="#fff" strokeWidth="3">N</text>
    </svg>
  );
}

// Nombre de una calle sobre la planta (posición del centro en % y ángulo del texto)
export function Calle({ texto, left, top, angulo = 0, className = '' }) {
  if (!texto) return null;
  return (
    <span
      aria-hidden="true"
      className={`absolute whitespace-nowrap ${className} pointer-events-none rounded bg-white/85 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 shadow-sm`}
      style={{ left, top, transform: `translate(-50%, -50%) rotate(${angulo}deg)` }}
    >
      {texto}
    </span>
  );
}
