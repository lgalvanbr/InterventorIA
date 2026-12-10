import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronRight, Copy, ExternalLink, FileText, Folder, FolderOpen, Link2Off, Pencil, Plus, Search, Trash2, X
} from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { colorComponente } from '../data/correspondencia';
import {
  useArbolTrimble, aplanar, conteo, buscar, enlaceValido, esDeTrimble, nuevoId, mapearNodo, quitarNodo, agregarNodo
} from '../data/trimble';

// Documentos en Trimble Connect: árbol por especialidad para que cada especialista encuentre el
// documento y copie el enlace de dónde está. Los internos editan el árbol (carpetas, documentos y
// enlaces); el contratista solo consulta.

const chip = 'shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-sm font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const botonIcono = 'inline-flex items-center justify-center h-11 w-11 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    window.prompt('Copia este enlace:', texto);
    return false;
  }
}

export default function TrimbleView({ isContractorMode = false }) {
  const project = useProject();
  const { arbol, proyectoUrl, actualizado, error, guardar } = useArbolTrimble();
  const puedeEditar = !isContractorMode;

  const [especialidad, setEspecialidad] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [abiertos, setAbiertos] = useState(() => new Set());
  const [copiado, setCopiado] = useState('');
  const [aviso, setAviso] = useState('');

  // Edición: borrador del árbol y del enlace del proyecto
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState(null);
  const [urlBorrador, setUrlBorrador] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState(null); // { padreId, nodo, nuevo }

  const datos = editando ? borrador : arbol;
  const cambios = editando && (borrador !== arbol || urlBorrador !== proyectoUrl);

  // Evita salir con cambios sin guardar
  useEffect(() => {
    if (!cambios) return undefined;
    const fn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, [cambios]);

  const resultados = useMemo(() => (datos ? buscar(datos, busqueda) : []), [datos, busqueda]);
  const raices = datos || [];
  const visibles = especialidad ? raices.filter(n => n.id === especialidad) : raices;

  // Al elegir una especialidad se abre su carpeta
  const elegir = (id) => {
    setEspecialidad(id);
    if (id) setAbiertos(prev => new Set(prev).add(id));
  };

  const alternar = (id) => setAbiertos(prev => {
    const s = new Set(prev);
    if (s.has(id)) s.delete(id); else s.add(id);
    return s;
  });

  const copiar = async (nodo) => {
    await copiarTexto(nodo.url);
    setCopiado(nodo.id);
    setAviso(`Enlace de "${nodo.nombre}" copiado`);
    setTimeout(() => setCopiado(c => (c === nodo.id ? '' : c)), 2000);
  };

  const empezarEdicion = () => {
    setBorrador(arbol);
    setUrlBorrador(proyectoUrl || '');
    setEditando(true);
  };

  const cancelarEdicion = () => {
    if (cambios && !window.confirm('¿Descartar los cambios sin guardar?')) return;
    setEditando(false);
    setBorrador(null);
    setForm(null);
  };

  const guardarCambios = async () => {
    if (urlBorrador && !enlaceValido(urlBorrador)) {
      setAviso('El enlace del proyecto debe empezar por https://');
      return;
    }
    setGuardando(true);
    try {
      await guardar(borrador, urlBorrador.trim());
      setEditando(false);
      setBorrador(null);
      setAviso('Árbol guardado');
    } catch {
      // el error queda visible en pantalla
    } finally {
      setGuardando(false);
    }
  };

  const aplicarForm = (valores) => {
    const { padreId, nodo, nuevo } = form;
    if (nuevo) {
      const n = { id: nuevoId(), hijos: [], ...valores };
      setBorrador(b => agregarNodo(b, padreId, n));
      if (padreId) setAbiertos(prev => new Set(prev).add(padreId));
    } else {
      setBorrador(b => mapearNodo(b, nodo.id, x => ({ ...x, ...valores })));
    }
    setForm(null);
  };

  const borrar = (nodo) => {
    const n = aplanar(nodo.hijos || []).length;
    const msg = n
      ? `¿Borrar "${nodo.nombre}" y los ${n} elementos que contiene?`
      : `¿Borrar "${nodo.nombre}"?`;
    if (!window.confirm(msg)) return;
    setBorrador(b => quitarNodo(b, nodo.id));
    if (especialidad === nodo.id) setEspecialidad(null);
  };

  if (!datos) {
    return (
      <div className="flex-1 p-6 text-slate-600" role="status">Cargando el árbol de documentos…</div>
    );
  }

  const totales = aplanar(raices);
  const conEnlace = totales.filter(x => x.nodo.url).length;
  // Color de cada especialidad (el de la correspondencia del proyecto)
  const colorDe = (nombre) => colorComponente(project, nombre);
  const fila = { editando, abiertos, alternar, copiar, copiado, setForm, borrar, colorDe };

  return (
    <div className="flex-1 p-3 md:p-6 flex flex-col gap-4 max-w-[1200px] mx-auto w-full">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl md:text-2xl font-black font-headline tracking-tight text-slate-900">Documentos en Trimble Connect</h2>
          <p className="text-sm text-slate-600">
            Busca el documento por especialidad y copia el enlace de dónde está.
            {' '}<span className="tabular-nums">{conEnlace} de {totales.length} con enlace</span>
            {actualizado && <> · actualizado {new Date(actualizado).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!editando && proyectoUrl && (
            <a href={proyectoUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Abrir proyecto en Trimble
            </a>
          )}
          {puedeEditar && !editando && (
            <button type="button" onClick={empezarEdicion}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:border-primary">
              <Pencil className="h-4 w-4" aria-hidden="true" /> Editar árbol
            </button>
          )}
          {editando && (
            <>
              <button type="button" onClick={cancelarEdicion}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:border-slate-400">
                Cancelar
              </button>
              <button type="button" onClick={guardarCambios} disabled={guardando}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60">
                <Check className="h-4 w-4" aria-hidden="true" /> {guardando ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <p className="sr-only" aria-live="polite">{aviso}</p>

      {editando && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 md:p-4 flex flex-col gap-2">
          <p className="text-sm text-amber-900">
            <strong>Editando.</strong> Agrega carpetas o documentos y pega su enlace de Trimble Connect. Nada se guarda hasta que toques <em>Guardar cambios</em>.
          </p>
          <label className="flex flex-col gap-1 text-sm font-semibold text-slate-800">
            Enlace del proyecto en Trimble Connect
            <input type="url" inputMode="url" value={urlBorrador} onChange={(e) => setUrlBorrador(e.target.value)}
              placeholder="https://web.connect.trimble.com/projects/…"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-base md:text-sm font-normal focus:border-primary focus:ring-primary" />
          </label>
        </div>
      )}

      <label className="relative w-full">
        <span className="sr-only">Buscar documentos</span>
        <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar: núcleos, póliza, Revit, ICANH…"
          className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-slate-300 text-base md:text-sm focus:border-primary focus:ring-primary" />
      </label>

      {/* Especialidades */}
      {!busqueda && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Especialidad">
          <button type="button" aria-pressed={!especialidad} onClick={() => elegir(null)}
            className={`${chip} ${!especialidad ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300 hover:border-primary'}`}>
            Todas
          </button>
          {raices.map(n => {
            const k = conteo(n);
            const activa = especialidad === n.id;
            const color = colorDe(n.nombre);
            return (
              <button key={n.id} type="button" aria-pressed={activa} onClick={() => elegir(activa ? null : n.id)}
                style={activa && color ? { backgroundColor: color, borderColor: color } : undefined}
                className={`${chip} ${activa ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300 hover:border-primary'}`}>
                {color && !activa && <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: color }} aria-hidden="true" />}
                {n.nombre}
                <span className={`text-xs tabular-nums ${activa ? 'text-white/85' : 'text-slate-500'}`}>{k.conEnlace}/{k.total}</span>
              </button>
            );
          })}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden" aria-label={busqueda ? 'Resultados de la búsqueda' : 'Árbol de documentos'}>
        {busqueda ? (
          resultados.length ? (
            <ul className="divide-y divide-slate-100">
              {resultados.map(({ nodo, ruta }) => (
                <li key={nodo.id}>
                  <Fila nodo={nodo} nivel={0} ruta={ruta} plano color={fila.colorDe(ruta[0] || nodo.nombre)} {...fila} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-4 text-sm text-slate-600">Nada coincide con «{busqueda}». Prueba con otra palabra o revisa la especialidad.</p>
          )
        ) : (
          <ul role="tree" aria-label="Documentos por especialidad" className="py-1">
            {visibles.map(n => <Rama key={n.id} nodo={n} nivel={0} color={fila.colorDe(n.nombre)} {...fila} />)}
            {editando && !especialidad && (
              <li className="px-2 py-1">
                <button type="button" onClick={() => setForm({ padreId: null, nuevo: true, nodo: { tipo: 'carpeta', nombre: '', url: '', nota: '' } })}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg text-sm font-semibold text-primary hover:bg-primary/5">
                  <Plus className="h-4 w-4" aria-hidden="true" /> Nueva especialidad
                </button>
              </li>
            )}
          </ul>
        )}
      </section>

      <aside className="rounded-xl border border-slate-200 bg-slate-50 p-3 md:p-4 text-sm text-slate-700">
        <p className="font-semibold text-slate-900 mb-1">¿Cómo se consigue el enlace?</p>
        <ol className="list-decimal pl-5 space-y-0.5">
          <li>Abre la carpeta o el archivo en Trimble Connect (en el navegador).</li>
          <li>Copia la dirección de la barra del navegador, o usa la opción de compartir enlace del archivo.</li>
          <li>Aquí, en <em>Editar árbol</em>, toca el lápiz del elemento y pégalo en «Enlace».</li>
        </ol>
        <p className="mt-2 text-slate-600">Solo abren el enlace las personas invitadas al proyecto en Trimble Connect.</p>
      </aside>

      {form && <FormNodo form={form} onCancelar={() => setForm(null)} onGuardar={aplicarForm} />}
    </div>
  );
}

// Carpeta o documento con sus hijos (árbol accesible)
function Rama({ nodo, nivel, color, ...fila }) {
  const abierta = fila.abiertos.has(nodo.id);
  const hijos = nodo.hijos || [];
  return (
    <li role="treeitem" aria-expanded={nodo.tipo === 'carpeta' ? abierta : undefined} aria-level={nivel + 1}>
      <Fila nodo={nodo} nivel={nivel} color={color} {...fila} />
      {abierta && (
        <ul role="group">
          {hijos.map(h => <Rama key={h.id} nodo={h} nivel={nivel + 1} color={color} {...fila} />)}
          {fila.editando && (
            <li style={{ paddingLeft: sangria(nivel + 1) }} className="pr-2">
              <button type="button" onClick={() => fila.setForm({ padreId: nodo.id, nuevo: true, nodo: { tipo: 'documento', nombre: '', url: '', nota: '' } })}
                className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg text-sm font-semibold text-primary hover:bg-primary/5">
                <Plus className="h-4 w-4" aria-hidden="true" /> Agregar en «{nodo.nombre}»
              </button>
            </li>
          )}
          {!fila.editando && hijos.length === 0 && (
            <li style={{ paddingLeft: sangria(nivel + 1) }} className="py-2 pr-2 text-sm text-slate-500">Carpeta vacía</li>
          )}
        </ul>
      )}
    </li>
  );
}

const sangria = (nivel) => `calc(0.5rem + ${Math.min(nivel, 6)} * 1.25rem)`;

function Fila({ nodo, nivel, ruta, plano = false, color = null, editando, abiertos, alternar, copiar, copiado, setForm, borrar }) {
  const carpeta = nodo.tipo === 'carpeta';
  const abierta = abiertos.has(nodo.id);
  const Icono = carpeta ? (abierta ? FolderOpen : Folder) : FileText;
  const raiz = nivel === 0 && !plano;

  const nombre = (
    <span className="flex-1 min-w-0">
      {ruta?.length > 0 && <span className="block text-xs text-slate-500 truncate">{ruta.join(' › ')}</span>}
      <span className={`block truncate ${raiz ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'} text-sm`}>{nodo.nombre}</span>
      {nodo.nota && <span className="block text-xs text-slate-500 truncate">{nodo.nota}</span>}
    </span>
  );

  return (
    <div className="flex items-center gap-1 pr-2 min-h-[48px] hover:bg-slate-50" style={{ paddingLeft: plano ? '0.5rem' : sangria(nivel) }}>
      {carpeta && !plano ? (
        <button type="button" onClick={() => alternar(nodo.id)} aria-label={`${abierta ? 'Cerrar' : 'Abrir'} ${nodo.nombre}`}
          className="flex-1 min-w-0 flex items-center gap-2 min-h-[44px] text-left rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          <ChevronRight className={`h-4 w-4 shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${abierta ? 'rotate-90' : ''}`} aria-hidden="true" />
          <Icono className={`h-5 w-5 shrink-0 ${raiz ? 'text-primary' : 'text-amber-600'}`} style={color ? { color } : undefined} aria-hidden="true" />
          {nombre}
        </button>
      ) : (
        <div className="flex-1 min-w-0 flex items-center gap-2 min-h-[44px]">
          {!plano && <span className="w-4 shrink-0" aria-hidden="true" />}
          <Icono className={`h-5 w-5 shrink-0 ${carpeta ? 'text-amber-600' : 'text-slate-500'}`} style={color && carpeta ? { color } : undefined} aria-hidden="true" />
          {nombre}
        </div>
      )}

      {nodo.url ? (
        <>
          <a href={nodo.url} target="_blank" rel="noopener noreferrer" className={`${botonIcono} md:w-auto md:px-3 md:gap-1.5 text-primary`}
            aria-label={`Abrir ${nodo.nombre} en ${esDeTrimble(nodo.url) ? 'Trimble Connect' : 'una pestaña nueva'}`}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="hidden md:inline text-sm font-semibold">Abrir</span>
          </a>
          <button type="button" onClick={() => copiar(nodo)} className={botonIcono}
            aria-label={copiado === nodo.id ? 'Enlace copiado' : `Copiar enlace de ${nodo.nombre}`}>
            {copiado === nodo.id ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          </button>
        </>
      ) : (
        !editando && (
          <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500 px-2" title="Aún no tiene enlace">
            <Link2Off className="h-3.5 w-3.5" aria-hidden="true" /> Sin enlace
          </span>
        )
      )}

      {editando && (
        <>
          <button type="button" onClick={() => setForm({ nodo, nuevo: false })} className={botonIcono} aria-label={`Editar ${nodo.nombre}`}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => borrar(nodo)} className={`${botonIcono} hover:text-red-700 hover:bg-red-50`} aria-label={`Borrar ${nodo.nombre}`}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}

// Formulario para crear o editar una carpeta o un documento
function FormNodo({ form, onCancelar, onGuardar }) {
  const [v, setV] = useState({
    tipo: form.nodo.tipo || 'carpeta',
    nombre: form.nodo.nombre || '',
    url: form.nodo.url || '',
    nota: form.nodo.nota || ''
  });
  const [intentado, setIntentado] = useState(false);
  const primero = useRef(null);
  const cancelarRef = useRef(onCancelar);
  cancelarRef.current = onCancelar;

  // Foco en el nombre al abrir; Escape cierra
  useEffect(() => {
    primero.current?.focus();
    const fn = (e) => { if (e.key === 'Escape') cancelarRef.current(); };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);

  const errNombre = !v.nombre.trim() ? 'Escribe un nombre.' : '';
  const errUrl = v.url.trim() && !enlaceValido(v.url.trim()) ? 'El enlace debe empezar por https://' : '';
  const avisoUrl = v.url.trim() && !errUrl && !esDeTrimble(v.url.trim()) ? 'Este enlace no es de Trimble Connect; se guardará igual.' : '';

  const enviar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (errNombre || errUrl) return;
    onGuardar({ tipo: v.tipo, nombre: v.nombre.trim(), url: v.url.trim(), nota: v.nota.trim() });
  };

  const campo = 'w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-base md:text-sm font-normal focus:border-primary focus:ring-primary';

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-slate-900/50 p-0 md:p-4" onClick={onCancelar}>
      <form role="dialog" aria-modal="true" aria-labelledby="form-nodo-titulo" onSubmit={enviar} onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-lg bg-white rounded-t-2xl md:rounded-2xl shadow-xl p-4 md:p-5 flex flex-col gap-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h3 id="form-nodo-titulo" className="text-lg font-black text-slate-900">
            {form.nuevo ? 'Agregar al árbol' : 'Editar elemento'}
          </h3>
          <button type="button" onClick={onCancelar} className={botonIcono} aria-label="Cerrar">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <fieldset className="flex gap-2">
          <legend className="sr-only">Tipo</legend>
          {[['carpeta', 'Carpeta', Folder], ['documento', 'Documento', FileText]].map(([valor, texto, I]) => (
            <label key={valor} className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] rounded-lg border text-sm font-semibold cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${v.tipo === valor ? 'border-primary bg-primary/10 text-primary' : 'border-slate-300 text-slate-700'}`}>
              <input type="radio" name="tipo" value={valor} checked={v.tipo === valor} onChange={() => setV({ ...v, tipo: valor })} className="sr-only" />
              <I className="h-4 w-4" aria-hidden="true" /> {texto}
            </label>
          ))}
        </fieldset>

        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-800">
          Nombre
          <input ref={primero} value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} maxLength={160}
            aria-invalid={intentado && !!errNombre} aria-describedby={intentado && errNombre ? 'err-nombre' : undefined}
            placeholder="Ej.: Informe de ensayos de núcleos – piso 2" className={campo} />
          {intentado && errNombre && <span id="err-nombre" className="text-xs font-normal text-red-700">{errNombre}</span>}
        </label>

        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-800">
          Enlace (Trimble Connect)
          <input type="url" inputMode="url" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })}
            aria-invalid={!!errUrl} aria-describedby={errUrl ? 'err-url' : (avisoUrl ? 'aviso-url' : undefined)}
            placeholder="https://web.connect.trimble.com/projects/…" className={campo} />
          {errUrl && <span id="err-url" className="text-xs font-normal text-red-700">{errUrl}</span>}
          {avisoUrl && <span id="aviso-url" className="text-xs font-normal text-amber-800">{avisoUrl}</span>}
        </label>

        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-800">
          Nota <span className="font-normal text-slate-500">(opcional: código, versión, responsable)</span>
          <input value={v.nota} onChange={(e) => setV({ ...v, nota: e.target.value })} maxLength={300}
            placeholder="Ej.: EPAL-EST-INF-001 V2 · Ing. estructural" className={campo} />
        </label>

        <div className="flex gap-2 justify-end pt-1">
          <button type="button" onClick={onCancelar} className="min-h-[44px] px-4 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700">Cancelar</button>
          <button type="submit" className="min-h-[44px] px-4 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90">
            {form.nuevo ? 'Agregar' : 'Aplicar'}
          </button>
        </div>
      </form>
    </div>
  );
}
