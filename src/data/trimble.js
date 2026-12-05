import { useCallback, useEffect, useState } from 'react';
import { useProject } from '../context/ProjectContext';
import { apiPath } from './projectSession';

// Árbol de documentos en Trimble Connect, por especialidad. Cada nodo:
// { id, tipo: 'carpeta' | 'documento', nombre, url, nota, hijos }
// Las especialidades son las carpetas del primer nivel. Lo editado en la app se guarda en el
// servidor (/api/trimble) y reemplaza al árbol inicial de la configuración del proyecto.

export const tieneTrimble = (project) => !!project?.trimble;

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Solo enlaces web (https o http)
export const enlaceValido = (url) => {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

export const esDeTrimble = (url) => {
  try {
    return /(^|\.)trimble\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

export const nuevoId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Todos los nodos con su ruta (para buscar y contar)
export function aplanar(arbol, ruta = []) {
  const out = [];
  for (const n of arbol || []) {
    out.push({ nodo: n, ruta });
    if (n.hijos?.length) out.push(...aplanar(n.hijos, [...ruta, n.nombre]));
  }
  return out;
}

// Cuántos nodos de una rama tienen enlace y cuántos hay en total (sin contar la raíz)
export function conteo(nodo) {
  const todos = aplanar(nodo.hijos || []);
  return { total: todos.length, conEnlace: todos.filter(x => x.nodo.url).length };
}

export function buscar(arbol, texto) {
  const q = norm(texto).trim();
  if (!q) return [];
  const palabras = q.split(/\s+/);
  return aplanar(arbol).filter(({ nodo, ruta }) => {
    const t = norm([nodo.nombre, nodo.nota, ...ruta].join(' '));
    return palabras.every(p => t.includes(p));
  });
}

// Operaciones inmutables sobre el árbol
export function mapearNodo(arbol, id, fn) {
  return arbol.map(n => (n.id === id ? fn(n) : (n.hijos?.length ? { ...n, hijos: mapearNodo(n.hijos, id, fn) } : n)));
}

export function quitarNodo(arbol, id) {
  return arbol.filter(n => n.id !== id).map(n => (n.hijos?.length ? { ...n, hijos: quitarNodo(n.hijos, id) } : n));
}

export function agregarNodo(arbol, padreId, nodo) {
  if (!padreId) return [...arbol, nodo];
  return mapearNodo(arbol, padreId, n => ({ ...n, hijos: [...(n.hijos || []), nodo] }));
}

// Árbol del proyecto: el guardado en el servidor o, si aún no hay, el inicial de la configuración
export function useArbolTrimble() {
  const project = useProject();
  const inicial = project?.trimble?.arbol || [];
  const [estado, setEstado] = useState({ arbol: null, proyectoUrl: project?.trimble?.proyectoUrl || '', actualizado: null, guardado: false });
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    fetch(apiPath('/api/trimble'))
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then(d => {
        if (!vivo) return;
        const guardado = Array.isArray(d?.arbol);
        setEstado({
          arbol: guardado ? d.arbol : inicial,
          proyectoUrl: (d && d.proyectoUrl) || project?.trimble?.proyectoUrl || '',
          actualizado: d?.actualizado || null,
          guardado
        });
      });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  const guardar = useCallback(async (arbol, proyectoUrl) => {
    setError('');
    const cuerpo = { arbol, proyectoUrl: proyectoUrl || '' };
    const r = await fetch(apiPath('/api/trimble'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.success) {
      const msg = d.error || 'No se pudo guardar el árbol.';
      setError(msg);
      throw new Error(msg);
    }
    setEstado({ arbol, proyectoUrl: cuerpo.proyectoUrl, actualizado: d.actualizado, guardado: true });
    return d;
  }, []);

  return { ...estado, error, guardar };
}
