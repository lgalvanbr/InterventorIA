import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Upload, Link2, ExternalLink, Loader2, AlertCircle, Plus, Copy, Check, FileSpreadsheet, Share2, UserRound, Paperclip } from 'lucide-react';
import appsScriptTemplate from '../../scripts/apps-script/InterventorIA.gs?raw';
import { useProject } from '../context/ProjectContext';
import { apiPath, CURRENT_PROJECT_ID } from '../data/projectSession';
import { todayLocalIso } from '../utils/dates';
import {
  withComputedStatus,
  rowsToRecords,
  DEFAULT_PLAZO_DIAS_HABILES,
  safeUrl,
  classifyComponente,
  autoRespuestaLabel,
  reglasComponente,
  nombresComponentes,
  displayName
} from '../data/correspondencia';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const shortDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`;
};

const SITUACION = {
  vencido: { label: 'Vencido', cls: 'bg-red-100 text-red-800' },
  'por-vencer': { label: 'Por vencer', cls: 'bg-amber-100 text-amber-900' },
  pendiente: { label: 'Por responder', cls: 'bg-blue-100 text-blue-800' },
  respondido: { label: 'Respondido', cls: 'bg-emerald-100 text-emerald-800' },
  informativo: { label: 'Informativo', cls: 'bg-slate-100 text-slate-600' },
  historico: { label: 'Histórico', cls: 'bg-slate-100 text-slate-500' },
  enviado: { label: 'Enviado', cls: 'bg-slate-100 text-slate-600' }
};
const PARTES = { contratista: 'Contratista', entidad: 'Entidad', otro: 'Otro' };

const FILTROS = [
  { id: 'abiertos', label: 'Por responder', match: i => ['vencido', 'por-vencer', 'pendiente'].includes(i.situacion) },
  { id: 'vencido', label: 'Vencidos', match: i => i.situacion === 'vencido' },
  { id: 'respondido', label: 'Respondidos', match: i => i.situacion === 'respondido' },
  { id: 'informativo', label: 'Informativos', match: i => i.situacion === 'informativo' },
  { id: 'historico', label: 'Histórico', match: i => i.situacion === 'historico' },
  { id: 'enviado', label: 'Enviados', match: i => i.situacion === 'enviado' },
  { id: 'todos', label: 'Todos', match: () => true }
];

function plazoText(item) {
  if (item.diasRestantes == null) return '';
  if (item.situacion === 'vencido') {
    const d = Math.abs(item.diasRestantes);
    return d === 0 ? 'Venció el ' + shortDate(item.plazo) : `Vencido hace ${d} día${d === 1 ? '' : 's'} hábil${d === 1 ? '' : 'es'}`;
  }
  if (item.diasRestantes === 0) return 'Vence hoy';
  return `${item.diasRestantes} día${item.diasRestantes === 1 ? '' : 's'} hábil${item.diasRestantes === 1 ? '' : 'es'}`;
}

const timeAgo = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
};

export default function CorrespondenciaView({ projects = [], isContractorMode }) {
  const project = useProject();
  // Componentes del proyecto (obra vial por defecto; reglas propias en config.correspondencia.componentes)
  const reglas = useMemo(() => reglasComponente(project), [project]);
  const COMPONENTES = useMemo(() => nombresComponentes(project), [project]);
  const plazoDias = project?.correspondencia?.plazoDiasHabiles || DEFAULT_PLAZO_DIAS_HABILES;
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('abiertos');
  const [parte, setParte] = useState('todas');
  const [componente, setComponente] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [responsable, setResponsable] = useState('todos'); // 'todos' | 'sin' | nombre
  const [selectedId, setSelectedId] = useState(null);
  const [modal, setModal] = useState(null); // 'importar' | 'conectar' | 'nuevo' | 'informe'
  const hoy = todayLocalIso();

  const load = useCallback(async () => {
    try {
      const res = await fetch(apiPath('/api/correspondencia'));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setDoc(data);
      setError('');
    } catch (err) {
      setError(`No se pudo cargar la correspondencia (${err.message}).`);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Pistas para clasificar entidad / contratista (configuración del proyecto)
  const hints = useMemo(() => ({
    entidad: [project?.contratante, ...(project?.correspondencia?.dominiosEntidad || [])].filter(Boolean),
    contratista: [...(project?.contratos || []).map(c => c.contratista), ...(project?.correspondencia?.dominiosContratista || [])].filter(Boolean)
  }), [project]);

  const items = useMemo(
    () => withComputedStatus(doc?.items || [], { hoy, plazoDias, hints, reglas, corr: project?.correspondencia, inicioSeguimiento: project?.correspondencia?.inicioSeguimiento || '' })
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
    [doc, hoy, plazoDias, hints, reglas, project]
  );

  const counts = useMemo(() => ({
    vencido: items.filter(i => i.situacion === 'vencido').length,
    porVencer: items.filter(i => i.situacion === 'por-vencer').length,
    abiertos: items.filter(i => ['vencido', 'por-vencer', 'pendiente'].includes(i.situacion)).length,
    respondidosMes: items.filter(i => i.situacion === 'respondido' && (i.respuesta?.fecha || i.respuestaAuto?.fecha || '').slice(0, 7) === hoy.slice(0, 7)).length
  }), [items, hoy]);

  const visible = useMemo(() => {
    const f = FILTROS.find(x => x.id === filtro) || FILTROS[0];
    const term = busqueda.trim().toLowerCase();
    return items.filter(i =>
      f.match(i) &&
      (parte === 'todas' || i.parte === parte) &&
      (componente === 'todos' || (i.componente || '').startsWith(componente)) &&
      (responsable === 'todos' || (responsable === 'sin' ? !i.responsable : i.responsable === responsable)) &&
      (!term || [i.asunto, i.remitente, i.destinatario, i.radicado, i.resumen, i.responsable].some(v => (v || '').toLowerCase().includes(term)))
    );
  }, [items, filtro, parte, componente, responsable, busqueda]);

  // Responsables: los del proyecto y los ya asignados
  const responsables = useMemo(() => [...new Set([
    ...(project?.correspondencia?.responsables || []).map(r => (typeof r === 'string' ? r : r?.nombre)).filter(Boolean),
    ...items.map(i => i.responsable).filter(Boolean)
  ])].sort((a, b) => a.localeCompare(b, 'es')), [project, items]);

  const allFrentes = useMemo(() => projects.flatMap(p => p.frentes || []), [projects]);
  const frenteLabel = (id) => {
    const f = allFrentes.find(x => x.id === id);
    return f ? `Frente ${f.frente}` : id;
  };

  const save = async (payload, { fuente } = {}) => {
    const res = await fetch(apiPath('/api/correspondencia'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: payload, ...(fuente ? { fuente } : {}) })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    setDoc(prev => ({ ...prev, items: data.items, sincronizacion: data.sincronizacion ?? prev?.sincronizacion }));
    return data;
  };

  const selected = items.find(i => i.id === selectedId) || null;

  return (
    <div className="flex-1 px-4 py-6 sm:px-8 max-w-6xl mx-auto w-full">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900" style={{ fontFamily: "'Archivo', sans-serif", fontStretch: '80%' }}>Correspondencia</h1>
          <p className="text-sm text-slate-500 mt-1">
            Oficios y correos con el contratista y la entidad. Plazo de respuesta: {plazoDias} días hábiles.
            {project?.correspondencia?.inicioSeguimiento && ` Seguimiento desde el ${shortDate(project.correspondencia.inicioSeguimiento)}; lo anterior queda como histórico.`}
          </p>
          {doc?.sincronizacion && (
            <p className="text-xs text-slate-400 mt-1">
              Última sincronización {timeAgo(doc.sincronizacion.fecha)} desde {doc.sincronizacion.fuente === 'apps-script' ? 'Gmail' : doc.sincronizacion.fuente} ({doc.sincronizacion.recibidos} registros).
            </p>
          )}
        </div>
        {!isContractorMode && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setModal('nuevo')} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-3 py-2 text-sm font-semibold"><Plus size={16} /> Registrar oficio</button>
            <button type="button" onClick={() => setModal('importar')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><Upload size={16} /> Importar Excel</button>
            <button type="button" onClick={() => setModal('conectar')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><Link2 size={16} /> Conectar Gmail</button>
            <button type="button" onClick={() => setModal('informe')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><FileSpreadsheet size={16} /> Exportar para informe</button>
          </div>
        )}
      </header>

      {error && <p role="alert" className="mb-4 text-sm font-semibold text-red-700 flex gap-1.5"><AlertCircle size={16} className="mt-0.5" />{error}</p>}

      {doc && <QuickCopyBar items={items} sincronizacion={doc.sincronizacion} />}

      {/* Resumen: lo que exige acción primero */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[
          { key: 'vencido', n: counts.vencido, label: 'vencidos sin respuesta', tone: 'text-red-700', filter: 'vencido' },
          { key: 'por-vencer', n: counts.porVencer, label: 'vencen hoy o mañana', tone: 'text-amber-700', filter: 'abiertos' },
          { key: 'abiertos', n: counts.abiertos, label: 'por responder en total', tone: 'text-slate-900', filter: 'abiertos' },
          { key: 'mes', n: counts.respondidosMes, label: 'respondidos este mes', tone: 'text-emerald-700', filter: 'respondido' }
        ].map(c => (
          <button
            key={c.key}
            type="button"
            onClick={() => setFiltro(c.filter)}
            className="text-left rounded-xl bg-white border border-slate-200 px-4 py-3 hover:border-slate-300"
          >
            <span className={`block text-3xl font-bold tabular-nums ${c.tone}`} style={{ fontFamily: "'Archivo', sans-serif", fontStretch: '80%' }}>{c.n}</span>
            <span className="block text-xs text-slate-500">{c.label}</span>
          </button>
        ))}
      </section>

      <section className="bg-white rounded-xl border border-slate-200">
        <div className="p-3 border-b border-slate-100 flex flex-col lg:flex-row gap-2 lg:items-center">
          <div className="flex gap-1 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {FILTROS.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                aria-pressed={filtro === f.id}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${filtro === f.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2 lg:ml-auto">
            <select value={componente} onChange={(e) => setComponente(e.target.value)} className="rounded-lg border-slate-300 text-sm" aria-label="Componente">
              <option value="todos">Todos los componentes</option>
              {COMPONENTES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={responsable} onChange={(e) => setResponsable(e.target.value)} className="rounded-lg border-slate-300 text-sm" aria-label="Responsable">
              <option value="todos">Todos los responsables</option>
              <option value="sin">Sin responsable</option>
              {responsables.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={parte} onChange={(e) => setParte(e.target.value)} className="rounded-lg border-slate-300 text-sm" aria-label="Parte">
              <option value="todas">Contratista y entidad</option>
              <option value="contratista">Contratista</option>
              <option value="entidad">Entidad</option>
              <option value="otro">Otros</option>
            </select>
            <div className="relative flex-1 lg:w-64">
              <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Asunto, remitente o radicado" className="w-full rounded-lg border-slate-300 pl-8 text-sm" />
            </div>
          </div>
        </div>

        {!doc && !error && <p className="p-6 text-sm text-slate-500">Cargando…</p>}
        {doc && visible.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500">
            {items.length === 0
              ? <>Aún no hay correspondencia. Conecta tu hoja de Google o importa el Excel para empezar.</>
              : <>No hay registros con este filtro.</>}
          </div>
        )}

        <ul className="divide-y divide-slate-100">
          {visible.map(i => {
            const st = SITUACION[i.situacion];
            return (
              <li key={i.id}>
                <button type="button" onClick={() => setSelectedId(i.id)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                  <span className="sm:w-36 shrink-0 flex sm:flex-col gap-2 sm:gap-0.5 items-center sm:items-start">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                    <span className="text-xs text-slate-500">{plazoText(i)}</span>
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{i.asunto || '(sin asunto)'}</span>
                    <span className="block text-xs text-slate-500 truncate">
                      {i.tipo === 'enviado' ? `Para ${i.destinatario}` : i.remitente}
                      {i.radicado && ` · Rad. ${i.radicado}`}
                      {i.frentes?.length > 0 && ` · ${i.frentes.map(frenteLabel).join(', ')}`}
                    </span>
                  </span>
                  <span className="shrink-0 flex items-center gap-3 text-xs text-slate-500">
                    {i.responsable && <span className="inline-flex items-center gap-1 rounded bg-primary/10 text-primary font-semibold px-1.5 py-0.5"><UserRound size={12} aria-hidden="true" />{i.responsable}</span>}
                    {i.componente && <span className="rounded bg-slate-100 px-1.5 py-0.5 hidden md:inline">{i.componente}</span>}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">{PARTES[i.parte]}</span>
                    <span className="w-14 text-right">{shortDate(i.fecha)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {selected && (
        <DetailPanel
          item={selected}
          frentes={allFrentes}
          responsables={responsables}
          readOnly={isContractorMode}
          onClose={() => setSelectedId(null)}
          onSave={async (changes) => {
            const { situacion: _s, diasRestantes: _d, plazo: _p, respuestaAuto: _r, ...stored } = selected;
            await save([{ ...stored, ...changes }]);
          }}
        />
      )}
      {modal === 'importar' && <ImportModal onClose={() => setModal(null)} onImport={(rows) => save(rows, { fuente: 'excel' })} />}
      {modal === 'conectar' && <ConnectModal onClose={() => setModal(null)} projectName={project?.nombre} correspondencia={project?.correspondencia} />}
      {modal === 'informe' && <ReportModal items={items} onClose={() => setModal(null)} />}
      {modal === 'nuevo' && (
        <NewItemModal
          onClose={() => setModal(null)}
          onCreate={async (raw) => {
            const data = await save([raw]);
            setModal(null);
            const created = data.items.find(i => i.asunto === raw.asunto && i.fecha === raw.fecha);
            if (created) setSelectedId(created.id);
          }}
        />
      )}
    </div>
  );
}

function Overlay({ children, onClose, side = false, label }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex" onClick={onClose}>
      <div
        role="dialog"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className={side
          ? 'ml-auto h-full w-full max-w-lg bg-white shadow-2xl flex flex-col'
          : 'm-auto w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl flex flex-col mx-4'}
      >
        {children}
      </div>
    </div>
  );
}

function PanelHeader({ title, subtitle, onClose }) {
  return (
    <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      <button type="button" onClick={onClose} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center shrink-0" aria-label="Cerrar"><X size={18} /></button>
    </div>
  );
}

const fieldCls = 'w-full rounded-lg border-slate-300 text-sm';

function DetailPanel({ item, frentes, responsables = [], readOnly, onClose, onSave }) {
  const project = useProject();
  const reglas = reglasComponente(project);
  const COMPONENTES = nombresComponentes(project);
  const [form, setForm] = useState({
    parte: item.parte,
    componente: item.componente || classifyComponente(item.asunto, item.cuerpo, reglas),
    requiereRespuesta: item.requiereRespuesta,
    fechaLimite: item.fechaLimite || '',
    frentes: item.frentes || [],
    notas: item.notas || '',
    responsable: item.responsable || '',
    respuestaFecha: item.respuesta?.fecha || '',
    respuestaRadicado: item.respuesta?.radicado || ''
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (extra = {}) => {
    setSaving(true);
    setMsg('');
    try {
      const respuesta = form.respuestaFecha || form.respuestaRadicado
        ? { fecha: form.respuestaFecha, radicado: form.respuestaRadicado }
        : null;
      await onSave({
        parte: form.parte,
        componente: form.componente,
        requiereRespuesta: form.requiereRespuesta,
        fechaLimite: form.fechaLimite,
        frentes: form.frentes,
        notas: form.notas,
        responsable: form.responsable.trim(),
        respuesta,
        // Sin respuesta registrada se deja en automático ('') para no anular la respuesta detectada en el hilo
        estado: respuesta?.fecha ? 'respondido' : (form.requiereRespuesta ? (item.estado === 'pendiente' ? 'pendiente' : '') : 'informativo'),
        ...extra
      });
      setMsg('Guardado');
    } catch (err) {
      setMsg(`No se pudo guardar: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Overlay onClose={onClose} side label="Detalle de correspondencia">
      <PanelHeader title={item.asunto || '(sin asunto)'} subtitle={`${item.tipo === 'enviado' ? 'Enviado' : 'Recibido'} el ${shortDate(item.fecha)}${item.radicado ? `, radicado ${item.radicado}` : ''}`} onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4 text-sm">
        <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5">
          <dt className="text-slate-500">De</dt><dd className="break-words">{item.remitente || '—'}</dd>
          <dt className="text-slate-500">Para</dt><dd className="break-words">{item.destinatario || '—'}</dd>
          {item.copia && (<><dt className="text-slate-500">Con copia</dt><dd className="break-words">{item.copia}</dd></>)}
          {item.adjuntosNombres && (<><dt className="text-slate-500">Adjuntos</dt><dd className="break-words flex gap-1"><Paperclip size={14} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />{item.adjuntosNombres}</dd></>)}
          <dt className="text-slate-500">Plazo</dt><dd>{item.plazo ? `${shortDate(item.plazo)} (${plazoText(item) || SITUACION[item.situacion].label})` : '—'}</dd>
          <dt className="text-slate-500">Origen</dt><dd>{item.origen === 'apps-script' ? 'Gmail (Apps Script)' : item.origen === 'excel' ? 'Importación de Excel' : 'Registrado en la app'}</dd>
          {item.radicados?.length > 0 && (<><dt className="text-slate-500">Radicados</dt><dd className="break-words">{item.radicados.join(', ')}</dd></>)}
          <dt className="text-slate-500">Respuesta</dt><dd>{item.respuestaFuente || '—'}</dd>
        </dl>
        <AsignarYEnviar item={item} form={form} set={set} responsables={responsables} readOnly={readOnly} onGuardar={() => submit()} />

        {(item.cuerpo || item.resumen) && (
          <details className="rounded-lg bg-slate-50 p-3 text-slate-700" open={!item.cuerpo || item.cuerpo.length < 600}>
            <summary className="cursor-pointer font-semibold text-slate-600">Contenido del correo</summary>
            <p className="mt-2 whitespace-pre-wrap">{item.cuerpo || item.resumen}</p>
          </details>
        )}
        {safeUrl(item.enlace) && (
          <a href={safeUrl(item.enlace)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary font-semibold">
            <ExternalLink size={14} /> Abrir el correo original
          </a>
        )}
        {item.respuestaAuto && !item.respuesta && (
          <p className="rounded-lg bg-emerald-50 p-3 text-emerald-800">
            Tramitado en el mismo hilo: {autoRespuestaLabel(item.respuestaAuto, shortDate)} (“{item.respuestaAuto.asunto}”).
          </p>
        )}

        {item.tipo === 'recibido' && (
          <fieldset disabled={readOnly} className="flex flex-col gap-3 border-t border-slate-100 pt-4">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.requiereRespuesta} onChange={(e) => set('requiereRespuesta', e.target.checked)} className="rounded" />
              Requiere respuesta
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1"><span className="text-slate-600">Parte</span>
                <select value={form.parte} onChange={(e) => set('parte', e.target.value)} className={fieldCls}>
                  {Object.entries(PARTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1"><span className="text-slate-600">Fecha límite</span>
                <input type="date" value={form.fechaLimite || item.plazo || ''} onChange={(e) => set('fechaLimite', e.target.value)} className={fieldCls} />
              </label>
              <label className="flex flex-col gap-1 col-span-2"><span className="text-slate-600">Componente</span>
                <select value={form.componente} onChange={(e) => set('componente', e.target.value)} className={fieldCls}>
                  {[...new Set([form.componente, ...COMPONENTES, ...(reglas ? [] : COMPONENTES.map(c => `${c} / Tránsito`))])].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 flex flex-col gap-2">
              <p className="font-semibold text-slate-700">Respuesta</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1"><span className="text-slate-600">Fecha</span>
                  <input type="date" value={form.respuestaFecha} onChange={(e) => set('respuestaFecha', e.target.value)} className={fieldCls} />
                </label>
                <label className="flex flex-col gap-1"><span className="text-slate-600">Radicado de salida</span>
                  <input value={form.respuestaRadicado} onChange={(e) => set('respuestaRadicado', e.target.value)} className={fieldCls} placeholder="Ej. INC-310" />
                </label>
              </div>
            </div>
          </fieldset>
        )}

        <fieldset disabled={readOnly} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1"><span className="text-slate-600">Frentes relacionados</span>
            <select
              multiple
              value={form.frentes}
              onChange={(e) => set('frentes', [...e.target.selectedOptions].map(o => o.value))}
              className={`${fieldCls} h-28`}
            >
              {frentes.map(f => <option key={f.id} value={f.id}>Frente {f.frente} – {f.eje || f.civ}</option>)}
            </select>
            <span className="text-xs text-slate-400">Ctrl/Cmd + clic para elegir varios.</span>
          </label>
          <label className="flex flex-col gap-1"><span className="text-slate-600">Notas</span>
            <textarea value={form.notas} onChange={(e) => set('notas', e.target.value)} rows={3} className={fieldCls} />
          </label>
        </fieldset>
      </div>
      {!readOnly && (
        <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className={`text-sm ${msg.startsWith('No') ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</span>
          <div className="flex gap-2">
            {item.situacion === 'historico' && (
              <button type="button" disabled={saving} onClick={() => submit({ estado: 'pendiente' })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
                Reabrir para seguimiento
              </button>
            )}
            {item.tipo === 'recibido' && !form.respuestaFecha && (
              <button type="button" disabled={saving} onClick={() => { const t = todayLocalIso(); set('respuestaFecha', t); submit({ estado: 'respondido', respuesta: { fecha: t, radicado: form.respuestaRadicado } }); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">
                Marcar respondido hoy
              </button>
            )}
            <button type="button" disabled={saving} onClick={() => submit()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-60">
              {saving && <Loader2 size={14} className="animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}
    </Overlay>
  );
}

// Mensaje para el grupo (WhatsApp): de qué se trata, a quién va dirigido y quién está a cargo
const ddmm = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const nombresDe = (lista = '') => String(lista).split(',').map(displayName).filter(Boolean).join(', ');
function mensajeGrupo(item, { responsable, componente, fechaLimite, requiereRespuesta } = {}, proyecto = '') {
  const resumen = String(item.cuerpo || item.resumen || '')
    .split('\n').filter(l => !/^\s*>/.test(l)).join(' ') // sin el texto citado de correos anteriores
    .replace(/\s+/g, ' ').trim();
  const corto = resumen.slice(0, 450);
  const vence = item.tipo === 'recibido' && requiereRespuesta && (fechaLimite || item.plazo);
  return [
    `*Correspondencia${proyecto ? ` · ${proyecto}` : ''}*`,
    `${item.tipo === 'enviado' ? 'Enviado' : 'Recibido'} el ${ddmm(item.fecha)}${item.hora ? ` a las ${item.hora}` : ''}`,
    `*Asunto:* ${item.asunto || '(sin asunto)'}`,
    item.radicado && `*Radicado:* ${item.radicado}`,
    `*De:* ${nombresDe(item.remitente) || '—'}`,
    `*Dirigido a:* ${nombresDe(item.destinatario) || '—'}`,
    item.copia && `*Con copia:* ${nombresDe(item.copia)}`,
    componente && `*Componente:* ${componente}`,
    `*Responsable:* ${responsable?.trim() || 'por asignar'}`,
    vence && `*Responder a más tardar:* ${ddmm(vence)}`,
    item.adjuntosNombres && `*Adjuntos:* ${item.adjuntosNombres}`,
    corto && `\n${corto}${resumen.length > corto.length ? '…' : ''}`
  ].filter(Boolean).join('\n');
}

// Responsable del correo y mensaje listo para el grupo, con vista previa
function AsignarYEnviar({ item, form, set, responsables, readOnly, onGuardar }) {
  const project = useProject();
  const [copiado, setCopiado] = useState(false);
  const texto = mensajeGrupo(item, form, project?.marca?.nombreCorto || project?.nombre || '');
  const guardarSiCambio = () => { if (!readOnly && form.responsable.trim() !== (item.responsable || '')) onGuardar(); };
  const compartir = async () => {
    guardarSiCambio();
    if (navigator.share) {
      try { await navigator.share({ text: texto }); } catch { /* cancelado */ }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
    }
  };
  const copiar = async () => {
    guardarSiCambio();
    try { await navigator.clipboard.writeText(texto); } catch { window.prompt('Copia el mensaje:', texto); }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <section className="rounded-lg border border-primary/30 bg-primary/5 p-3 flex flex-col gap-2" aria-label="Responsable y mensaje para el grupo">
      <label className="flex flex-col gap-1"><span className="font-semibold text-slate-700">Responsable</span>
        <input
          list="responsables-correo"
          value={form.responsable}
          onChange={(e) => set('responsable', e.target.value)}
          disabled={readOnly}
          maxLength={120}
          placeholder="¿Quién se encarga? Ej.: Ing. estructural"
          className={`${fieldCls} min-h-[44px]`}
        />
        <datalist id="responsables-correo">{responsables.map(r => <option key={r} value={r} />)}</datalist>
      </label>
      <p className="font-semibold text-slate-700 mt-1">Vista previa del mensaje para el grupo</p>
      <pre className="whitespace-pre-wrap break-words rounded-lg bg-white border border-slate-200 p-3 text-[13px] leading-snug text-slate-800 font-sans max-h-56 overflow-y-auto">{texto}</pre>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={compartir} className="inline-flex items-center gap-1.5 min-h-[44px] rounded-lg bg-emerald-700 text-white px-4 text-sm font-semibold">
          <Share2 size={16} aria-hidden="true" /> Enviar al grupo
        </button>
        <button type="button" onClick={copiar} className="inline-flex items-center gap-1.5 min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700">
          {copiado ? <Check size={16} className="text-emerald-600" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copiado ? 'Copiado' : 'Copiar mensaje'}
        </button>
      </div>
      {!readOnly && <p className="text-xs text-slate-500">Al enviar o copiar, el responsable queda guardado en el correo.</p>}
    </section>
  );
}

function ImportModal({ onClose, onImport }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const inputRef = useRef(null);

  const read = async (file) => {
    setMsg('');
    try {
      let rows;
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const { default: readExcelFile } = await import('read-excel-file/browser');
        rows = (await readExcelFile(file))[0].data.map(r => r.map(v => (v instanceof Date ? v.toISOString().slice(0, 10) : v)));
      } else {
        const text = await file.text();
        const sep = text.includes('\t') ? '\t' : (text.split('\n')[0].split(';').length > text.split('\n')[0].split(',').length ? ';' : ',');
        rows = text.split(/\r?\n/).filter(Boolean).map(l => l.split(sep).map(c => c.replace(/^"|"$/g, '')));
      }
      const header = rows[0];
      const objects = rows.slice(1).filter(r => r.some(v => String(v ?? '').trim())).map(r => Object.fromEntries(header.map((h, i) => [h, r[i]])));
      setPreview({ name: file.name, objects, ...rowsToRecords(rows) });
    } catch (err) {
      setMsg(`No se pudo leer el archivo: ${err.message}`);
    }
  };

  const FIELD_LABELS = { fecha: 'Fecha', remitente: 'Remitente', destinatario: 'Destinatario', asunto: 'Asunto', radicado: 'Radicado', tipo: 'Recibido/enviado', parte: 'Parte', resumen: 'Resumen', enlace: 'Enlace', hilo: 'Hilo de Gmail', id: 'Id del correo', estado: 'Estado', fechaLimite: 'Fecha límite', frentes: 'Frentes', notas: 'Notas' };

  return (
    <Overlay onClose={onClose} label="Importar correspondencia">
      <PanelHeader title="Importar Excel o CSV" subtitle="La primera fila debe tener los encabezados. Reimportar el mismo archivo no duplica registros." onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-4 text-sm flex flex-col gap-4">
        <button type="button" onClick={() => inputRef.current?.click()} className="self-start inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-4 py-2 font-semibold"><Upload size={16} /> Elegir archivo</button>
        <input ref={inputRef} type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" onChange={(e) => { if (e.target.files[0]) read(e.target.files[0]); e.target.value = ''; }} />
        {preview && (
          <>
            <p><strong>{preview.name}</strong>: {preview.objects.length} filas.</p>
            <div>
              <p className="font-semibold text-slate-700">Columnas reconocidas</p>
              <p className="text-slate-600">{Object.keys(preview.mapped).map(k => FIELD_LABELS[k] || k).join(', ') || 'Ninguna'}</p>
              {preview.ignored.length > 0 && <p className="text-xs text-slate-400 mt-1">Sin usar: {preview.ignored.join(', ')}</p>}
              {!preview.mapped.fecha && <p className="text-xs text-red-700 mt-1">Falta una columna de fecha (ej. “Fecha”).</p>}
            </div>
          </>
        )}
        {msg && <p className={`text-sm ${msg.startsWith('No') ? 'text-red-700' : 'text-emerald-700'}`}>{msg}</p>}
      </div>
      <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          disabled={!preview || busy || !preview.mapped.fecha}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await onImport(preview.objects);
              setMsg(`Listo: ${r.nuevos} nuevos y ${r.actualizados} actualizados.`);
            } catch (err) {
              setMsg(`No se pudo importar: ${err.message}`);
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {busy && <Loader2 size={14} className="animate-spin" />} Importar {preview ? preview.objects.length : ''} registros
        </button>
      </div>
    </Overlay>
  );
}

function CopyBlock({ text, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-white/90 border border-slate-200 px-2 py-1 text-xs font-semibold"
        aria-label={`Copiar ${label}`}
      >
        {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copiado' : 'Copiar'}
      </button>
      <pre className="rounded-lg bg-slate-900 text-slate-100 text-xs p-3 pr-20 overflow-x-auto whitespace-pre">{text}</pre>
    </div>
  );
}

// Google ejecuta el Apps Script en sus servidores: necesita una dirección pública.
// Desde localhost o una IP privada (Tailscale, red local) se usa la de producción.
const PRODUCTION_ORIGIN = 'https://interventor-ia.vercel.app';
const isPrivateHost = (host) =>
  host === 'localhost' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host) || host.endsWith('.local');

// Texto seguro dentro de una cadena '...' de Apps Script
const gsString = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// Código de Apps Script con la dirección y los ajustes de Gmail del proyecto
const cadaMinutos = (corr = {}) => {
  const n = Number(corr.sincronizarCadaMinutos);
  return [5, 10, 15, 30].includes(n) ? n : 0;
};

function appsScriptFor(endpoint, corr = {}) {
  let script = appsScriptTemplate.replace('__URL_INGESTA__', endpoint);
  if (corr.dominioPropio !== undefined) {
    script = script.replace("var IA_DOMINIO_PROPIO = 'incolta';", `var IA_DOMINIO_PROPIO = '${gsString(corr.dominioPropio)}';`);
  }
  if (corr.fechaHistorico) {
    script = script.replace("var IA_FECHA_HISTORICO = '2026/01/01';", `var IA_FECHA_HISTORICO = '${gsString(corr.fechaHistorico)}';`);
  }
  if (corr.filtroGmail) {
    script = script.replace("var IA_FILTRO = '';", `var IA_FILTRO = '${gsString(corr.filtroGmail)}';`);
  }
  // Sincronización frecuente (Apps Script acepta 5, 10, 15 o 30 minutos): basta con mirar el último día
  const cada = cadaMinutos(corr);
  if (cada) {
    script = script.replace('var IA_CADA_MINUTOS = 0; ', `var IA_CADA_MINUTOS = ${cada};`);
    script = script.replace('var IA_DIAS_SINCRONIZACION = 2;     // ventana de cada sincronización (cubre de sobra 12 horas)',
      'var IA_DIAS_SINCRONIZACION = 1;     // ventana de cada sincronización (cubre de sobra el intervalo)');
  }
  return script;
}

function ConnectModal({ onClose, projectName, correspondencia = {} }) {
  const isPrivate = isPrivateHost(window.location.hostname);
  const origin = isPrivate ? PRODUCTION_ORIGIN : window.location.origin;
  const endpoint = `${origin}/api/correspondencia/ingesta?proyecto=${CURRENT_PROJECT_ID}`;
  const script = appsScriptFor(endpoint, correspondencia);
  // Proyectos adicionales: un proyecto de Apps Script aparte, así sus funciones y horarios no se cruzan
  const otroProyecto = CURRENT_PROJECT_ID !== 'usaquen';
  return (
    <Overlay onClose={onClose} label="Conectar Gmail">
      <PanelHeader title="Conectar Gmail" subtitle={`Envía cada correo (con su contenido) a la correspondencia de “${projectName}”.`} onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-4 text-sm flex flex-col gap-4 text-slate-700">
        {isPrivate && (
          <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
            Estás en una copia local ({window.location.host}). Google no puede llegar a esta dirección, así que el código usa la de producción: <strong>{PRODUCTION_ORIGIN}</strong>.
          </p>
        )}
        <ol className="list-decimal pl-5 flex flex-col gap-1.5">
          {otroProyecto ? (
            <>
              <li>Entra a <strong>script.google.com</strong> con la cuenta de Gmail que recibe los correos y crea un <strong>proyecto nuevo</strong> llamado <code>InterventorIA – {projectName}</code>. Usa uno aparte por cada proyecto de InterventorIA para que no se crucen.</li>
              <li>Borra el contenido del archivo <code>Código.gs</code> y pega este código.</li>
            </>
          ) : (
            <>
              <li>Abre tu proyecto de Apps Script (el que hoy arma la hoja de oficios).</li>
              <li><strong>Archivo → Nuevo → Script</strong>, llámalo <code>InterventorIA</code> y pega este código. Tu código actual no se modifica.</li>
            </>
          )}
          <li>Ejecuta <code>cargarHistoricoInterventorIA</code> y acepta los permisos. Si el registro dice “Faltan correos”, ejecútala de nuevo.</li>
          <li>En <strong>Configuración del proyecto</strong> (engranaje) verifica que la zona horaria sea <code>America/Bogota</code>.</li>
          <li>Ejecuta <code>programarSincronizacion</code>: los correos se actualizan solos {cadaMinutos(correspondencia) ? <>cada <strong>{cadaMinutos(correspondencia)} minutos</strong></> : 'todos los días a las 6:00 a. m. y 6:00 p. m.'}. Para actualizar a mano, ejecuta <code>sincronizarInterventorIA</code>.</li>
        </ol>
        {correspondencia.filtroGmail && (
          <p role="note" className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            Solo se envían los correos que coinciden con la búsqueda de Gmail del proyecto: <code className="break-all">{correspondencia.filtroGmail}</code>. Pruébala antes en el buscador de Gmail; se cambia en <code>IA_FILTRO</code>.
          </p>
        )}
        <p>
          Usa los mismos filtros de correos automáticos de tu script. Reenviar correos ya cargados no los duplica ni cambia lo que edites aquí.
          El componente, los radicados, la respuesta y el vencimiento (“Vence dd/mm/aaaa”) se calculan en InterventorIA y se pueden corregir en el detalle.
        </p>
        <CopyBlock label="código de Apps Script" text={script} />
      </div>
    </Overlay>
  );
}

// Celdas que Excel interpretaría como fórmula (asuntos de correos de terceros): se anteponen con '
const safeCell = (v) => {
  const text = String(v ?? '').replace(/[\t\n\r]+/g, ' ');
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
};

// Informe con el formato de INCOLTA: recibidos y enviados por separado, listo para Word/Excel
const ddmmyyyy = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
function reportRow(i) {
  const estado = ['respondido', 'informativo', 'enviado', 'historico'].includes(i.situacion) ? 'TRAMITADO' : 'PENDIENTE';
  const respuesta = i.respuesta?.fecha
    ? `Respondido${i.respuesta.radicado ? ` con ${i.respuesta.radicado}` : ''} ${ddmmyyyy(i.respuesta.fecha)}`
    : i.respuestaAuto ? autoRespuestaLabel(i.respuestaAuto, ddmmyyyy) : (i.respuestaFuente || 'Sin oficio cruzado');
  return [
    ddmmyyyy(i.fecha),
    i.radicado || '',
    i.asunto,
    i.tipo === 'enviado' ? i.destinatario : i.remitente,
    i.componente || '',
    respuesta,
    estado
  ];
}

const reportHeader = (tipo) => ['FECHA', 'No. RADICADO', 'ASUNTO', tipo === 'recibido' ? 'ENTIDAD GENERA EMAIL' : 'DESTINATARIO', 'COMPONENTE', 'RESPUESTA', 'ESTADO'];
const reportRows = (items, tipo, desde, hasta) => items
  .filter(i => i.tipo === tipo && i.fecha >= desde && i.fecha <= hasta)
  .sort((a, b) => `${a.fecha}${a.hora || ''}`.localeCompare(`${b.fecha}${b.hora || ''}`))
  .map(reportRow);
const reportTsv = (tipo, rows) => [reportHeader(tipo), ...rows].map(r => r.map(safeCell).join('\t')).join('\n');

// Copiado rápido del estado de la correspondencia (recibidos / enviados) para el informe
const RANGOS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'sync', label: 'Desde la última sincronización' },
  { id: '7d', label: 'Últimos 7 días' },
  { id: 'mes', label: 'Este mes' }
];
function rangoFechas(id, hoy, sincronizacion) {
  const d = new Date(`${hoy}T12:00:00`);
  if (id === 'hoy') return [hoy, hoy];
  if (id === '7d') { d.setDate(d.getDate() - 6); return [toIsoLocal(d), hoy]; }
  if (id === 'sync') {
    // Desde el día de la sincronización anterior (cubre el corte de 6 a. m. / 6 p. m.)
    const last = sincronizacion?.fecha ? new Date(sincronizacion.fecha) : null;
    if (last) last.setHours(last.getHours() - 12);
    return [last ? toIsoLocal(last) : hoy, hoy];
  }
  return [`${hoy.slice(0, 8)}01`, hoy];
}
const toIsoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function QuickCopyBar({ items, sincronizacion }) {
  const hoy = todayLocalIso();
  const [rango, setRango] = useState('mes');
  const [copied, setCopied] = useState('');
  const [desde, hasta] = rangoFechas(rango, hoy, sincronizacion);
  const data = {
    recibido: reportRows(items, 'recibido', desde, hasta),
    enviado: reportRows(items, 'enviado', desde, hasta)
  };
  const copy = async (tipo) => {
    try {
      await navigator.clipboard.writeText(reportTsv(tipo, data[tipo]));
      setCopied(tipo);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      window.prompt('Copia la tabla:', reportTsv(tipo, data[tipo]));
    }
  };
  const pendientes = data.recibido.filter(r => r[6] === 'PENDIENTE').length;
  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800">Copiado rápido para el informe</p>
        <p className="text-xs text-slate-500">
          {desde === hasta ? ddmmyyyy(desde) : `${ddmmyyyy(desde)} al ${ddmmyyyy(hasta)}`}: {data.recibido.length} recibidos ({pendientes} pendientes), {data.enviado.length} enviados.
        </p>
      </div>
      <select value={rango} onChange={(e) => setRango(e.target.value)} className="rounded-lg border-slate-300 text-sm" aria-label="Período">
        {RANGOS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      <div className="flex gap-2">
        {[['recibido', 'Copiar recibidos'], ['enviado', 'Copiar enviados']].map(([tipo, label]) => (
          <button
            key={tipo}
            type="button"
            onClick={() => copy(tipo)}
            disabled={data[tipo].length === 0}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40 ${tipo === 'recibido' ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
          >
            {copied === tipo ? <Check size={14} /> : <Copy size={14} />}
            {copied === tipo ? 'Copiado' : `${label} (${data[tipo].length})`}
          </button>
        ))}
      </div>
    </section>
  );
}

function ReportModal({ items, onClose }) {
  const hoy = todayLocalIso();
  const [desde, setDesde] = useState(`${hoy.slice(0, 8)}01`);
  const [hasta, setHasta] = useState(hoy);
  const [tab, setTab] = useState('recibido');
  const [copied, setCopied] = useState(false);
  const header = reportHeader(tab);
  const rows = reportRows(items, tab, desde, hasta);
  const tsv = reportTsv(tab, rows);

  const download = () => {
    const csv = [header, ...rows].map(r => r.map(v => `"${safeCell(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `oficios-${tab === 'recibido' ? 'recibidos' : 'enviados'}-${desde}-a-${hasta}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Overlay onClose={onClose} label="Exportar para informe">
      <PanelHeader title="Exportar para informe" subtitle="Formato del informe: recibidos y enviados por separado." onClose={onClose} />
      <div className="px-5 pt-4 flex flex-wrap items-end gap-3 text-sm">
        <div className="flex rounded-lg bg-slate-100 p-1">
          {[['recibido', 'Oficios recibidos'], ['enviado', 'Oficios enviados']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={`rounded-md px-3 py-1.5 font-semibold ${tab === k ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{l}</button>
          ))}
        </div>
        <label className="flex flex-col gap-1"><span className="text-slate-600">Desde</span><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={fieldCls} /></label>
        <label className="flex flex-col gap-1"><span className="text-slate-600">Hasta</span><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={fieldCls} /></label>
      </div>
      <div className="flex-1 overflow-auto px-5 py-3">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No hay oficios {tab === 'recibido' ? 'recibidos' : 'enviados'} en este período.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-left text-slate-500"><tr>{header.map(h => <th key={h} className="py-1.5 pr-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx} className="border-t border-slate-100 align-top">
                  {r.map((v, j) => <td key={j} className={`py-1.5 pr-3 ${j === 2 ? 'min-w-[16rem]' : 'whitespace-nowrap'}`}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-3">
        <span className="text-sm text-slate-500">{rows.length} oficios</span>
        <div className="flex gap-2">
          <button type="button" disabled={!rows.length} onClick={download} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Descargar para Excel</button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={async () => { await navigator.clipboard.writeText(tsv); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copiado' : 'Copiar tabla'}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function NewItemModal({ onClose, onCreate }) {
  const [form, setForm] = useState({ tipo: 'recibido', fecha: todayLocalIso(), remitente: '', destinatario: '', asunto: '', radicado: '', parte: 'contratista', resumen: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  return (
    <Overlay onClose={onClose} label="Registrar oficio">
      <PanelHeader title="Registrar oficio o comunicación" onClose={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-4 text-sm grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1"><span className="text-slate-600">Tipo</span>
          <select value={form.tipo} onChange={(e) => set('tipo', e.target.value)} className={fieldCls}><option value="recibido">Recibido</option><option value="enviado">Enviado</option></select>
        </label>
        <label className="flex flex-col gap-1"><span className="text-slate-600">Fecha</span><input type="date" value={form.fecha} onChange={(e) => set('fecha', e.target.value)} className={fieldCls} /></label>
        <label className="flex flex-col gap-1"><span className="text-slate-600">{form.tipo === 'recibido' ? 'Remitente' : 'Destinatario'}</span>
          <input value={form.tipo === 'recibido' ? form.remitente : form.destinatario} onChange={(e) => set(form.tipo === 'recibido' ? 'remitente' : 'destinatario', e.target.value)} className={fieldCls} />
        </label>
        <label className="flex flex-col gap-1"><span className="text-slate-600">Parte</span>
          <select value={form.parte} onChange={(e) => set('parte', e.target.value)} className={fieldCls}>{Object.entries(PARTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 col-span-2"><span className="text-slate-600">Asunto</span><input value={form.asunto} onChange={(e) => set('asunto', e.target.value)} className={fieldCls} /></label>
        <label className="flex flex-col gap-1"><span className="text-slate-600">Radicado</span><input value={form.radicado} onChange={(e) => set('radicado', e.target.value)} className={fieldCls} /></label>
        <label className="flex flex-col gap-1 col-span-2"><span className="text-slate-600">Resumen</span><textarea value={form.resumen} onChange={(e) => set('resumen', e.target.value)} rows={3} className={fieldCls} /></label>
        {msg && <p className="col-span-2 text-red-700">{msg}</p>}
      </div>
      <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          disabled={busy || !form.asunto.trim() || !form.fecha}
          onClick={async () => { setBusy(true); try { await onCreate({ ...form, canal: 'oficio' }); } catch (err) { setMsg(`No se pudo registrar: ${err.message}`); setBusy(false); } }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {busy && <Loader2 size={14} className="animate-spin" />} Registrar
        </button>
      </div>
    </Overlay>
  );
}
