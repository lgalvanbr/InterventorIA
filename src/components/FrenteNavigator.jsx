import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Link2, Check } from 'lucide-react';
import { progressColor } from './LandingHero';
import { useProject } from '../context/ProjectContext';
import { contractShortName } from '../data/projectConfig';
import { shareUrl } from '../data/projectSession';

// Monta su contenido solo cuando se acerca a la pantalla (y lo deja montado después).
// Al imprimir se montan todos para que el informe salga completo.
export function LazyMount({ children, minHeight = 640 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) setVisible(true);
    }, { rootMargin: '800px 0px' });
    io.observe(el);
    const onPrint = () => setVisible(true);
    window.addEventListener('beforeprint', onPrint);
    return () => {
      io.disconnect();
      window.removeEventListener('beforeprint', onPrint);
    };
  }, [visible]);

  if (visible) return children;
  return <div ref={ref} style={{ minHeight }} className="rounded-xl border border-slate-200 bg-white/60" aria-hidden="true" />;
}

/**
 * Selector de frentes para la vista "Frente a frente": tira de frentes agrupada por contrato
 * (color según avance, punto ámbar si no reportó esta semana), anterior/siguiente y flechas del teclado.
 */
export default function FrenteNavigator({ frentes, selectedId, onSelect, missingIds, onCopyLink, copied, copyTitle }) {
  const project = useProject();
  const contractOf = (f) => contractShortName(project, f.id) || f.projectName || 'Frentes';
  const index = frentes.findIndex(f => f.id === selectedId);
  const current = frentes[index];
  const stripRef = useRef(null);

  const step = (delta) => {
    if (!frentes.length) return;
    const i = index < 0 ? 0 : (index + delta + frentes.length) % frentes.length;
    onSelect(frentes[i].id);
  };

  // Flechas del teclado (si no se está escribiendo en un campo)
  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Mantener visible en la tira el frente seleccionado
  useEffect(() => {
    const chip = stripRef.current?.querySelector(`[data-frente-id="${CSS.escape(String(selectedId))}"]`);
    chip?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selectedId]);

  // Grupos por contrato, en el orden en que llegan los frentes
  const groups = [];
  frentes.forEach(f => {
    const label = contractOf(f);
    let g = groups.find(x => x.label === label);
    if (!g) { g = { label, items: [] }; groups.push(g); }
    g.items.push(f);
  });

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-3 mb-5 sticky top-2 z-20 no-print">
      <div className="flex items-center gap-2 mb-2">
        <button type="button" onClick={() => step(-1)} aria-label="Frente anterior" title="Frente anterior (←)"
          className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0">
          <ChevronLeft size={18} />
        </button>
        <div className="flex-1 min-w-0 text-center">
          <p className="text-sm font-extrabold text-slate-900 truncate">
            {current ? `${current.alias || `Frente ${current.frente}`}${current.eje ? ` · ${current.eje}` : ''}` : 'Elige un frente'}
          </p>
          <p className="text-[11px] text-slate-500">
            {current ? `${index + 1} de ${frentes.length} · ${contractOf(current)}` : `${frentes.length} frentes`}
          </p>
        </div>
        <button type="button" onClick={() => step(1)} aria-label="Frente siguiente" title="Frente siguiente (→)"
          className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0">
          <ChevronRight size={18} />
        </button>
        {onCopyLink && (
          <button type="button" onClick={onCopyLink} title={copyTitle}
            className={`h-9 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 border ${copied ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-700'}`}>
            {copied ? <Check size={14} /> : <Link2 size={14} />}
            <span className="hidden sm:inline">{copied ? 'Enlace copiado' : 'Copiar enlace'}</span>
          </button>
        )}
      </div>

      <div ref={stripRef} className="flex gap-4 overflow-x-auto pb-1" role="listbox" aria-label="Frentes">
        {groups.map(g => (
          <div key={g.label} className="shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">{g.label}</p>
            <div className="flex gap-1">
              {g.items.map(f => {
                const selected = f.id === selectedId;
                const progress = Math.max(0, Math.min(100, Number(f.progress) || 0));
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-frente-id={f.id}
                    onClick={() => onSelect(f.id)}
                    title={`Frente ${f.frente} · ${f.eje || ''} · ${progress} %${missingIds?.has(f.id) ? ' · sin reporte esta semana' : ''}`}
                    className={`relative w-10 rounded-md border text-[11px] font-bold tabular-nums pt-1 pb-1.5 transition-colors ${
                      selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {f.frente}
                    <span className="absolute left-1 right-1 bottom-0.5 h-1 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
                      <span className="block h-full" style={{ width: `${Math.max(progress, 4)}%`, background: progressColor(progress) }} />
                    </span>
                    {missingIds?.has(f.id) && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#f2b705] border border-white" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const readHashFrente = () => {
  const m = /(?:^#|&)frente=([^&]+)/.exec(window.location.hash || '');
  return m ? decodeURIComponent(m[1]) : '';
};

/**
 * Vista "Frente a frente": guarda su propio frente seleccionado para que cambiar de frente
 * solo vuelva a dibujar el navegador y la tarjeta, no todo el tablero.
 * El padre puede abrir un frente con ref.current.open(id). El frente queda en la dirección (#frente=...).
 */
export const FrenteFocusView = forwardRef(function FrenteFocusView({ frentes, missingIds, renderCard, filterHash = '', filterLabel = '' }, ref) {
  const [selectedId, setSelectedId] = useState(readHashFrente);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef(null);
  const current = frentes.find(f => f.id === selectedId) || frentes[0];

  useImperativeHandle(ref, () => ({
    open(id) {
      setSelectedId(id);
      setTimeout(() => containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  }), []);

  // Un enlace con otro #frente=... en la misma página (sin recargar) también abre ese frente
  useEffect(() => {
    const onHash = () => { const id = readHashFrente(); if (id) setSelectedId(id); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const hashFor = (f) => `frente=${encodeURIComponent(f.id)}${filterHash ? `&${filterHash}` : ''}`;

  useEffect(() => {
    if (!current) return;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${hashFor(current)}`);
  }, [current, filterHash]); // eslint-disable-line react-hooks/exhaustive-deps

  // Enlace de solo consulta (modo contratista) a este frente con el filtro de fotos actual
  const copyLink = async () => {
    const link = `${shareUrl('contractor')}#${hashFor(current)}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt('Copia este enlace:', link);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!current) {
    return (
      <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl p-6 text-center">
        Ningún frente coincide con los filtros.
      </p>
    );
  }
  return (
    <div ref={containerRef} className="scroll-mt-4">
      <FrenteNavigator
        frentes={frentes}
        selectedId={current.id}
        onSelect={setSelectedId}
        missingIds={missingIds}
        onCopyLink={copyLink}
        copied={copied}
        copyTitle={`Copiar enlace de solo consulta a este frente (fotos: ${filterLabel})`}
      />
      <div className="max-w-4xl mx-auto">{renderCard(current)}</div>
    </div>
  );
});
