// Fichas fotográficas de un proyecto (config.fichas): datos en secuencia y fotos.
//
// fichas.json: { estados: {k: nombre}, grupos: [{id, nombre}], fichas: [{ id, titulo, grupo, nivel,
// fecha, fotos: [{ n, texto, estados: [k] }] }] }. Las imágenes viven en config.fichas.imagenes:
// photos/sm/<ficha>_<n>.webp (pequeña), photos/<ficha>_<n>.webp (grande), pages/<ficha>.jpg (lámina).
import { useEffect, useState } from 'react';
import { useProject } from '../context/ProjectContext';

const cache = new Map();
function load(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    }).then(data => ({ ...data, porId: Object.fromEntries((data.fichas || []).map(f => [f.id, f])) }))
      .catch(err => { cache.delete(url); throw err; }));
  }
  return cache.get(url);
}

// { fichas, error } del proyecto activo (fichas = null mientras carga)
export function useFichas() {
  const url = useProject()?.fichas?.datos;
  const [state, setState] = useState({ fichas: null, error: '' });
  useEffect(() => {
    if (!url) return undefined;
    let vivo = true;
    load(url)
      .then(fichas => { if (vivo) setState({ fichas, error: '' }); })
      .catch(err => { if (vivo) setState({ fichas: null, error: err.message }); });
    return () => { vivo = false; };
  }, [url]);
  return state;
}

export const tieneFichas = (project) => !!project?.fichas?.datos;

const base = (project) => {
  // VITE_FICHAS_IMAGENES permite probar en local con las imágenes servidas desde epal-fichas/app
  const b = import.meta.env.VITE_FICHAS_IMAGENES || project?.fichas?.imagenes || '';
  return b && !b.endsWith('/') ? `${b}/` : b;
};
export const fotoUrl = (project, ficha, n, pequena = false) => `${base(project)}photos/${pequena ? 'sm/' : ''}${ficha}_${n}.webp`;
// Fotos de las fichas de calificación de lesiones (EPAL-CRL-PLA-PTG-001), extraídas con scripts/proyectos/pedroa_lesiones.py
export const fotoLesionUrl = (project, ficha, n, pequena = false) => `${base(project)}photos/lesion/${pequena ? 'sm/' : ''}${ficha}_${n}.webp`;
export const laminaUrl = (project, ficha) => `${base(project)}pages/${ficha}.jpg`;

// Colores de los estados (paleta Okabe-Ito: distinguibles con daltonismo); el texto va en gris
export const COLOR_ESTADO = {
  hum: '#0072B2', det: '#D55E00', des: '#CC79A7', ref: '#009E73', ori: '#E69F00', obr: '#56B4E9'
};
export const CORTO_ESTADO = {
  hum: 'Humedad', det: 'Deterioro', des: 'Desmontes', ref: 'Refuerzo', ori: 'Originales', obr: 'Provisional'
};

// Abrir una ficha en la vista de fichas desde otras vistas (la registra App cuando la vista existe;
// en modos restringidos como "Solo planos" no hay a dónde ir y las fotos se ven en el visor).
let abrirHandler = null;
export function registrarAbrirFicha(fn) {
  abrirHandler = fn;
  return () => { if (abrirHandler === fn) abrirHandler = null; };
}
export const puedeAbrirFicha = () => !!abrirHandler;
export const abrirFicha = (id) => abrirHandler?.(id);
