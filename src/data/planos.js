// Planos por nivel para proyectos de edificio (config.planos.url -> planos.json).
//
// planos.json: { niveles: { "<NIVEL>": { img, aspecto, espacios: [{ ficha, nombre, fotos, caja: [x, y, w, h] }] } } }
// La caja de cada espacio va en % de la planta clave. Cada frente indica su nivel con nivelPlano.
import { useEffect, useState } from 'react';
import { useProject } from '../context/ProjectContext';

const cache = new Map();

export function loadPlanos(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).catch(err => {
      cache.delete(url); // permite reintentar en la próxima vista
      throw err;
    }));
  }
  return cache.get(url);
}

// { planos, error } del proyecto activo (planos = null mientras carga o si el proyecto no tiene)
export function usePlanos() {
  const url = useProject()?.planos?.url;
  const [state, setState] = useState({ planos: null, error: '' });
  useEffect(() => {
    if (!url) return undefined;
    let vivo = true;
    loadPlanos(url)
      .then(planos => { if (vivo) setState({ planos, error: '' }); })
      .catch(err => { if (vivo) setState({ planos: null, error: err.message }); });
    return () => { vivo = false; };
  }, [url]);
  return state;
}

// El proyecto usa planos del edificio en vez del mapa geográfico
export const usaPlanos = (project) => !!project?.planos?.url;

// Nivel de un frente (por id de frente generado: <prefijo>_<n>)
export function nivelDeFrente(project, frenteId) {
  for (const c of project?.contratos || []) {
    const i = (c.frentes || []).findIndex((_, j) => `${c.prefijo}_${j + 1}` === frenteId);
    if (i >= 0) return c.frentes[i].nivelPlano || '';
  }
  return '';
}

// Enlace a una ficha en la app de fichas (si el proyecto la tiene)
export function urlFicha(project, ficha) {
  const base = project?.fichas?.url?.split('#')[0];
  return base && ficha ? `${base}#${ficha}` : '';
}

export const ESTADOS_FRENTE = {
  'al-dia': { label: 'Al día', color: '#15803d' },
  alerta: { label: 'Alerta', color: '#b45309' },
  critico: { label: 'Crítico', color: '#b91c1c' }
};

// ---------- Ubicación de fotos en la planta: { nivel, x, y, espacio, ficha } (x, y en %) ----------
// Espacio de la planta que contiene el punto (el más pequeño si hay cajas superpuestas)
export function espacioEn(plano, x, y) {
  const dentro = (plano?.espacios || []).filter(s => {
    const [sx, sy, sw, sh] = s.caja;
    return x >= sx && x <= sx + sw && y >= sy && y <= sy + sh;
  });
  dentro.sort((a, b) => a.caja[2] * a.caja[3] - b.caja[2] * b.caja[3]);
  return dentro[0] || null;
}

export const textoUbicacion = (u) => (u ? (u.etiqueta || u.espacio || 'Punto marcado') : '');

// Puntos de registro a partir de las fotos (cada foto guarda el suyo en ubicacion.punto)
export function puntosDeFotos(fotos) {
  const m = new Map();
  (fotos || []).forEach(f => {
    const u = f?.ubicacion;
    if (u?.punto && !m.has(u.punto)) {
      m.set(u.punto, { punto: u.punto, etiqueta: u.etiqueta, nivel: u.nivel, x: u.x, y: u.y, espacio: u.espacio || '', ficha: u.ficha || '' });
    }
  });
  return [...m.values()];
}
