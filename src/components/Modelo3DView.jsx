import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion';
import {
  ArrowBigDown, ArrowBigUp, BookOpen, Building2, Camera, Check, ChevronDown, CircleHelp, Download, Droplets, ExternalLink, Eye, EyeOff,
  FlaskConical, Footprints, Hammer, HardHat, House, Layers, Leaf, Link2, Loader2, Map as MapIcon, Maximize2, Minimize2,
  Navigation2, RotateCcw, RotateCw, Rotate3d, Scissors, Share2, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { DESCRIPCION_AFECTACION, GRUPOS_AFECTACION } from '../data/afectacionesGlosario';
import { abrirFicha, fotoLesionUrl, fotoUrl, puedeAbrirFicha } from '../data/fichas';
import { frentePhotoList } from '../data/reportsMerge';
import { textoUbicacion } from '../data/planos';
import FotoLightbox from './FotoLightbox';

// Modelo 3D del edificio por pisos (GLB generados con scripts/proyectos/pedroa_modelo3d.py) con
// las afectaciones de los planos de calificación encima, piso por piso. Pensado para que alguien
// sin experiencia en BIM lo entienda: cada control es un símbolo con su nombre y una explicación.

const ALTURA_OJOS = 1.6;
const CORTE_SOBRE_PISO = 1.2;
const ICONO_GRUPO = { 'Física': Droplets, 'Mecánica': Hammer, 'Química': FlaskConical, 'Biológica': Leaf, 'Alteraciones antrópicas': HardHat };
const RESORTE = { type: 'spring', stiffness: 420, damping: 34 };

// Cota del piso terminado (nivel arquitectónico del IFC); el zmin de la malla puede quedar muy por debajo
const nivelDe = (meta, p) => {
  const ns = (meta?.niveles || []).filter(n => n.piso === p.id);
  const n = ns.find(x => /ARQUITECT/i.test(x.nombre)) || ns[ns.length - 1];
  return n ? n.cota : p.zmin;
};
const etiquetaPiso = (p) => (p.id === 'SOTANO' ? 'S' : p.id.replace(/^P/, ''));
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const tactil = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const unirUrl = (base, archivo) => new URL(archivo, new URL(base, window.location.href)).toString();
const m2 = (a) => `${a.toLocaleString('es-CO', { maximumFractionDigits: 1 })} m²`;

// Marca de fotos en el modelo: círculo con una cámara (textura de lienzo, siempre de frente)
// Componente de una ficha de lesión: estructura (cimentación, columnas, vigas, entrepisos, muros
// portantes, cubierta) o acabados (pañetes, pisos, cielorrasos, carpinterías…)
const tipoComponente = (c) => {
  const t = (c || '').toUpperCase();
  if (/ACABADO|CIELO|CARPINTER|PISO|PINTURA|ENCHAPE|VENTAN|PUERTA|INSTALAC|EDIFICATORIO|ORNAMENT/.test(t)) return 'acabados';
  if (/CIMENT|COLUMN|VIGA|ENTREPISO|LOSA|PLACA|MURO|CERCH|ESTRUCT|CUBIERTA|ESCALER|PERFIL|P[ÓO]RTICO/.test(t)) return 'estructura';
  return 'acabados';
};
const FILTROS_COMPONENTE = [['todos', 'Todo'], ['estructura', 'Estructura'], ['acabados', 'Acabados y otros']];

const COLOR_FOTO = { registro: '#1e3a8a', obra: '#047857', lesion: '#be123c' };
function texturaCamara(color, n = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.strokeStyle = '#ffffff';
  x.lineWidth = 10;
  x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect(32, 46, 64, 44, 8); x.fill();
  x.beginPath(); x.roundRect(50, 38, 24, 12, 4); x.fill();
  x.fillStyle = color;
  x.beginPath(); x.arc(64, 68, 14, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#ffffff';
  x.beginPath(); x.arc(64, 68, 7, 0, Math.PI * 2); x.fill();
  if (n > 1) {
    // Número de fotos agrupadas en esta marca
    x.fillStyle = '#ffffff';
    x.beginPath(); x.arc(98, 28, 26, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#0f172a';
    x.font = `bold ${n > 9 ? 26 : 32}px system-ui, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(String(n), 98, 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Color de un código de lesión para numerar sus fotos: el de la leyenda de Revit o, si no está, uno por grupo
const COLOR_LETRA = { A: '#2563eb', B: '#ea580c', C: '#7c3aed', D: '#16a34a', E: '#dc2626' };
const textoSobre = (hex) => {
  const h = (hex || '#000000').replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#0f172a' : '#ffffff';
};
// Marca numerada de una foto (círculo del color de su código con el número)
function texturaNumero(color, n) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.strokeStyle = '#ffffff';
  x.lineWidth = 12;
  x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = textoSobre(color);
  x.font = `900 ${n > 9 ? 54 : 64}px system-ui, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(String(n), 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Tramas de los planos de calificación ----------
// Cada código trae la definición de su trama de Revit (familias de líneas en metros: ángulo, base,
// desplazamiento y trazos). Se dibuja una baldosa periódica y se repite sobre la zona, como en el plano.
const hexRgba = (hex, a) => {
  const h = (hex || '#000000').replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};
const multiploComun = (periodos) => {
  const ps = periodos.filter(p => p > 0.01);
  if (!ps.length) return 1;
  const base = Math.max(...ps);
  for (let k = 1; k <= 12; k++) {
    const w = base * k;
    if (ps.every(p => { const r = (w / p) % 1; return r < 0.02 || r > 0.98; })) return Math.min(w, 3);
  }
  return base;
};
function texturaPatron(item) {
  const color = item.color || '#e11d48';
  const pat = item.patron || { solido: true };
  const c = document.createElement('canvas');
  if (pat.solido || !pat.familias?.length) {
    c.width = c.height = 4;
    const x = c.getContext('2d');
    x.fillStyle = hexRgba(color, 0.62);
    x.fillRect(0, 0, 4, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { textura: t, W: 1, H: 1 };
  }
  // Periodos de la baldosa en x e y (las tramas de estos planos son de 0° y 90°)
  const px = [];
  const py = [];
  pat.familias.forEach(f => {
    const L = f.d.reduce((a, v) => a + Math.abs(v), 0);
    const sep = Math.abs(f.o[1]) || 0.1;
    let k = 1;
    if (L > 0) while (k < 12 && Math.abs(((k * f.o[0]) / L) % 1) > 0.02 && Math.abs(((k * f.o[0]) / L) % 1) < 0.98) k++;
    const vertical = Math.abs(((f.a % 180) + 180) % 180 - 90) < 1;
    if (vertical) { px.push(sep * k); if (L > 0) py.push(L); } else { py.push(sep * k); if (L > 0) px.push(L); }
  });
  const W = multiploComun(px);
  const H = multiploComun(py);
  const S = Math.max(160, Math.min(900, 420 / Math.max(W, H))); // píxeles por metro
  c.width = Math.max(8, Math.round(W * S));
  c.height = Math.max(8, Math.round(H * S));
  const x = c.getContext('2d');
  x.fillStyle = hexRgba(color, 0.32);
  x.fillRect(0, 0, c.width, c.height);
  x.setTransform(c.width / W, 0, 0, -c.height / H, 0, c.height); // metros, y hacia arriba
  x.strokeStyle = hexRgba(color, 1);
  x.fillStyle = hexRgba(color, 1);
  x.lineWidth = Math.max(0.006, 1.6 / S);
  pat.familias.forEach(f => {
    const vertical = Math.abs(((f.a % 180) + 180) % 180 - 90) < 1;
    const L = f.d.reduce((a, v) => a + Math.abs(v), 0);
    const sep = f.o[1] || 0.1;
    const nFilas = Math.ceil((vertical ? 3 * W : 3 * H) / Math.abs(sep)) + 2;
    for (let k = -nFilas; k <= nFilas; k++) {
      // Fila k: desplazada k·sep en la perpendicular y k·o[0] a lo largo de la línea
      const perp = (vertical ? -f.b[0] : f.b[1]) + k * sep;
      const ini = (vertical ? f.b[1] : f.b[0]) + k * f.o[0];
      const largo = vertical ? H : W;
      const dibuja = (a0, a1) => {
        x.beginPath();
        if (vertical) { x.moveTo(-perp, a0); x.lineTo(-perp, a1); } else { x.moveTo(a0, perp); x.lineTo(a1, perp); }
        x.stroke();
      };
      const punto = (a0) => {
        x.beginPath();
        if (vertical) x.arc(-perp, a0, x.lineWidth * 1.2, 0, Math.PI * 2); else x.arc(a0, perp, x.lineWidth * 1.2, 0, Math.PI * 2);
        x.fill();
      };
      if (!L) { dibuja(-largo, 2 * largo); continue; }
      let t = ini - Math.ceil((ini + largo) / L) * L;
      while (t < 2 * largo) {
        for (const d of f.d) {
          if (d > 0) dibuja(t, t + d); else if (d === 0) punto(t);
          t += Math.abs(d);
        }
      }
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { textura: t, W, H };
}
// Etiqueta de texto para el modelo (código de zona, eje, número de espacio), en metros
function texturaTexto(texto, { fondo = '#ffffff', borde = '#0f172a', tinta = '#0f172a', circulo = false } = {}) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fs = 64;
  x.font = `800 ${fs}px system-ui, sans-serif`;
  const w = circulo ? fs * 1.6 : Math.ceil(x.measureText(texto).width + fs * 0.7);
  const h = circulo ? fs * 1.6 : Math.ceil(fs * 1.35);
  c.width = w; c.height = h;
  x.font = `800 ${fs}px system-ui, sans-serif`;
  x.fillStyle = fondo;
  x.strokeStyle = borde;
  x.lineWidth = 6;
  x.beginPath();
  if (circulo) x.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2); else x.roundRect(3, 3, w - 6, h - 6, 14);
  x.fill(); x.stroke();
  x.fillStyle = tinta;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(texto, w / 2, h / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { textura: t, aspecto: w / h };
}

// Explicación que aparece al pasar el cursor o al llegar con el teclado
function Pista({ texto, lado = 'abajo', children }) {
  const [ver, setVer] = useState(false);
  const reducir = useReducedMotion();
  const id = useId();
  const pos = {
    abajo: 'top-full mt-2 left-1/2 -translate-x-1/2',
    arriba: 'bottom-full mb-2 left-1/2 -translate-x-1/2',
    derecha: 'left-full ml-2 top-1/2 -translate-y-1/2',
    izquierda: 'right-full mr-2 top-1/2 -translate-y-1/2',
  }[lado];
  return (
    <span className="relative inline-flex"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setVer(true); }}
      onPointerLeave={() => setVer(false)}
      onFocus={(e) => { if (e.target.matches?.(':focus-visible')) setVer(true); }}
      onBlur={() => setVer(false)}>
      {React.cloneElement(children, { 'aria-describedby': ver ? id : undefined })}
      <span className={`pointer-events-none absolute z-40 ${pos}`}>
        <AnimatePresence>
          {ver && (
            <motion.span id={id} role="tooltip" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
              transition={reducir ? { duration: 0 } : RESORTE}
              className="block w-max max-w-[230px] rounded-lg bg-slate-900 px-3 py-2 text-[13px] font-medium leading-snug text-white shadow-xl">
              {texto}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </span>
  );
}

// Botón de herramienta: símbolo + nombre corto debajo + explicación al pasar el cursor
function Herramienta({ icono: Icono, texto, pista, activo = false, deshabilitado = false, onClick, lado = 'abajo', conTexto = true, presionable = false }) {
  return (
    <Pista texto={pista} lado={lado}>
      <button type="button" onClick={deshabilitado ? undefined : onClick} aria-disabled={deshabilitado || undefined}
        aria-pressed={presionable ? activo : undefined} aria-label={conTexto ? undefined : texto}
        className={`flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary
          ${activo ? 'bg-primary text-white' : deshabilitado ? 'text-slate-400 cursor-not-allowed' : 'text-slate-700 hover:bg-slate-100'}`}>
        <Icono size={20} aria-hidden="true" />
        {conTexto && <span className="text-[11px] font-bold leading-none">{texto}</span>}
      </button>
    </Pista>
  );
}

// solo: vista independiente para compartir (sin el menú de la aplicación), a pantalla completa
export default function Modelo3DView({ frentes = [], solo = false }) {
  const project = useProject();
  const cfg = project?.modelo3d || {};
  const reducir = useReducedMotion();
  const contenedor = useRef(null);
  const montaje = useRef(null);
  const brujula = useRef(null);
  const etiquetaHover = useRef(null);
  const motor = useRef(null);
  const enlaceInicial = useRef(null);
  const [meta, setMeta] = useState(null);
  const [afect, setAfect] = useState(null);
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState({ cargados: 0, total: 0 });
  const [pisoSel, setPisoSel] = useState('TODOS');
  const [corte, setCorte] = useState(true);
  const [modo, setModo] = useState('orbita'); // 'orbita' | 'recorrido'
  const [verAfect, setVerAfect] = useState(true);
  const [codigosOff, setCodigosOff] = useState(() => new Set());
  const [seleccion, setSeleccion] = useState(null); // { zona, idx, piso }
  const [hover, setHover] = useState(null); // código bajo el cursor
  const [hoverFoto, setHoverFoto] = useState(null); // punto de fotos bajo el cursor
  const [detActivo, setDetActivo] = useState(null); // foto numerada resaltada (índice en el espacio elegido)
  const [esAncho, setEsAncho] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches);
  const [abierto, setAbierto] = useState(null); // código con la explicación desplegada en la leyenda
  const [ayuda, setAyuda] = useState(false);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [aviso, setAviso] = useState('');
  const [menuCompartir, setMenuCompartir] = useState(false);
  const [fotosData, setFotosData] = useState(null);
  const [lesionesData, setLesionesData] = useState(null);
  const [leerMas, setLeerMas] = useState(false);
  const [filtroComp, setFiltroComp] = useState('todos');
  const [capaVista, setCapaVista] = useState('piso'); // 'piso' (plantas) | 'techo' (cielorrasos: vigas, entrepisos)
  const [verEjes, setVerEjes] = useState(true);
  const [verCodigos, setVerCodigos] = useState(true);
  const [verTipo, setVerTipo] = useState({ registro: true, lesion: true, obra: true }); // capas de cámaras
  const [verFotos, setVerFotos] = useState(true);
  const [puntoSel, setPuntoSel] = useState(null); // punto de fotos tocado
  const [visor, setVisor] = useState(null); // { fotos, indice }
  const [verLeyenda, setVerLeyenda] = useState(false); // celular: lista de daños como hoja inferior
  const [hojaMin, setHojaMin] = useState(false); // celular: hoja de detalle minimizada para ver el modelo
  const [pisosAbiertos, setPisosAbiertos] = useState(false); // celular: selector de pisos desplegado
  const [altoVisor, setAltoVisor] = useState(0); // alto del visor: con ventanas bajas los pisos se compactan
  const arrastre = useDragControls();
  const arrastrando = useRef(false);
  const [verPista, setVerPista] = useState(() => { try { return localStorage.getItem('modelo3d_pista_vista') !== '1'; } catch { return true; } });

  // ---------- Datos ----------
  useEffect(() => {
    if (!cfg.url) return;
    fetch(cfg.url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setMeta).catch(e => setError(`No se encontró el modelo 3D (${e.message}).`));
    if (cfg.afectaciones) {
      fetch(cfg.afectaciones).then(r => (r.ok ? r.json() : null)).then(setAfect).catch(() => setAfect(null));
    }
    if (cfg.lesiones) {
      fetch(cfg.lesiones).then(r => (r.ok ? r.json() : null)).then(setLesionesData).catch(() => setLesionesData(null));
    }
    if (cfg.fotos) {
      fetch(cfg.fotos).then(r => (r.ok ? r.json() : null)).then(setFotosData).catch(() => setFotosData(null));
    }
  }, [cfg.url, cfg.afectaciones, cfg.fotos, cfg.lesiones]);

  useEffect(() => {
    const el = contenedor.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setAltoVisor(Math.round(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [cfg.url, meta]); // el visor aparece cuando hay proyecto y modelo

  // Enlace compartido: ?piso=P1&zona=123
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    enlaceInicial.current = { piso: q.get('piso'), zona: q.get('zona'), foto: q.get('foto'), lesion: q.get('lesion'), cam: q.get('cam'), capa: q.get('capa') };
  }, []);

  // ---------- Escena ----------
  useEffect(() => {
    const el = montaje.current;
    if (!el || !meta) return undefined;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', 'Modelo 3D del edificio. Arrastra para girar, pellizca o usa la rueda para acercar.');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.style.touchAction = 'none';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef1f5');
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3ad, 1.1));
    const sol = new THREE.DirectionalLight(0xffffff, 1.4);
    sol.position.set(60, 120, 40);
    scene.add(sol);

    // Encuadre a partir de los bbox de los pisos (coordenadas del modelo: x, y en planta, z arriba)
    const bb = meta.pisos.reduce((a, p) => [Math.min(a[0], p.bbox[0]), Math.min(a[1], p.bbox[1]), Math.max(a[2], p.bbox[2]), Math.max(a[3], p.bbox[3]), Math.max(a[4], p.zmax)], [1e9, 1e9, -1e9, -1e9, 0]);
    const centro = new THREE.Vector3((bb[0] + bb[2]) / 2, bb[4] / 2, -(bb[1] + bb[3]) / 2);
    const radio = Math.hypot(bb[2] - bb[0], bb[3] - bb[1], bb[4]) / 2;

    // El IFC viene en coordenadas del sitio (y = norte): el pivote lo gira para alinearlo con los planos
    const giro = THREE.MathUtils.degToRad(Number(cfg.giroGrados) || 0);
    const pivote = new THREE.Group();
    pivote.position.copy(centro);
    pivote.rotation.y = giro;
    scene.add(pivote);
    const desplaza = new THREE.Group();
    desplaza.position.set(-centro.x, -centro.y, -centro.z);
    pivote.add(desplaza);
    const raiz = new THREE.Group();
    raiz.rotation.x = -Math.PI / 2;
    desplaza.add(raiz);
    const afectGrupo = new THREE.Group();
    raiz.add(afectGrupo);
    const etiquetasGrupo = new THREE.Group(); // códigos sobre las zonas y números de espacio
    raiz.add(etiquetasGrupo);
    const ejesGrupo = new THREE.Group(); // grilla estructural con sus letras y números
    raiz.add(ejesGrupo);
    const fotosGrupo = new THREE.Group();
    raiz.add(fotosGrupo);
    const detalleGrupo = new THREE.Group(); // fotos numeradas del espacio elegido
    raiz.add(detalleGrupo);
    const ejeY = new THREE.Vector3(0, 1, 0);
    const aMundo = (x, y, z) => new THREE.Vector3(x, z, -y).sub(centro).applyAxisAngle(ejeY, giro).add(centro);
    const norte = new THREE.Vector3(0, 0, -1).applyAxisAngle(ejeY, giro);

    const camera = new THREE.PerspectiveCamera(50, el.clientWidth / el.clientHeight, 0.1, 5000);
    // Navegación como en un mapa: arrastrar mueve, la rueda acerca hacia donde apunta el cursor y el
    // clic derecho (o dos dedos) gira; la cámara no baja del piso
    const controls = new MapControls(camera, renderer.domElement);
    controls.enableDamping = !reduceMotion();
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.zoomToCursor = true;
    controls.maxPolarAngle = THREE.MathUtils.degToRad(84);
    camera.position.set(centro.x + radio * 1.3, centro.y + radio * 0.9, centro.z + radio * 1.3);
    controls.target.copy(centro);
    controls.update();

    const plano = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // corte horizontal (y arriba)
    const pisos = new Map();
    const teclas = new Set();
    const m = { renderer, scene, camera, controls, pisos, afect: afectGrupo, fotos: fotosGrupo, detalle: detalleGrupo, etiquetas: etiquetasGrupo, ejes: ejesGrupo, raiz, plano, centro, radio, bb, aMundo, norte, teclas, vuelo: null };
    motor.current = m;
    if (import.meta.env.DEV) window.__modelo3d = m; // depuración local

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    setProgreso({ cargados: 0, total: meta.pisos.length });
    let vivo = true;
    (async () => {
      for (const p of meta.pisos) {
        try {
          const gltf = await loader.loadAsync(unirUrl(cfg.url, p.archivo));
          if (!vivo) return;
          gltf.scene.traverse(o => {
            if (!o.isMesh) return;
            const conColor = !!o.geometry.attributes.color;
            if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
            const base = o.material?.color ? o.material.color.clone() : new THREE.Color('#d9d6d0');
            o.material = new THREE.MeshLambertMaterial({ vertexColors: conColor, color: conColor ? 0xffffff : base, side: THREE.DoubleSide, flatShading: true, clippingPlanes: [plano] });
          });
          raiz.add(gltf.scene);
          pisos.set(p.id, gltf.scene);
          setProgreso(s => ({ ...s, cargados: s.cargados + 1 }));
        } catch (e) {
          setError(`No se pudo cargar ${p.nombre} (${e.message}).`);
        }
      }
    })();

    // Caminar con teclado (W A S D / flechas; Q E bajar y subir) o con los botones en pantalla
    const CODIGOS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    const abajo = (e) => { if (CODIGOS.includes(e.code) && document.activeElement === renderer.domElement) { teclas.add(e.code); e.preventDefault(); } };
    const arriba = (e) => teclas.delete(e.code);
    renderer.domElement.tabIndex = 0;
    window.addEventListener('keydown', abajo);
    window.addEventListener('keyup', arriba);

    const reloj = new THREE.Clock();
    const frente = new THREE.Vector3();
    const lado = new THREE.Vector3();
    let raf;
    let anguloPrevio = 999;
    const animar = () => {
      const dt = Math.min(reloj.getDelta(), 0.1);
      // Vuelo suave de la cámara entre vistas
      if (m.vuelo) {
        const v = m.vuelo;
        const k = Math.min((performance.now() - v.inicio) / v.dur, 1);
        const e = 1 - (1 - k) ** 3;
        camera.position.lerpVectors(v.p0, v.p1, e);
        controls.target.lerpVectors(v.t0, v.t1, e);
        if (k >= 1) m.vuelo = null;
      }
      if (teclas.size) {
        camera.getWorldDirection(frente);
        frente.y = 0;
        frente.normalize();
        lado.crossVectors(frente, camera.up).normalize();
        const mov = new THREE.Vector3();
        const vel = 4 * dt;
        if (teclas.has('KeyW') || teclas.has('ArrowUp') || teclas.has('Avanzar')) mov.add(frente);
        if (teclas.has('KeyS') || teclas.has('ArrowDown') || teclas.has('Retroceder')) mov.sub(frente);
        if (teclas.has('KeyD') || teclas.has('ArrowRight')) mov.add(lado);
        if (teclas.has('KeyA') || teclas.has('ArrowLeft')) mov.sub(lado);
        if (teclas.has('KeyE')) mov.y += 1;
        if (teclas.has('KeyQ')) mov.y -= 1;
        mov.multiplyScalar(vel);
        camera.position.add(mov);
        controls.target.add(mov);
        // Girar en el sitio (botones de la cruceta)
        const giroK = (teclas.has('GirarIzq') ? 1 : 0) - (teclas.has('GirarDer') ? 1 : 0);
        if (giroK) {
          const t = controls.target.clone().sub(camera.position).applyAxisAngle(ejeY, giroK * 1.2 * dt);
          controls.target.copy(camera.position).add(t);
        }
      }
      controls.update();
      // Brújula: dónde queda el norte respecto a la pantalla
      if (brujula.current) {
        camera.getWorldDirection(frente);
        frente.y = 0;
        if (frente.lengthSq() < 1e-6) frente.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
        frente.normalize();
        lado.crossVectors(frente, ejeY).normalize();
        const ang = THREE.MathUtils.radToDeg(Math.atan2(norte.dot(lado), norte.dot(frente)));
        if (Math.abs(ang - anguloPrevio) > 0.5) {
          brujula.current.style.transform = `rotate(${ang}deg)`;
          anguloPrevio = ang;
        }
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animar);
    };
    animar();

    const ro = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1);
      camera.updateProjectionMatrix();
    });
    ro.observe(el);

    return () => {
      vivo = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', abajo);
      window.removeEventListener('keyup', arriba);
      controls.dispose();
      scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach(x => x.dispose()); });
      renderer.dispose();
      renderer.domElement.remove();
      motor.current = null;
    };
  }, [meta, cfg.url, cfg.giroGrados]);

  // ---------- Afectaciones (polígonos por piso, en metros locales del modelo) ----------
  const codigos = useMemo(() => afect?.leyenda || [], [afect]);
  const infoCodigo = useCallback((c) => codigos.find(l => l.codigo === c) || { codigo: c, nombre: c, color: '#e11d48', grupo: '' }, [codigos]);
  useEffect(() => {
    const m = motor.current;
    if (!m || !afect) return;
    const liberar = (g) => { g.children.forEach(o => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); }); g.clear(); };
    liberar(m.afect);
    liberar(m.etiquetas);
    liberar(m.ejes);
    // Trama de cada código (una textura compartida), orientada como el plano
    const giroTrama = THREE.MathUtils.degToRad(afect.giro || 0);
    const aniso = m.renderer.capabilities.getMaxAnisotropy();
    const tramas = {};
    (afect.leyenda || []).forEach(l => {
      const tr = texturaPatron(l);
      tr.textura.repeat.set(1 / tr.W, 1 / tr.H);
      tr.textura.rotation = -giroTrama;
      tr.textura.anisotropy = aniso;
      tramas[l.codigo] = tr.textura;
    });
    const etiquetaMat = {};
    (afect.zonas || []).forEach((z, idx) => {
      const piso = meta?.pisos.find(p => p.id === z.piso);
      if (!piso || !z.puntos?.length) return;
      const forma = new THREE.Shape(z.puntos.map(([x, y]) => new THREE.Vector2(x, y)));
      (z.huecos || []).forEach(h => forma.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
      const leg = afect.leyenda?.find(l => l.codigo === z.codigo);
      const mat = tramas[z.codigo]
        ? new THREE.MeshBasicMaterial({ map: tramas[z.codigo], transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false })
        : new THREE.MeshBasicMaterial({ color: leg?.color || '#e11d48', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
      mat.userData.compartida = true;
      const malla = new THREE.Mesh(new THREE.ShapeGeometry(forma), mat);
      malla.position.z = (z.cota ?? nivelDe(meta, piso)) + 0.06;
      malla.renderOrder = 2;
      malla.userData = { zona: z, idx, piso: piso.nombre, cota: malla.position.z };
      m.afect.add(malla);
      // Código sobre la zona, como en el plano (solo zonas con espacio para leerlo)
      if (z.c && z.area >= 2.5) {
        if (!etiquetaMat[z.codigo]) {
          const tx = texturaTexto(z.codigo, { borde: leg?.color || '#0f172a' });
          etiquetaMat[z.codigo] = { mat: new THREE.SpriteMaterial({ map: tx.textura, depthTest: false, transparent: true }), aspecto: tx.aspecto };
        }
        const e = etiquetaMat[z.codigo];
        const sp = new THREE.Sprite(e.mat);
        const alto = Math.min(1.1, 0.45 + Math.sqrt(z.area) * 0.08);
        sp.scale.set(alto * e.aspecto, alto, 1);
        sp.position.set(z.c[0], z.c[1], malla.position.z + 0.15);
        sp.renderOrder = 4;
        sp.userData = { etiquetaDe: idx, zona: z };
        m.etiquetas.add(sp);
      }
    });
    // Grilla estructural (ejes A…K y 01…16): líneas y burbujas, a la altura del piso elegido
    const ejes = afect.ejes;
    if (ejes?.lineas?.length) {
      const pos = [];
      ejes.lineas.forEach(([x1, y1, x2, y2]) => pos.push(x1, y1, 0, x2, y2, 0));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const lineas = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#475569', transparent: true, opacity: 0.55, depthTest: false }));
      lineas.renderOrder = 1;
      m.ejes.add(lineas);
      const vistos = new Set();
      ejes.etiquetas.forEach(et => {
        const k = `${et.t}|${Math.round(et.x)}|${Math.round(et.y)}`;
        if (vistos.has(k)) return;
        vistos.add(k);
        const tx = texturaTexto(et.t, { circulo: true, borde: '#475569', tinta: '#1e293b' });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx.textura, depthTest: false, transparent: true }));
        sp.scale.set(1.5, 1.5, 1);
        sp.position.set(et.x, et.y, 0.1);
        sp.renderOrder = 4;
        m.ejes.add(sp);
      });
    }
  }, [afect, meta, progreso.total]);

  // ---------- Fotos del sitio: registro fotográfico (fichas) y fotos de obra ubicadas en las plantas ----------
  const puntosFotos = useMemo(() => {
    const lista = [];
    (fotosData?.puntos || []).forEach(pt => lista.push({
      id: `R-${pt.ficha}`, tipo: 'registro', ficha: pt.ficha, piso: pt.piso, x: pt.x, y: pt.y, cota: pt.cota,
      titulo: /^[A-Z]?\d+[A-Z]?$/i.test(pt.titulo) ? `Espacio ${pt.titulo}` : pt.titulo,
      subtitulo: pt.nombre ? pt.nombre.charAt(0) + pt.nombre.slice(1).toLowerCase() : '',
      fotos: pt.fotos.map(f => ({
        src: fotoUrl(project, pt.ficha, f.n), srcPequena: fotoUrl(project, pt.ficha, f.n, true),
        titulo: `${pt.ficha} · ${pt.titulo} · F${String(f.n).padStart(2, '0')}`, texto: f.texto,
      })),
    }));
    // Fotos de obra que los inspectores marcaron en una planta: misma ubicación → un solo punto
    const planta = fotosData?.planta || {};
    const pisoPlanta = fotosData?.pisoPlanta || {};
    const obra = new Map();
    frentes.forEach(fr => frentePhotoList(fr).forEach(f => {
      const u = f.ubicacion;
      const t = u && planta[u.nivel];
      if (!t || !Number.isFinite(Number(u.x)) || !Number.isFinite(Number(u.y)) || !pisoPlanta[u.nivel]) return;
      const clave = `${u.nivel}|${u.punto || `${u.x},${u.y}`}`;
      if (!obra.has(clave)) {
        const a = [Number(u.x) / 100 * t.aspecto, Number(u.y) / 100, 1];
        const x = a[0] * t.M[0][0] + a[1] * t.M[1][0] + a[2] * t.M[2][0];
        const y = a[0] * t.M[0][1] + a[1] * t.M[1][1] + a[2] * t.M[2][1];
        obra.set(clave, { id: `O-${clave}`, tipo: 'obra', piso: pisoPlanta[u.nivel], x, y, titulo: textoUbicacion(u), subtitulo: 'Fotos de obra', fotos: [] });
      }
      obra.get(clave).fotos.push(f);
    }));
    obra.forEach(pt => {
      pt.fotos.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      pt.fotos = pt.fotos.map((f, i, arr) => ({
        src: f.url, srcPequena: f.thumb || f.url,
        titulo: `${pt.titulo} · ${i + 1} de ${arr.length}${f.date ? ` · ${f.date}` : ''}${f.semana ? ` · semana ${f.semana}` : ''}`,
        texto: f.caption || '', fecha: f.date,
      }));
      lista.push(pt);
    });
    return lista;
  }, [fotosData, frentes, project]);

  // Fotos de las fichas de lesión (cada una ubicada con las marcas F01… de la planta clave). Para no
  // saturar se agrupan por espacio: una cámara roja por espacio, junto a la azul de su registro; las
  // que no caen cerca de ningún espacio (fachadas, patios) se agrupan entre sí a menos de 5 m.
  const fotosLesion = useMemo(() => {
    const lista = [];
    (lesionesData?.fichas || []).forEach(f => {
      f.fotos.forEach(p => {
        if (p.x == null || !f.piso) return;
        lista.push({
          ficha: f.ficha, n: p.n, codigo: f.codigo.split('/')[0], codigoFicha: f.codigo, lesion: f.lesion, componente: f.componente,
          comp: tipoComponente(f.componente), piso: f.piso, cota: f.cota, x: p.x, y: p.y, texto: p.texto,
          foto: {
            src: fotoLesionUrl(project, f.ficha, p.n), srcPequena: fotoLesionUrl(project, f.ficha, p.n, true),
            titulo: `${f.ficha} · ${f.codigo} ${f.lesion} · ${f.componente} · F${String(p.n).padStart(2, '0')}`, texto: p.texto,
          },
        });
      });
    });
    return lista;
  }, [lesionesData, project]);
  const puntosLesion = useMemo(() => {
    const grupos = [];
    const espaciosPiso = {};
    puntosFotos.filter(pt => pt.tipo === 'registro').forEach(pt => { (espaciosPiso[pt.piso] = espaciosPiso[pt.piso] || []).push(pt); });
    fotosLesion
      .filter(it => verAfect && !codigosOff.has(it.codigo) && (filtroComp === 'todos' || it.comp === filtroComp))
      .forEach(it => {
        let cerca = null;
        (espaciosPiso[it.piso] || []).forEach(e => {
          const d = Math.hypot(e.x - it.x, e.y - it.y);
          if (d < 7 && (!cerca || d < cerca.d)) cerca = { d, e };
        });
        if (cerca) {
          let g = grupos.find(x => x.espacio === cerca.e.id);
          if (!g) grupos.push(g = { espacio: cerca.e.id, lugar: cerca.e.titulo, piso: it.piso, cota: it.cota, x: cerca.e.x + 1.2, y: cerca.e.y, items: [] });
          g.items.push(it);
          return;
        }
        const g = grupos.find(x => !x.espacio && x.piso === it.piso && Math.hypot(x.x - it.x, x.y - it.y) < 5);
        if (g) {
          g.items.push(it);
          g.x += (it.x - g.x) / g.items.length;
          g.y += (it.y - g.y) / g.items.length;
        } else {
          grupos.push({ piso: it.piso, cota: it.cota, x: it.x, y: it.y, items: [it] });
        }
      });
    return grupos.map(g => {
      const codigos = [...new Set(g.items.map(it => it.codigoFicha))];
      const primero = g.items[0];
      // Sin un espacio a menos de 7 m (cubiertas, patios): se nombra por el espacio más cercano
      let cercano = null;
      if (!g.lugar) (espaciosPiso[g.piso] || []).forEach(e => { const d = Math.hypot(e.x - g.x, e.y - g.y); if (!cercano || d < cercano.d) cercano = { d, e }; });
      return {
        ...g, id: `L-${primero.ficha}-${primero.n}`, tipo: 'lesion', fotos: g.items.map(it => it.foto),
        cerca: cercano ? cercano.e.titulo : null,
        titulo: `${g.lugar ? `${g.lugar} · ` : ''}${codigos.length === 1 ? `${primero.codigoFicha} ${primero.lesion}` : `${codigos.length} lesiones`}`,
        subtitulo: [...new Set(g.items.map(it => it.componente))].join(', '),
      };
    });
  }, [fotosLesion, verAfect, codigosOff, filtroComp, puntosFotos]);
  // Una sola cámara por espacio: si un espacio tiene fotos de lesión y registro, se juntan en la roja
  // (su panel muestra las fotos numeradas y debajo el registro del espacio)
  const todosPuntos = useMemo(() => {
    const conLesion = verTipo.lesion !== false ? puntosLesion : [];
    const registro = verTipo.registro !== false ? puntosFotos.filter(pt => pt.tipo === 'registro') : [];
    const otros = puntosFotos.filter(pt => pt.tipo !== 'registro');
    const usados = new Set();
    const juntos = conLesion.map(g => {
      const r = g.espacio ? registro.find(pt => pt.id === g.espacio) : null;
      if (!r) return g;
      usados.add(r.id);
      return { ...g, x: r.x, y: r.y, registro: r };
    });
    return [...registro.filter(pt => !usados.has(pt.id)), ...otros, ...juntos];
  }, [puntosFotos, puntosLesion, verTipo]);

  useEffect(() => {
    const m = motor.current;
    if (!m || !meta) return undefined;
    m.fotos.clear();
    const mats = {};
    const material = (tipo, n) => {
      const k = `${tipo}-${n > 1 ? n : 1}`;
      if (!mats[k]) mats[k] = new THREE.SpriteMaterial({ map: texturaCamara(COLOR_FOTO[tipo], n), sizeAttenuation: false, depthTest: false, transparent: true });
      return mats[k];
    };
    todosPuntos.forEach(pt => {
      const piso = meta.pisos.find(p => p.id === pt.piso);
      if (!piso) return;
      const sp = new THREE.Sprite(material(pt.tipo, pt.tipo === 'lesion' ? pt.items.length : 1));
      sp.position.set(pt.x, pt.y, (pt.cota ?? nivelDe(meta, piso)) + (pt.tipo === 'lesion' ? 2.2 : 1.4));
      sp.scale.set(0.045, 0.045, 1);
      sp.renderOrder = 5;
      sp.userData = { punto: pt };
      m.fotos.add(sp);
    });
    return () => Object.values(mats).forEach(x => { x.map?.dispose(); x.dispose(); });
  }, [todosPuntos, meta, progreso.total]);

  // ---------- Fotos numeradas del espacio elegido ----------
  const colorDe = useCallback((c) => codigos.find(l => l.codigo === c)?.color || COLOR_LETRA[(c || 'A')[0]] || COLOR_FOTO.lesion, [codigos]);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const f = () => setEsAncho(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  useEffect(() => {
    const m = motor.current;
    if (!m || !meta) return undefined;
    m.detalle.children.forEach(o => { o.material.map?.dispose(); o.material.dispose(); });
    m.detalle.clear();
    if (puntoSel?.tipo !== 'lesion') return undefined;
    const piso = meta.pisos.find(p => p.id === puntoSel.piso);
    const z = (puntoSel.cota ?? (piso ? nivelDe(meta, piso) : 0)) + 1.0;
    const usados = [];
    puntoSel.items.forEach((it, i) => {
      // Fotos marcadas en el mismo sitio: se reparten en un círculo pequeño para que se vean todas
      let { x, y } = it;
      const repetidas = usados.filter(u => Math.hypot(u[0] - x, u[1] - y) < 0.35).length;
      if (repetidas) { const a = repetidas * 2.4; x += Math.cos(a) * 0.45; y += Math.sin(a) * 0.45; }
      usados.push([x, y]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaNumero(colorDe(it.codigo), i + 1), sizeAttenuation: false, depthTest: false, transparent: true }));
      sp.position.set(x, y, z);
      sp.scale.set(0.034, 0.034, 1);
      sp.renderOrder = 6;
      sp.userData = { detalle: i };
      m.detalle.add(sp);
    });
    return undefined;
  }, [puntoSel, meta, colorDe, progreso.total]);
  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.detalle.children.forEach(o => {
      const k = o.userData.detalle === detActivo ? 0.052 : 0.034;
      o.scale.set(k, k, 1);
      o.renderOrder = o.userData.detalle === detActivo ? 7 : 6;
    });
  }, [detActivo, puntoSel]);
  // Al elegir un espacio con fotos de lesión, acercarse para ver dónde se tomó cada una
  useEffect(() => {
    setDetActivo(null);
    const m = motor.current;
    if (!m || !meta || puntoSel?.tipo !== 'lesion') return;
    const xs = puntoSel.items.map(it => it.x);
    const ys = puntoSel.items.map(it => it.y);
    const piso = meta.pisos.find(p => p.id === puntoSel.piso);
    const z0 = puntoSel.cota ?? (piso ? nivelDe(meta, piso) : 0);
    const c = m.aMundo((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, z0);
    const r = Math.max(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), 7);
    const pos = new THREE.Vector3(c.x + r * 0.7, z0 + r * 1.5, c.z + r * 0.7);
    if (!esAncho) {
      // En el celular la tira de fotos tapa la mitad de abajo: se mira un punto más cerca para que
      // el espacio quede en la mitad de arriba
      const f = c.clone().sub(pos).setY(0).normalize().multiplyScalar(r * 0.18);
      pos.sub(f);
      c.sub(f);
    }
    volarA(pos, c, 800);
  }, [puntoSel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Visibilidad por piso, corte, filtros y resaltado ----------
  useEffect(() => {
    const m = motor.current;
    if (!m || !meta) return;
    const idx = meta.pisos.findIndex(p => p.id === pisoSel);
    meta.pisos.forEach((p, i) => {
      const obj = m.pisos.get(p.id);
      if (!obj) return;
      obj.visible = pisoSel === 'TODOS' || i <= idx;
      obj.traverse(o => {
        if (!o.isMesh) return;
        const atenuado = pisoSel !== 'TODOS' && i < idx;
        o.material.transparent = atenuado;
        o.material.opacity = atenuado ? 0.18 : 1;
        o.material.depthWrite = !atenuado;
      });
    });
    const sel = meta.pisos[idx];
    // Corte horizontal como en planta: a 1,2 m sobre el piso elegido
    m.plano.constant = pisoSel !== 'TODOS' && corte && sel ? nivelDe(meta, sel) + CORTE_SOBRE_PISO : 1e6;
    m.afect.children.forEach(o => {
      const z = o.userData.zona;
      const i = meta.pisos.findIndex(p => p.id === z.piso);
      o.visible = verAfect && !codigosOff.has(z.codigo) && (pisoSel === 'TODOS' || i === idx) && (z.capa || 'piso') === capaVista;
      const elegido = seleccion?.idx === o.userData.idx;
      const mismo = hover && z.codigo === hover;
      const conTrama = !!o.material.map;
      o.material.opacity = elegido ? 1 : seleccion ? 0.3 : mismo ? (conTrama ? 1 : 0.85) : (conTrama ? 0.9 : 0.6);
    });
    // Códigos sobre las zonas: solo en el piso elegido
    m.etiquetas.children.forEach(o => {
      const z = o.userData.zona;
      o.visible = verCodigos && verAfect && pisoSel !== 'TODOS' && z.piso === pisoSel && !codigosOff.has(z.codigo) && (z.capa || 'piso') === capaVista;
    });
    // Grilla a la altura del piso elegido (o del techo, si se ve el cielorraso)
    m.ejes.visible = verEjes && pisoSel !== 'TODOS' && !!sel;
    if (sel) m.ejes.position.z = nivelDe(meta, sel) + 0.04;
    // Fotos: solo las del piso elegido (con todo el edificio serían demasiadas marcas)
    m.fotos.children.forEach(o => {
      const pt = o.userData.punto;
      o.visible = verFotos && (pt.tipo === 'obra' ? verTipo.obra !== false : true) && pisoSel !== 'TODOS' && pt.piso === pisoSel
        && !(puntoSel?.tipo === 'lesion' && puntoSel.id === pt.id); // en su lugar van las fotos numeradas
      // Con un espacio de lesiones abierto, las demás cámaras se achican para no distraer
      const k = puntoSel?.id === pt.id ? 0.065 : puntoSel?.tipo === 'lesion' ? 0.028 : 0.045;
      o.scale.set(k, k, 1);
    });
  }, [pisoSel, corte, verAfect, codigosOff, meta, progreso.cargados, afect, seleccion, hover, verFotos, puntoSel, todosPuntos, filtroComp, verTipo, capaVista, verEjes, verCodigos]);

  // ---------- Cámara ----------
  const volarA = useCallback((pos, target, dur = 700) => {
    const m = motor.current;
    if (!m) return;
    if (reduceMotion()) {
      m.camera.position.copy(pos);
      m.controls.target.copy(target);
      m.vuelo = null;
    } else {
      m.vuelo = { p0: m.camera.position.clone(), t0: m.controls.target.clone(), p1: pos.clone(), t1: target.clone(), inicio: performance.now(), dur };
    }
  }, []);

  const irA = useCallback((vista, pisoId = pisoSel) => {
    const m = motor.current;
    if (!m || !meta) return;
    const sel = meta.pisos.find(p => p.id === pisoId);
    const b = sel ? sel.bbox : m.bb;
    const y0 = sel ? nivelDe(meta, sel) : 0;
    const c = m.aMundo((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, y0);
    const r = Math.max(Math.hypot(b[2] - b[0], b[3] - b[1]) / 2, 10);
    m.teclas.clear();
    if (vista === 'planta') {
      volarA(new THREE.Vector3(c.x, y0 + (sel ? r * 2.1 : m.radio * 1.8), c.z + 0.01), c);
      setModo('orbita');
    } else if (vista === 'recorrido') {
      // Dentro del piso, a la altura de los ojos y sin corte (si no, los muros se ven cortados)
      volarA(new THREE.Vector3(c.x, y0 + ALTURA_OJOS, c.z + 6), new THREE.Vector3(c.x, y0 + ALTURA_OJOS, c.z));
      setCorte(false);
      setModo('recorrido');
      m.renderer.domElement.focus({ preventScroll: true });
    } else if (vista === 'piso' && sel) {
      // Vista del piso elegido casi desde arriba (se lee como el plano) con algo de inclinación
      volarA(new THREE.Vector3(c.x + r * 0.45, y0 + r * 1.45, c.z + r * 0.45), c);
      setModo('orbita');
    } else {
      volarA(new THREE.Vector3(m.centro.x + m.radio * 1.3, m.centro.y + m.radio * 0.9, m.centro.z + m.radio * 1.3), m.centro);
      setModo('orbita');
    }
  }, [meta, pisoSel, volarA]);

  const elegirPiso = (id) => {
    setPisoSel(id);
    setSeleccion(null);
    setPuntoSel(null);
    if (id !== 'TODOS') setCorte(true);
    irA(id === 'TODOS' ? 'exterior' : 'piso', id);
  };

  const acercar = (f) => {
    const m = motor.current;
    if (!m) return;
    const off = m.camera.position.clone().sub(m.controls.target).multiplyScalar(f);
    volarA(m.controls.target.clone().add(off), m.controls.target.clone(), 260);
  };
  const rotar = (grados) => {
    const m = motor.current;
    if (!m) return;
    const off = m.camera.position.clone().sub(m.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(grados));
    volarA(m.controls.target.clone().add(off), m.controls.target.clone(), 350);
  };
  const alNorte = () => {
    const m = motor.current;
    if (!m) return;
    const off = m.camera.position.clone().sub(m.controls.target);
    const h = Math.hypot(off.x, off.z) || 0.01;
    volarA(new THREE.Vector3(m.controls.target.x - m.norte.x * h, m.camera.position.y, m.controls.target.z - m.norte.z * h), m.controls.target.clone(), 500);
  };

  // Llevar la cámara a una zona (enlace compartido o "Ver de cerca")
  const verZona = useCallback((zona) => {
    const m = motor.current;
    if (!m || !zona?.puntos?.length) return;
    const xs = zona.puntos.map(p => p[0]);
    const ys = zona.puntos.map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const piso = meta?.pisos.find(p => p.id === zona.piso);
    const z0 = zona.cota ?? (piso ? nivelDe(meta, piso) : 0);
    const c = m.aMundo(cx, cy, z0);
    const r = Math.max(Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), 6);
    volarA(new THREE.Vector3(c.x + r * 0.9, z0 + r * 1.4, c.z + r * 0.9), c, 900);
    setModo('orbita');
  }, [meta, volarA]);

  // Abrir lo que trae el enlace compartido, una vez cargado
  useEffect(() => {
    const e = enlaceInicial.current;
    if (!e || !meta || !afect || !motor.current) return;
    if ((e.foto || e.lesion) && cfg.fotos && !fotosData) return; // esperar las fotos (las de lesión se agrupan por espacio con ellas)
    if (e.lesion && cfg.lesiones && !lesionesData) return;
    enlaceInicial.current = null;
    if (e.capa === 'techo') setCapaVista('techo');
    // La cámara exacta de quien compartió: se aplica después de los vuelos automáticos
    const cam = (e.cam || '').split(',').map(Number);
    if (cam.length === 6 && cam.every(Number.isFinite)) {
      setTimeout(() => volarA(new THREE.Vector3(cam[0], cam[1], cam[2]), new THREE.Vector3(cam[3], cam[4], cam[5]), 700), 450);
    }
    const pf = e.foto ? puntosFotos.find(x => x.ficha === e.foto) : e.lesion ? puntosLesion.find(x => x.items.some(it => `${it.ficha}-${it.n}` === e.lesion)) : null;
    if (pf) {
      setPisoSel(pf.piso);
      setCorte(true);
      setPuntoSel(pf);
      if (pf.tipo !== 'lesion') setTimeout(() => irA('piso', pf.piso), 300); // las de lesión ya acercan la cámara
      return;
    }
    if (e.piso && meta.pisos.some(p => p.id === e.piso)) {
      setPisoSel(e.piso);
      setCorte(true);
    }
    const idx = e.zona ? Number(e.zona) : NaN;
    const zona = Number.isInteger(idx) ? afect.zonas?.[idx] : null;
    if (zona) {
      setPisoSel(zona.piso);
      setSeleccion({ zona, idx, piso: meta.pisos.find(p => p.id === zona.piso)?.nombre || zona.piso });
      setTimeout(() => verZona(zona), 300);
    } else if (e.piso) {
      setTimeout(() => irA('piso', e.piso), 300);
    }
  }, [meta, afect, progreso.total, verZona, irA, volarA, fotosData, puntosFotos, cfg.fotos, lesionesData, puntosLesion, cfg.lesiones]);

  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.controls.rotateSpeed = modo === 'recorrido' ? 0.35 : 1;
    // Al caminar, arrastrar es mirar alrededor (como en un recorrido); en las demás vistas, mover el plano
    if (modo === 'recorrido') {
      m.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      m.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
      m.controls.maxPolarAngle = Math.PI;
      m.controls.zoomToCursor = false;
    } else {
      m.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
      m.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
      m.controls.maxPolarAngle = THREE.MathUtils.degToRad(84);
      m.controls.zoomToCursor = true;
    }
  }, [modo]);

  // Tocar una afectación muestra qué es; con el ratón, pasar por encima muestra el nombre
  useEffect(() => {
    const m = motor.current;
    if (!m) return undefined;
    const ray = new THREE.Raycaster();
    const el = m.renderer.domElement;
    const golpe = (e) => {
      const r = el.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(p, m.camera);
      // Las marcas de fotos van por encima de todo: se buscan primero (las numeradas antes que las cámaras)
      const det = ray.intersectObjects(m.detalle.children.filter(o => o.visible), false)[0];
      if (det) return det;
      const foto = ray.intersectObjects(m.fotos.children.filter(o => o.visible), false)[0];
      if (foto) return foto;
      return ray.intersectObjects(m.afect.children.filter(o => o.visible), false)[0];
    };
    let t0 = 0;
    let x0 = 0;
    let y0 = 0;
    const down = (e) => { t0 = performance.now(); x0 = e.clientX; y0 = e.clientY; };
    const up = (e) => {
      if (performance.now() - t0 > 300 || Math.hypot(e.clientX - x0, e.clientY - y0) > 8) return;
      const hit = golpe(e);
      if (hit?.object.userData.detalle != null) {
        const i = hit.object.userData.detalle;
        setDetActivo(i);
        document.getElementById(`detalle-${i}`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (hit?.object.userData.punto) {
        setDetActivo(null);
        setPuntoSel(hit.object.userData.punto);
        setSeleccion(null);
        return;
      }
      setPuntoSel(null);
      setSeleccion(hit ? { zona: hit.object.userData.zona, idx: hit.object.userData.idx, piso: hit.object.userData.piso } : null);
    };
    let pendiente = false;
    let previo = null;
    const mover = (e) => {
      if (e.pointerType !== 'mouse' || e.buttons || pendiente) return;
      pendiente = true;
      requestAnimationFrame(() => {
        pendiente = false;
        const hit = golpe(e);
        const di = hit?.object.userData.detalle;
        if (di != null) setDetActivo(di);
        const pt = di != null ? null : (hit?.object.userData.punto || null);
        const cod = hit && !pt && di == null ? hit.object.userData.zona.codigo : null;
        setHoverFoto(prev => (prev?.id === pt?.id ? prev : pt));
        el.style.cursor = hit ? 'pointer' : '';
        if (etiquetaHover.current && hit) {
          const r = el.getBoundingClientRect();
          etiquetaHover.current.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
        }
        if (cod !== previo) { previo = cod; setHover(cod); }
      });
    };
    const salir = () => { previo = null; setHover(null); setHoverFoto(null); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerleave', salir);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerleave', salir);
    };
  }, [meta, progreso.total]);

  // Escape cierra paneles; la pantalla completa bloquea el desplazamiento de la página
  useEffect(() => {
    const tecla = (e) => {
      if (e.key !== 'Escape') return;
      if (visor) return; // lo cierra el visor de fotos
      if (ayuda) setAyuda(false);
      else if (menuCompartir) setMenuCompartir(false);
      else if (pisosAbiertos) setPisosAbiertos(false);
      else if (verLeyenda) setVerLeyenda(false);
      else if (puntoSel) setPuntoSel(null);
      else if (seleccion) setSeleccion(null);
      else if (pantallaCompleta) setPantallaCompleta(false);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ayuda, menuCompartir, seleccion, pantallaCompleta, puntoSel, visor, pisosAbiertos, verLeyenda]);
  // Cada detalle nuevo se abre completo; abrir un detalle cierra la lista de daños del celular
  useEffect(() => {
    setHojaMin(false);
    if (puntoSel || seleccion) setVerLeyenda(false);
  }, [puntoSel?.id, seleccion?.idx]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pantallaCompleta) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [pantallaCompleta]);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(''), 3200);
    return () => clearTimeout(t);
  }, [aviso]);

  // ---------- Compartir ----------
  const enlace = () => {
    const u = new URL(window.location.origin + window.location.pathname);
    const p = new URLSearchParams(window.location.search).get('p') || project?.id;
    if (p) u.searchParams.set('p', p);
    u.searchParams.set('view', 'vista3d');
    if (puntoSel?.tipo === 'lesion') u.searchParams.set('lesion', `${puntoSel.items[0].ficha}-${puntoSel.items[0].n}`);
    else if (puntoSel?.ficha) u.searchParams.set('foto', puntoSel.ficha);
    else if (seleccion) u.searchParams.set('zona', String(seleccion.idx));
    else if (pisoSel !== 'TODOS') u.searchParams.set('piso', pisoSel);
    if (capaVista === 'techo') u.searchParams.set('capa', 'techo');
    const m = motor.current;
    if (m && modo !== 'recorrido') {
      const r = (v) => Math.round(v * 10) / 10;
      const p = m.camera.position;
      const tg = m.controls.target;
      u.searchParams.set('cam', [p.x, p.y, p.z, tg.x, tg.y, tg.z].map(r).join(','));
    }
    return u.toString().replace(/%2C/g, ',');
  };
  const textoCompartir = () => {
    const nombre = meta?.pisos.find(p => p.id === pisoSel)?.nombre;
    if (puntoSel?.tipo === 'lesion') return `${puntoSel.titulo} — ${meta?.pisos.find(p => p.id === puntoSel.piso)?.nombre || ''} (fichas ${[...new Set(puntoSel.items.map(it => it.ficha))].join(', ')})`;
    if (puntoSel) return `Fotos del sitio · ${puntoSel.titulo}${puntoSel.subtitulo ? ` (${puntoSel.subtitulo})` : ''} — ${meta?.pisos.find(p => p.id === puntoSel.piso)?.nombre || ''}`;
    if (seleccion) {
      const l = infoCodigo(seleccion.zona.codigo);
      return `${l.codigo} · ${l.nombre} — ${seleccion.piso}${seleccion.zona.area ? `, ${m2(seleccion.zona.area)}` : ''}`;
    }
    return `Modelo 3D con afectaciones${nombre ? ` — ${nombre}` : ''}`;
  };
  const imagen = () => new Promise((res) => {
    const m = motor.current;
    if (!m) { res(null); return; }
    m.renderer.render(m.scene, m.camera); // el búfer se lee justo después de dibujar
    m.renderer.domElement.toBlob(b => res(b), 'image/png');
  });
  const compartir = async () => {
    const url = enlace();
    const titulo = `${project?.name || 'Proyecto'} · Modelo 3D`;
    const texto = textoCompartir();
    if (navigator.share) {
      try {
        const b = await imagen();
        const archivo = b ? new File([b], 'modelo3d.png', { type: 'image/png' }) : null;
        if (archivo && navigator.canShare?.({ files: [archivo] })) await navigator.share({ title: titulo, text: `${texto}\n${url}`, files: [archivo] });
        else await navigator.share({ title: titulo, text: texto, url });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    setMenuCompartir(true);
  };
  const copiarEnlace = async () => {
    const url = enlace();
    try {
      await navigator.clipboard.writeText(`${textoCompartir()}\n${url}`);
      setAviso('Enlace copiado. Pégalo en WhatsApp o en un correo.');
      setMenuCompartir(false);
    } catch {
      // Sin permiso de portapapeles: el enlace queda seleccionado en el cuadro para copiarlo a mano
      const campo = document.getElementById('enlace3d');
      campo?.focus();
      campo?.select();
    }
  };
  const descargarImagen = async () => {
    const b = await imagen();
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `modelo3d_${puntoSel?.ficha || (seleccion ? seleccion.zona.codigo : pisoSel)}.png`.replace(/\s+/g, '_');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMenuCompartir(false);
    setAviso('Imagen descargada.');
  };

  const cerrarPista = () => {
    setVerPista(false);
    try { localStorage.setItem('modelo3d_pista_vista', '1'); } catch { /* sin almacenamiento */ }
  };

  // Fichas de calificación de lesiones (hojas de Revit con fotos, descripción y causa), por piso y código
  const lesiones = useMemo(() => (lesionesData?.fichas || []).map(f => ({
    ...f,
    fotosVisor: f.fotos.map(p => ({
      src: fotoLesionUrl(project, f.ficha, p.n), srcPequena: fotoLesionUrl(project, f.ficha, p.n, true),
      titulo: `${f.ficha} · ${f.codigo} ${f.lesion} · ${f.nivel}`, texto: p.texto,
    })),
  })), [lesionesData, project]);
  const lesionesDe = useCallback((piso, codigo) => lesiones.filter(f => f.codigo.split('/').includes(codigo) && (!piso || piso === 'TODOS' || f.piso === piso)
    && (filtroComp === 'todos' || tipoComponente(f.componente) === filtroComp)), [lesiones, filtroComp]);
  useEffect(() => { setLeerMas(false); }, [seleccion?.idx]);

  // Fotos del sitio más cercanas a la zona tocada
  const fotosDeZona = useMemo(() => {
    if (!seleccion) return null;
    const z = seleccion.zona;
    const xs = z.puntos.map(q => q[0]);
    const ys = z.puntos.map(q => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const dentro = (x, y) => {
      let d = false;
      for (let i = 0, j = z.puntos.length - 1; i < z.puntos.length; j = i++) {
        const [xi, yi] = z.puntos[i]; const [xj, yj] = z.puntos[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
      }
      return d;
    };
    let mejor = null;
    puntosFotos.filter(pt => pt.piso === z.piso).forEach(pt => {
      const d = dentro(pt.x, pt.y) ? 0 : Math.hypot(pt.x - cx, pt.y - cy);
      if (d < 6 && (!mejor || d < mejor.d)) mejor = { d, pt };
    });
    return mejor?.pt || null;
  }, [seleccion, puntosFotos]);
  const abrirPuntoFotos = (pt) => { setSeleccion(null); setPuntoSel(pt); };

  // ---------- Leyenda ----------
  const conteos = useMemo(() => {
    const c = {};
    (afect?.zonas || []).forEach(z => { if ((pisoSel === 'TODOS' || z.piso === pisoSel) && (z.capa || 'piso') === capaVista) { const k = z.codigo; c[k] = c[k] || { n: 0, area: 0 }; c[k].n += 1; c[k].area += z.area || 0; } });
    return c;
  }, [afect, pisoSel, capaVista]);
  const hayTecho = useMemo(() => (afect?.zonas || []).some(z => z.capa === 'techo'), [afect]);
  const grupos = useMemo(() => {
    const g = [];
    codigos.filter(l => conteos[l.codigo]).forEach(l => {
      let x = g.find(y => y.grupo === l.grupo);
      if (!x) { x = { grupo: l.grupo, items: [] }; g.push(x); }
      x.items.push(l);
    });
    return g;
  }, [codigos, conteos]);
  const alternarCodigo = (c) => setCodigosOff(s => { const t = new Set(s); if (t.has(c)) t.delete(c); else t.add(c); return t; });

  // Lista numerada de las fotos del espacio elegido: mismo número y color que su marca en el modelo
  // horizontal: tira deslizable (celular), para que el modelo con los números siga a la vista
  const listaDetalle = (pt, horizontal = false) => (
    <>
      <ol className={horizontal ? '-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1' : 'flex flex-col gap-2'} aria-label="Fotos numeradas">
        {pt.items.map((it, i) => {
          const color = colorDe(it.codigo);
          const activo = detActivo === i;
          return (
            <li key={`${it.ficha}-${it.n}`} id={`detalle-${i}`} className={horizontal ? 'w-[200px] shrink-0 snap-start' : ''}>
              <button type="button" onMouseEnter={() => setDetActivo(i)} onFocus={() => setDetActivo(i)}
                onClick={() => { setDetActivo(i); setVisor({ fotos: pt.fotos, indice: i }); }}
                aria-label={`Foto ${i + 1}: ${it.codigoFicha} ${it.lesion}, ${it.componente}. ${it.texto || ''} Toca para verla en grande.`}
                className={`flex w-full rounded-xl border p-2 text-left transition-colors ${horizontal ? 'h-full flex-col gap-1.5' : 'gap-2.5'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${activo ? 'border-slate-900 bg-slate-50 shadow-sm' : 'border-slate-200 hover:border-slate-400'}`}>
                <span className={`relative shrink-0 ${horizontal ? 'block w-full' : ''}`}>
                  <img src={it.foto.srcPequena} alt="" loading="lazy" className={`rounded-lg object-cover bg-slate-200 ${horizontal ? 'h-[64px] w-full' : 'h-[72px] w-24'}`} />
                  <span className="absolute -left-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-black ring-2 ring-white shadow"
                    style={{ background: color, color: textoSobre(color) }} aria-hidden="true">{i + 1}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="rounded px-1.5 py-0.5 text-[11px] font-black" style={{ background: color, color: textoSobre(color) }}>{it.codigoFicha}</span>
                    <span className="text-sm font-bold leading-tight text-slate-900">{it.lesion}</span>
                  </span>
                  <span className={`block text-xs text-slate-500 ${horizontal ? 'truncate' : ''}`}>{it.componente} · ficha {it.ficha}</span>
                  {it.texto && <span className={`mt-0.5 text-[13px] leading-snug text-slate-700 ${horizontal ? 'line-clamp-1' : 'line-clamp-3'}`}>{it.texto}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {pt.registro && (
        <div className={horizontal ? 'mt-2' : 'mt-3'}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Registro fotográfico del espacio · {pt.registro.fotos.length} fotos</p>
          <ul className={horizontal ? '-mx-1 mt-1 flex gap-1.5 overflow-x-auto px-1' : 'mt-1 grid grid-cols-3 gap-1.5'}>
            {pt.registro.fotos.map((f, i) => (
              <li key={f.src} className={horizontal ? 'w-20 shrink-0' : ''}>
                <button type="button" onClick={() => setVisor({ fotos: pt.registro.fotos, indice: i })} aria-label={`Ver foto ${i + 1} del registro de ${pt.registro.titulo}`}
                  className="block aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                  <img src={f.srcPequena} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
          {!horizontal && puedeAbrirFicha() && (
            <button type="button" onClick={() => abrirFicha(pt.registro.ficha)} className="mt-1.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:border-primary"><BookOpen size={16} aria-hidden="true" /> Abrir la ficha del espacio</button>
          )}
        </div>
      )}
      <p className={`mt-3 text-xs font-bold uppercase tracking-wide text-slate-500 ${horizontal ? 'hidden' : ''}`}>Fichas completas de lesión</p>
      <ul className={`mt-1 flex flex-col gap-1 ${horizontal ? 'hidden' : ''}`}>
        {[...new Set(pt.items.map(it => it.ficha))].map(id => {
          const f = lesiones.find(x => x.ficha === id);
          if (!f) return null;
          return (
            <li key={id}>
              <button type="button" onClick={() => setVisor({ fotos: f.fotosVisor, indice: 0 })}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-slate-200 px-2 text-left text-sm hover:border-primary">
                <b className="text-slate-900">{f.ficha}</b>
                <span className="min-w-0 flex-1 truncate text-slate-700">{f.codigo} {f.lesion} · {f.componente}</span>
                <span className="shrink-0 text-xs text-slate-500">{f.fotosVisor.length} fotos</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
  const panelLateral = esAncho && puntoSel?.tipo === 'lesion';

  // Contenido de la lista de daños (panel lateral en computador; hoja inferior en el celular)
  const leyendaContenido = (enHoja) => (<>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 id="leyenda3d" className="text-lg font-black text-slate-900">¿Qué daños hay?</h3>
              <p className="text-sm text-slate-600">{pisoNombre}{afect ? ` · ${Object.values(conteos).reduce((a, c) => a + c.n, 0)} zonas` : ''}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setVerAfect(v => !v)} aria-pressed={verAfect}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:border-primary">
              {verAfect ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />} {verAfect ? 'Ocultar todo' : 'Mostrar todo'}
            </button>
            {enHoja && <button type="button" onClick={() => setVerLeyenda(false)} aria-label="Cerrar la lista de daños" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={20} aria-hidden="true" /></button>}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 rounded-lg border border-slate-200 p-2">
            {hayTecho && (
              <div role="group" aria-label="Qué plano ver" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                {[['piso', 'Piso', 'Plantas: lo que se ve en el piso y los muros'], ['techo', 'Techo y estructura', 'Cielorrasos: lo que se ve al mirar hacia arriba (vigas, entrepisos)']].map(([id, txt, ayuda]) => (
                  <button key={id} type="button" onClick={() => { setCapaVista(id); setSeleccion(null); }} aria-pressed={capaVista === id} title={ayuda}
                    className={`min-h-[44px] rounded-md px-2 text-sm font-bold ${capaVista === id ? 'bg-white text-slate-900 shadow' : 'text-slate-600 hover:text-slate-900'}`}>{txt}</button>
                ))}
              </div>
            )}
            {capaVista === 'techo' && <p className="text-xs text-slate-600">Daños del cielorraso: vigas, entrepisos y techos vistos desde abajo, a su altura real.</p>}
            <div className="flex flex-wrap gap-1.5">
              {[[verCodigos, setVerCodigos, 'Códigos en el plano'], [verEjes, setVerEjes, 'Ejes A–K / 01–16']].map(([v, set, txt]) => (
                <button key={txt} type="button" onClick={() => set(x => !x)} aria-pressed={v}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${v ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-600'}`}>
                  {v ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />} {txt}
                </button>
              ))}
            </div>
          </div>
          {lesiones.length > 0 && (
            <div role="group" aria-label="Componente de las fichas de lesión" className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-slate-500">Fichas de lesión:</span>
              {FILTROS_COMPONENTE.map(([id, txt]) => (
                <button key={id} type="button" onClick={() => { setFiltroComp(id); setPuntoSel(null); }} aria-pressed={filtroComp === id}
                  className={`min-h-[44px] rounded-full border px-3 text-sm font-semibold ${filtroComp === id ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-primary'}`}>
                  {txt}
                </button>
              ))}
            </div>
          )}
          {puntosFotos.length > 0 && (() => {
            const enPiso = puntosFotos.filter(pt => pt.piso === pisoSel);
            const nFotos = enPiso.reduce((a, pt) => a + pt.fotos.length, 0);
            return (
              <section className="rounded-lg border border-slate-200 bg-slate-50 p-2" aria-label="Fotos del sitio">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: COLOR_FOTO.registro }}><Camera size={18} aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-[15px] font-black leading-tight text-slate-900">Fotos del sitio</h4>
                    <p className="text-xs text-slate-600">
                      {pisoSel === 'TODOS' ? 'Elige un piso para ver las cámaras' : enPiso.length ? `${enPiso.length} ${enPiso.length === 1 ? 'lugar' : 'lugares'} · ${nFotos} fotos en este piso` : 'Este piso no tiene fotos ubicadas'}
                    </p>
                  </div>
                  <button type="button" onClick={() => { setVerFotos(v => !v); setPuntoSel(null); }} aria-pressed={verFotos} aria-label={verFotos ? 'Ocultar las cámaras de fotos' : 'Mostrar las cámaras de fotos'}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200">
                    {verFotos ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
                  </button>
                </div>
                {pisoSel !== 'TODOS' && (
                  <div className="mt-1.5 flex flex-col gap-1" role="group" aria-label="Qué cámaras mostrar">
                    {[
                      ['registro', 'Registro de cada espacio', enPiso.length],
                      ['lesion', 'Fotos de las fichas de lesión', puntosLesion.filter(pt => pt.piso === pisoSel).reduce((a, pt) => a + pt.items.length, 0)],
                      ['obra', 'Fotos de obra', puntosFotos.filter(pt => pt.tipo === 'obra' && pt.piso === pisoSel).reduce((a, pt) => a + pt.fotos.length, 0)],
                    ].filter(([, , n]) => n > 0).map(([tipo, txt, n]) => (
                      <button key={tipo} type="button" onClick={() => { setVerTipo(v => ({ ...v, [tipo]: !v[tipo] })); setPuntoSel(null); }} aria-pressed={verTipo[tipo]}
                        className={`flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-white ${verTipo[tipo] ? 'text-slate-800' : 'text-slate-400'}`}>
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white" style={{ background: verTipo[tipo] ? COLOR_FOTO[tipo] : '#94a3b8' }}><Camera size={13} aria-hidden="true" /></span>
                        <span className="flex-1 leading-tight">{txt}</span>
                        <span className="text-xs tabular-nums text-slate-500">{n}</span>
                        {verTipo[tipo] ? <Eye size={16} aria-hidden="true" className="text-slate-500" /> : <EyeOff size={16} aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })()}
          {!afect && <p className="text-sm text-slate-600">Aún no se han exportado las afectaciones de los planos de calificación (Revit). El modelo ya se puede recorrer.</p>}
          {afect && grupos.length === 0 && <p className="text-sm text-slate-600">Este piso no tiene afectaciones registradas.</p>}
          <div className={`flex flex-col gap-3 pr-1 ${enHoja ? '' : 'overflow-y-auto'} ${verAfect ? '' : 'opacity-50'}`}>
            {grupos.map(g => {
              const IG = ICONO_GRUPO[g.grupo] || Droplets;
              const info = GRUPOS_AFECTACION[g.grupo];
              return (
                <section key={g.grupo}>
                  <div className="mb-1 flex items-center gap-2 text-slate-800">
                    <IG size={16} aria-hidden="true" className="text-slate-500" />
                    <h4 className="text-sm font-black">{info?.titulo || g.grupo}</h4>
                  </div>
                  {info && <p className="mb-1 text-xs text-slate-500">{info.texto}</p>}
                  <ul className="flex flex-col gap-1">
                    {g.items.map(l => {
                      const off = codigosOff.has(l.codigo);
                      const c = conteos[l.codigo];
                      const ab = abierto === l.codigo;
                      return (
                        <li key={l.codigo} className={`rounded-lg border ${hover === l.codigo ? 'border-slate-400' : 'border-transparent'} ${ab ? 'bg-slate-50' : ''}`}>
                          <div className="flex items-center">
                            <button type="button" onClick={() => setAbierto(ab ? null : l.codigo)} aria-expanded={ab}
                              className={`flex min-h-[48px] flex-1 items-center gap-2.5 rounded-lg px-2 text-left hover:bg-slate-50 ${off ? 'opacity-45' : ''}`}>
                              <span className="h-5 w-5 shrink-0 rounded border border-black/10" style={{ background: l.color }} aria-hidden="true" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-semibold leading-tight text-slate-900">{l.nombre}</span>
                                <span className="block text-xs text-slate-500 tabular-nums">{l.codigo} · {c.n} {c.n === 1 ? 'zona' : 'zonas'} · {m2(c.area)}</span>
                              </span>
                              <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform ${ab ? 'rotate-180' : ''}`} />
                            </button>
                            <button type="button" onClick={() => alternarCodigo(l.codigo)} aria-pressed={!off} aria-label={`${off ? 'Mostrar' : 'Ocultar'} ${l.nombre}`}
                              className="flex h-12 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100">
                              {off ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                            </button>
                          </div>
                          <AnimatePresence initial={false}>
                            {ab && (
                              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={t}
                                className="px-3 text-sm leading-snug text-slate-700">
                                <span className="block pb-2">{DESCRIPCION_AFECTACION[l.codigo] || 'Afectación marcada en los planos de calificación.'}</span>
                                {(() => {
                                  const fl = lesionesDe(pisoSel, l.codigo);
                                  const fotos = fl.flatMap(f => f.fotosVisor);
                                  if (!fotos.length) return null;
                                  return (
                                    <button type="button" onClick={() => setVisor({ fotos, indice: 0 })}
                                      className="mb-2 flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-left hover:border-primary">
                                      <img src={fotos[0].srcPequena} alt="" loading="lazy" className="h-9 w-12 shrink-0 rounded object-cover bg-slate-200" />
                                      <span className="flex-1 text-sm"><b className="text-slate-900">Ver {fotos.length} fotos</b> <span className="text-slate-600">de {fl.length === 1 ? `la ficha ${fl[0].ficha}` : `${fl.length} fichas`}</span></span>
                                      <Camera size={16} aria-hidden="true" className="text-slate-500" />
                                    </button>
                                  );
                                })()}
                              </motion.p>
                            )}
                          </AnimatePresence>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="mt-auto border-t border-slate-100 pt-2 text-xs text-slate-500">{meta ? `Fuente: ${meta.fuente} y planos de calificación (Revit).` : 'Cargando…'}</p>
  </>);

  if (!cfg.url) return <div className="p-6 text-slate-600">Este proyecto no tiene modelo 3D.</div>;

  const cargando = progreso.total > 0 && progreso.cargados < progreso.total;
  const pisosBoton = (meta?.pisos || []).filter(p => p.id !== 'OTROS').slice().reverse();
  const pisoNombre = pisoSel === 'TODOS' ? 'Todo el edificio' : meta?.pisos.find(p => p.id === pisoSel)?.nombre;
  const hl = hover ? infoCodigo(hover) : null;
  const sl = seleccion ? infoCodigo(seleccion.zona.codigo) : null;
  const IconoSel = sl ? ICONO_GRUPO[sl.grupo] || Droplets : null;
  const t = reducir ? { duration: 0 } : RESORTE;
  const pad = (codigo) => ({
    onPointerDown: (e) => { e.preventDefault(); motor.current?.teclas.add(codigo); },
    onPointerUp: () => motor.current?.teclas.delete(codigo),
    onPointerLeave: () => motor.current?.teclas.delete(codigo),
    onPointerCancel: () => motor.current?.teclas.delete(codigo),
    onContextMenu: (e) => e.preventDefault(),
  });
  const barra = 'rounded-xl border border-slate-200 bg-white/95 shadow-md backdrop-blur';
  const movil = !esAncho;
  // Pisos: columna completa si cabe; compacta en ventanas bajas; botón desplegable en el celular o si no cabe
  const pisosDesplegable = movil || (altoVisor > 0 && altoVisor < 360);
  const pisosCompactos = !pisosDesplegable && altoVisor > 0 && altoVisor < 470;
  const hayHoja = movil && (seleccion || (puntoSel && !panelLateral));
  const hojaAbierta = (hayHoja && !hojaMin) || (movil && verLeyenda);
  // Hoja inferior del celular: se arrastra desde el asa; hacia abajo se minimiza (o se cierra la lista)
  const propsHoja = (alCerrar) => (movil ? {
    drag: 'y', dragControls: arrastre, dragListener: false, dragConstraints: { top: 0, bottom: 0 }, dragElastic: { top: 0.05, bottom: 0.6 },
    onDragStart: () => { arrastrando.current = true; },
    onDragEnd: (e, info) => {
      setTimeout(() => { arrastrando.current = false; }, 50);
      if (info.offset.y > 50 || info.velocity.y > 500) { if (alCerrar) alCerrar(); else setHojaMin(true); }
      else if (info.offset.y < -40) setHojaMin(false);
    },
  } : {});
  const asa = (etiqueta, alTocar) => movil && (
    <button type="button" onPointerDown={(e) => arrastre.start(e)} onClick={() => { if (!arrastrando.current) alTocar(); }}
      aria-label={etiqueta} className="-mx-3 -mt-3 mb-0.5 flex h-8 w-[calc(100%+1.5rem)] touch-none items-center justify-center">
      <span className="h-1.5 w-11 rounded-full bg-slate-300" aria-hidden="true" />
    </button>
  );
  const claseHoja = movil
    ? 'absolute inset-x-0 bottom-0 z-30 max-h-[48%] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_rgba(15,23,42,0.18)]'
    : 'absolute bottom-2 left-[68px] z-30 max-h-[calc(100%-5rem)] w-[380px] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl';

  return (
    <div className={solo
      ? 'flex h-[100dvh] w-full flex-col gap-3 overflow-hidden lg:p-4'
      : 'flex-1 p-3 md:p-6 flex flex-col gap-3 max-w-[1600px] mx-auto w-full'}>
      <header className={`${solo && movil ? 'hidden' : 'flex'} items-center justify-between gap-2`}>
        <div className="min-w-0">
          {solo && <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{project?.name}</p>}
          <h2 className="truncate text-lg md:text-2xl font-black font-headline tracking-tight text-slate-900">Modelo 3D y afectaciones</h2>
          <p className="hidden md:block text-base text-slate-600">
            Elige un piso, gira el edificio y toca una mancha de color para saber qué daño es.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={compartir} aria-label="Compartir esta vista" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-bold text-white shadow-sm hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-4">
            <Share2 size={18} aria-hidden="true" /> <span className="hidden sm:inline">Compartir</span>
          </button>
          {cfg.trimbleUrl && !solo && (
            <a href={cfg.trimbleUrl} target="_blank" rel="noopener noreferrer" aria-label="Abrir en Trimble Connect"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <ExternalLink size={18} aria-hidden="true" /> <span className="hidden sm:inline">Trimble Connect</span>
            </a>
          )}
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      <div className={`grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-3 min-h-0 ${solo ? 'flex-1' : ''}`}>
        {/* ---------- Visor ---------- */}
        <div ref={contenedor}
          className={pantallaCompleta
            ? 'fixed inset-0 z-[60] bg-slate-100'
            : solo
              ? `relative h-full min-h-0 overflow-hidden bg-slate-100 ${movil ? '' : 'rounded-xl border border-slate-200'}`
              : 'relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100 h-[calc(100dvh-141px)] min-h-[400px] md:h-[72svh] lg:h-[76svh]'}>
          <div ref={montaje} className="absolute inset-0" />

          {/* Pisos, como un ascensor: arriba la cubierta, abajo el sótano */}
          {pisosDesplegable && (
            <button type="button" onClick={() => setPisosAbiertos(v => !v)} aria-expanded={pisosAbiertos} aria-controls="pisos3d"
              aria-label={`Piso: ${pisoNombre}. Cambiar de piso`}
              className={`absolute left-2 top-[70px] z-40 flex min-h-[52px] min-w-[52px] flex-col items-center justify-center rounded-xl px-1.5 ${pisosAbiertos ? 'bg-primary text-white shadow-md' : `${barra} text-slate-900`}`}>
              <span className={`text-[10px] font-black uppercase leading-none tracking-wide ${pisosAbiertos ? 'text-white/85' : 'text-slate-500'}`}>Piso</span>
              <span className="flex items-center gap-0.5 text-lg font-black leading-tight tabular-nums">
                {pisoSel === 'TODOS' ? <Building2 size={18} aria-hidden="true" /> : etiquetaPiso(meta?.pisos.find(p => p.id === pisoSel) || { id: pisoSel })}
                <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${pisosAbiertos ? 'rotate-180' : ''}`} />
              </span>
            </button>
          )}
          <AnimatePresence>
          {(!pisosDesplegable || pisosAbiertos) && (
          <motion.nav id="pisos3d" aria-label="Pisos" key="pisos"
            initial={pisosDesplegable ? { opacity: 0, y: -8 } : false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={t}
            className={`absolute left-2 z-40 flex flex-col items-center p-1 ${barra} ${pisosCompactos ? 'gap-0' : 'gap-0.5'} ${pisosDesplegable ? 'top-[128px] max-h-[calc(100%-136px)] overflow-y-auto' : 'inset-y-2 my-auto h-fit max-h-[calc(100%-1rem)] overflow-y-auto !z-20'}`}>
            {!pisosDesplegable && !pisosCompactos && <span className="px-1 pb-0.5 text-[11px] font-black uppercase tracking-wide text-slate-500">Pisos</span>}
            <Pista texto="Ver todo el edificio" lado="derecha">
              <button type="button" onClick={() => { elegirPiso('TODOS'); setPisosAbiertos(false); }} aria-pressed={pisoSel === 'TODOS'} aria-label="Todo el edificio"
                className={`flex ${pisosCompactos ? 'h-9' : 'h-11'} w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${pisoSel === 'TODOS' ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
                <Building2 size={20} aria-hidden="true" />
              </button>
            </Pista>
            {pisosBoton.map(p => {
              const n = (afect?.zonas || []).filter(z => z.piso === p.id).length;
              return (
                <Pista key={p.id} texto={`${p.nombre}${n ? ` · ${n} zonas con daños` : ''}`} lado="derecha">
                  <button type="button" onClick={() => { elegirPiso(p.id); setPisosAbiertos(false); }} aria-pressed={pisoSel === p.id} aria-label={p.nombre}
                    className={`relative flex ${pisosCompactos ? 'h-9' : 'h-11'} w-11 shrink-0 items-center justify-center rounded-lg text-base font-black tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${pisoSel === p.id ? 'bg-primary text-white' : 'text-slate-800 hover:bg-slate-100'}`}>
                    {etiquetaPiso(p)}
                    {n > 0 && <span className={`absolute right-1 top-1 h-2 w-2 rounded-full ${pisoSel === p.id ? 'bg-white' : 'bg-rose-500'}`} aria-hidden="true" />}
                  </button>
                </Pista>
              );
            })}
          </motion.nav>
          )}
          </AnimatePresence>

          {/* Vistas */}
          <div role="toolbar" aria-label="Vistas" className={`absolute right-2 top-2 z-20 flex gap-0.5 p-1 ${barra} ${movil ? 'left-2 justify-between' : ''}`}>
            {!movil && <Herramienta icono={Rotate3d} texto="Afuera" pista="Ver el edificio completo desde afuera" activo={modo === 'orbita' && pisoSel === 'TODOS'} onClick={() => { setPisoSel('TODOS'); setSeleccion(null); irA('exterior', 'TODOS'); }} />}
            <Herramienta icono={MapIcon} texto="Planta" pista="Mirar desde arriba, como un plano" onClick={() => irA('planta')} />
            <Herramienta icono={Footprints} texto="Caminar" pista={pisoSel === 'TODOS' ? 'Primero elige un piso para caminar por dentro' : 'Entrar al piso y caminar por dentro'} activo={modo === 'recorrido'} deshabilitado={pisoSel === 'TODOS'} presionable onClick={() => irA('recorrido')} />
            <Herramienta icono={Scissors} texto="Cortar" pista={pisoSel === 'TODOS' ? 'Primero elige un piso para cortarlo' : 'Quitar el techo para ver el piso por dentro (corte a 1,2 m)'} activo={pisoSel !== 'TODOS' && corte} deshabilitado={pisoSel === 'TODOS'} presionable onClick={() => setCorte(c => !c)} />
            <Herramienta icono={Camera} texto="Fotos" pista={pisoSel === 'TODOS' ? 'Elige un piso para ver las cámaras con las fotos de cada espacio' : verFotos ? 'Ocultar las cámaras con fotos del sitio' : 'Mostrar las cámaras con fotos del sitio'} activo={verFotos && puntosFotos.length > 0} presionable onClick={() => { setVerFotos(v => !v); setPuntoSel(null); }} />
            {movil && <Herramienta icono={Layers} texto="Daños" pista="Lista de daños, capas y fotos" activo={verLeyenda} presionable onClick={() => { setVerLeyenda(v => !v); setPuntoSel(null); setSeleccion(null); setPisosAbiertos(false); }} />}
            <Herramienta icono={CircleHelp} texto="Ayuda" pista="Cómo moverse y qué significa cada símbolo" onClick={() => setAyuda(true)} />
          </div>

          {/* Navegación: zoom, girar, inicio, brújula, pantalla completa */}
          <div role="toolbar" aria-label="Navegación" className={`absolute right-2 z-20 flex flex-col gap-0.5 p-1 ${barra} ${hojaAbierta ? 'hidden' : ''} ${hayHoja ? 'bottom-[96px]' : 'bottom-2'}`}>
            {!movil && <>
            <Herramienta icono={ZoomIn} texto="Acercar" pista="Acercar" conTexto={false} lado="izquierda" onClick={() => acercar(0.7)} />
            <Herramienta icono={ZoomOut} texto="Alejar" pista="Alejar" conTexto={false} lado="izquierda" onClick={() => acercar(1.4)} />
            <Herramienta icono={RotateCcw} texto="Girar a la izquierda" pista="Girar a la izquierda" conTexto={false} lado="izquierda" onClick={() => rotar(-30)} />
            <Herramienta icono={RotateCw} texto="Girar a la derecha" pista="Girar a la derecha" conTexto={false} lado="izquierda" onClick={() => rotar(30)} />
            </>}
            <Herramienta icono={House} texto="Volver al inicio" pista="Volver a la vista inicial" conTexto={false} lado="izquierda" onClick={() => elegirPiso('TODOS')} />
            <Pista texto="Brújula: la flecha roja apunta al norte. Tócala para poner el norte arriba." lado="izquierda">
              <button type="button" onClick={alNorte} aria-label="Poner el norte arriba" className="relative flex h-12 w-12 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                <span ref={brujula} className="flex flex-col items-center will-change-transform" aria-hidden="true">
                  <span className="text-[10px] font-black leading-none text-rose-600">N</span>
                  <Navigation2 size={18} className="fill-rose-600 text-rose-600" />
                </span>
              </button>
            </Pista>
            {(pantallaCompleta || (solo && movil)) && <Herramienta icono={Share2} texto="Compartir" pista="Compartir una imagen y el enlace a esta vista" conTexto={false} lado="izquierda" onClick={compartir} />}
            {!solo && <Herramienta icono={pantallaCompleta ? Minimize2 : Maximize2} texto={pantallaCompleta ? 'Salir de pantalla completa' : 'Pantalla completa'} pista={pantallaCompleta ? 'Salir de pantalla completa' : 'Ver en pantalla completa'} conTexto={false} lado="izquierda" onClick={() => setPantallaCompleta(v => !v)} />}
          </div>

          {/* Piso actual y carga */}
          <div className={`pointer-events-none absolute z-10 ${pisosDesplegable ? 'left-[66px] top-[82px]' : 'left-16 top-2'}`}>
            <span className="rounded-full bg-slate-900/80 px-3 py-1.5 text-sm font-bold text-white shadow">{pisoNombre}</span>
          </div>
          {cargando && (
            <div className={`absolute z-10 rounded-lg bg-white/95 px-3 py-2 text-sm text-slate-700 shadow flex items-center gap-2 ${pisosDesplegable ? 'left-[66px] top-[118px]' : 'left-16 top-12'}`} role="status">
              <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Cargando pisos {progreso.cargados}/{progreso.total}
            </div>
          )}

          {/* Nombre del daño bajo el cursor */}
          <div ref={etiquetaHover} className={`pointer-events-none absolute left-0 top-0 z-30 ${(hl && !seleccion) || hoverFoto ? 'opacity-100' : 'opacity-0'} transition-opacity`} aria-hidden="true">
            {hoverFoto ? (
              <span className="flex w-max max-w-[260px] items-center gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[13px] font-semibold text-white shadow-lg">
                <Camera size={14} aria-hidden="true" className="shrink-0" />
                <span>{hoverFoto.titulo} · {hoverFoto.fotos.length} {hoverFoto.fotos.length === 1 ? 'foto' : 'fotos'} <span className="whitespace-nowrap font-normal text-slate-300">· clic para ver</span></span>
              </span>
            ) : hl && (
              <span className="flex w-max max-w-[260px] items-center gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[13px] font-semibold text-white shadow-lg">
                <span className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-white/40" style={{ background: hl.color }} />
                <span>{hl.nombre} <span className="whitespace-nowrap font-normal text-slate-300">· clic para ver</span></span>
              </span>
            )}
          </div>

          {/* Cruceta para caminar (sirve en el celular) */}
          <AnimatePresence>
            {modo === 'recorrido' && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={t}
                className="absolute inset-x-0 bottom-2 z-20 flex justify-center pointer-events-none">
                <div className={`pointer-events-auto grid grid-cols-3 gap-1 p-1.5 ${barra}`} role="group" aria-label="Caminar">
                <span />
                <button type="button" {...pad('Avanzar')} aria-label="Avanzar" className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-800 active:bg-primary active:text-white select-none"><ArrowBigUp size={24} aria-hidden="true" /></button>
                <span />
                <button type="button" {...pad('GirarIzq')} aria-label="Girar a la izquierda" className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-800 active:bg-primary active:text-white select-none"><RotateCcw size={22} aria-hidden="true" /></button>
                <button type="button" {...pad('Retroceder')} aria-label="Retroceder" className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-800 active:bg-primary active:text-white select-none"><ArrowBigDown size={24} aria-hidden="true" /></button>
                <button type="button" {...pad('GirarDer')} aria-label="Girar a la derecha" className="flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-800 active:bg-primary active:text-white select-none"><RotateCw size={22} aria-hidden="true" /></button>
                <p className="col-span-3 pt-1 text-center text-[11px] font-semibold leading-tight text-slate-600">Mantén presionado para caminar</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Pista de gestos la primera vez */}
          <AnimatePresence>
            {verPista && modo !== 'recorrido' && !seleccion && !puntoSel && !verLeyenda && (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} transition={t}
                className={`absolute bottom-2 z-10 mx-auto flex max-w-md items-start gap-2 rounded-xl bg-slate-900/90 p-3 text-sm text-white shadow-lg ${movil ? 'left-2 right-[72px]' : 'left-[68px] right-[68px]'}`}>
                <p className="flex-1 leading-snug">
                  {tactil()
                    ? <>Un dedo: <b>mover</b> · Pellizcar: <b>acercar</b> · Dos dedos: <b>girar</b> · Toca un color: <b>ver el daño</b></>
                    : <>Arrastra: <b>mover</b> · Rueda: <b>acercar</b> · Clic derecho: <b>girar</b> · Clic en un color: <b>ver el daño</b></>}
                </p>
                <button type="button" onClick={cerrarPista} aria-label="Entendido, ocultar la pista" className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"><X size={18} aria-hidden="true" /></button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Ficha de la afectación tocada */}
          <AnimatePresence>
            {seleccion && sl && (
              <motion.section key={seleccion.idx} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={t}
                aria-label="Afectación seleccionada" {...propsHoja()} className={claseHoja}>
                {asa(hojaMin ? 'Mostrar el detalle del daño' : 'Minimizar para ver el modelo', () => setHojaMin(v => !v))}
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ring-1 ring-black/10" style={{ background: sl.color }}>
                    <IconoSel size={20} aria-hidden="true" className="drop-shadow" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{GRUPOS_AFECTACION[sl.grupo]?.titulo || sl.grupo} · {sl.codigo}</p>
                    <h3 className="text-lg font-black leading-tight text-slate-900">{sl.nombre}</h3>
                  </div>
                  <button type="button" onClick={() => setSeleccion(null)} aria-label="Cerrar" className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={20} aria-hidden="true" /></button>
                </div>
                {!(movil && hojaMin) && <>
                {DESCRIPCION_AFECTACION[sl.codigo] && <p className="mt-2 text-[15px] leading-snug text-slate-700">{DESCRIPCION_AFECTACION[sl.codigo]}</p>}
                <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-xs text-slate-500">Dónde</dt><dd className="font-bold text-slate-900">{seleccion.piso}</dd></div>
                  {seleccion.zona.area > 0 && <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-xs text-slate-500">Área de la zona</dt><dd className="font-bold text-slate-900 tabular-nums">{m2(seleccion.zona.area)}</dd></div>}
                </dl>
                {lesionesDe(seleccion.zona.piso, sl.codigo).map(f => (
                  <div key={f.ficha} className="mt-3 rounded-xl border border-slate-200 p-2.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Ficha de lesión {f.ficha}{f.componente ? ` · ${f.componente}` : ''}</p>
                    {f.descripcion && <p className={`mt-1 text-sm leading-snug text-slate-700 ${leerMas ? '' : 'line-clamp-3'}`}>{f.descripcion}</p>}
                    {leerMas && f.causa && <p className="mt-1.5 text-sm leading-snug text-slate-700"><b>Posible causa:</b> {f.causa}</p>}
                    {leerMas && f.espacios?.length > 0 && <p className="mt-1.5 text-sm text-slate-700"><b>Espacios afectados:</b> {f.espacios.join(', ')}</p>}
                    {(f.descripcion?.length > 160 || f.causa || f.espacios?.length) && (
                      <button type="button" onClick={() => setLeerMas(v => !v)} className="mt-1 min-h-[36px] text-sm font-semibold text-primary underline-offset-2 hover:underline">{leerMas ? 'Ver menos' : 'Leer causa y espacios'}</button>
                    )}
                    {f.fotosVisor.length > 0 && (
                      <ul className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {f.fotosVisor.map((ft, i) => (
                          <li key={ft.src}>
                            <button type="button" onClick={() => setVisor({ fotos: f.fotosVisor, indice: i })} aria-label={`Ver foto ${i + 1} de la ficha ${f.ficha}${ft.texto ? `: ${ft.texto}` : ''}`}
                              className="group block aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary">
                              <img src={ft.srcPequena} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105 motion-reduce:transition-none" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
                {fotosDeZona && (
                  <button type="button" onClick={() => abrirPuntoFotos(fotosDeZona)}
                    className="mt-2 flex min-h-[48px] w-full items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2 text-left hover:border-primary">
                    <img src={fotosDeZona.fotos[0]?.srcPequena} alt="" className="h-10 w-14 shrink-0 rounded object-cover bg-slate-200" loading="lazy" />
                    <span className="min-w-0 flex-1 text-sm"><b className="text-slate-900">Ver fotos del sitio</b><span className="block truncate text-slate-600">{fotosDeZona.titulo} · {fotosDeZona.fotos.length} fotos</span></span>
                    <Camera size={18} aria-hidden="true" className="shrink-0 text-slate-500" />
                  </button>
                )}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => verZona(seleccion.zona)} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-700 hover:border-primary"><ZoomIn size={16} aria-hidden="true" /> Acercar</button>
                  <button type="button" onClick={() => { alternarCodigo(sl.codigo); setSeleccion(null); }} aria-label="Ocultar este tipo de daño" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-700 hover:border-primary"><EyeOff size={16} aria-hidden="true" /> Ocultar</button>
                  <button type="button" onClick={compartir} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-2 text-sm font-bold text-white hover:opacity-90"><Share2 size={16} aria-hidden="true" /> Enviar</button>
                </div>
                </>}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Fotos del punto tocado (en pantallas anchas, las de lesión van en el panel lateral) */}
          <AnimatePresence>
            {puntoSel && !panelLateral && (
              <motion.section key={puntoSel.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={t}
                aria-label="Fotos del sitio" {...propsHoja()} className={claseHoja}>
                {asa(hojaMin ? 'Mostrar las fotos' : 'Minimizar para ver el modelo', () => setHojaMin(v => !v))}
                <div className="flex items-start gap-3">
                  <span className={`mt-0.5 h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${movil ? 'hidden' : 'flex'}`} style={{ background: COLOR_FOTO[puntoSel.tipo] }}>
                    <Camera size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{puntoSel.tipo === 'obra' ? 'Fotos de obra' : puntoSel.tipo === 'lesion' ? `Lesiones · ${puntoSel.items.length} ${puntoSel.items.length === 1 ? 'foto' : 'fotos'}` : 'Registro fotográfico'} · {meta?.pisos.find(p => p.id === puntoSel.piso)?.nombre}</p>
                    <h3 className="text-[17px] font-black leading-tight text-slate-900">{puntoSel.tipo === 'lesion' && puntoSel.lugar ? `${puntoSel.lugar} y alrededores` : puntoSel.cerca ? `Cerca de ${puntoSel.cerca}` : puntoSel.titulo}</h3>
                    {puntoSel.subtitulo && puntoSel.tipo === 'registro' && <p className="text-sm text-slate-600">{puntoSel.subtitulo}</p>}

                  </div>
                  {puntoSel.tipo === 'lesion' && (
                    <button type="button" onClick={compartir} aria-label="Enviar este espacio" className="-mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-primary hover:bg-slate-100"><Share2 size={20} aria-hidden="true" /></button>
                  )}
                  <button type="button" onClick={() => setPuntoSel(null)} aria-label="Cerrar" className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={20} aria-hidden="true" /></button>
                </div>
                {!(movil && hojaMin) && <>
                {puntoSel.tipo === 'lesion' && <div className="mt-2">{listaDetalle(puntoSel, true)}</div>}
                <ul className={`mt-3 grid grid-cols-3 gap-1.5 ${puntoSel.tipo === 'lesion' ? 'hidden' : ''}`}>
                  {puntoSel.fotos.map((f, i) => (
                    <li key={f.src}>
                      <button type="button" onClick={() => setVisor({ fotos: puntoSel.fotos, indice: i })} aria-label={`Ver foto ${i + 1} de ${puntoSel.fotos.length}${f.texto ? `: ${f.texto}` : ''}`}
                        className="group relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary">
                        <img src={f.srcPequena} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105 motion-reduce:transition-none" />
                        {f.fecha && <span className="absolute bottom-0 left-0 right-0 bg-black/55 px-1 py-0.5 text-[10px] font-semibold text-white">{f.fecha}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
                {puntoSel.tipo !== 'lesion' && <p className="mt-2 text-xs text-slate-500">Toca una foto para verla en grande y leer su descripción.</p>}
                <div className={`mt-2 grid gap-2 ${puntoSel.tipo === 'lesion' ? 'hidden' : ''} ${(puntoSel.tipo === 'registro' && puedeAbrirFicha()) ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {puntoSel.tipo === 'registro' && puedeAbrirFicha() && (
                    <button type="button" onClick={() => abrirFicha(puntoSel.ficha)} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-700 hover:border-primary"><BookOpen size={16} aria-hidden="true" /> Abrir la ficha</button>
                  )}
                  <button type="button" onClick={compartir} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-2 text-sm font-bold text-white hover:opacity-90"><Share2 size={16} aria-hidden="true" /> Enviar</button>
                </div>
                </>}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Lista de daños en el celular: hoja inferior sobre el modelo */}
          <AnimatePresence>
            {movil && verLeyenda && !panelLateral && (
              <motion.section key="leyenda" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={t}
                aria-labelledby="leyenda3d" {...propsHoja(() => setVerLeyenda(false))}
                className={`${claseHoja} !max-h-[72%] flex flex-col gap-2`}>
                {asa('Cerrar la lista de daños', () => setVerLeyenda(false))}
                {leyendaContenido(true)}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Compartir (computador, sin menú nativo) */}
          <AnimatePresence>
            {menuCompartir && (
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={t}
                role="dialog" aria-label="Compartir" className="absolute right-2 top-[76px] z-40 w-[280px] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
                <div className="mb-1 flex items-center justify-between">
                  <p className="font-black text-slate-900">Compartir</p>
                  <button type="button" onClick={() => setMenuCompartir(false)} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={18} aria-hidden="true" /></button>
                </div>
                <p className="mb-2 text-sm text-slate-600">{textoCompartir()}</p>
                <label htmlFor="enlace3d" className="sr-only">Enlace a esta vista</label>
                <input id="enlace3d" readOnly value={enlace()} onFocus={(e) => e.target.select()}
                  className="mb-2 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs text-slate-700" />
                <button type="button" onClick={copiarEnlace} className="mb-1 flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100"><Link2 size={18} aria-hidden="true" /> Copiar enlace a esta vista</button>
                <button type="button" onClick={descargarImagen} className="flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100"><Download size={18} aria-hidden="true" /> Descargar imagen</button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Aviso breve */}
          <AnimatePresence>
            {aviso && (
              <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={t}
                className="pointer-events-none absolute inset-x-2 top-[72px] z-50 flex justify-center">
                <p role="status" className="flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-lg">
                  <Check size={16} aria-hidden="true" /> {aviso}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Ayuda */}
          <AnimatePresence>
            {ayuda && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducir ? 0 : 0.15 }}
                className="absolute inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-2 sm:items-center" onClick={() => setAyuda(false)}>
                <motion.div role="dialog" aria-modal="true" aria-labelledby="ayuda3d" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={t}
                  onClick={(e) => e.stopPropagation()} className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <h3 id="ayuda3d" className="text-lg font-black text-slate-900">Cómo usar el modelo</h3>
                    <button type="button" onClick={() => setAyuda(false)} aria-label="Cerrar ayuda" className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={20} aria-hidden="true" /></button>
                  </div>
                  <h4 className="mt-2 text-sm font-black uppercase tracking-wide text-slate-500">Moverse</h4>
                  <ul className="mt-1 grid gap-1 text-[15px] text-slate-700">
                    <li><b>Computador:</b> arrastra para mover el plano, usa la rueda para acercar hacia donde apuntas y el clic derecho para girar.</li>
                    <li><b>Celular:</b> un dedo para mover, pellizca para acercar y gira con dos dedos.</li>
                    <li><b>Caminando:</b> arrastrar es mirar alrededor.</li>
                  </ul>
                  <h4 className="mt-3 text-sm font-black uppercase tracking-wide text-slate-500">Botones</h4>
                  <ul className="mt-1 grid gap-2 text-[15px] text-slate-700">
                    {[
                      [Building2, 'Pisos', movil ? 'Botón arriba a la izquierda: tócalo para cambiar de piso (S = sótano). El punto rojo indica que ese piso tiene daños.' : 'A la izquierda. Elige un piso (S = sótano). El punto rojo indica que ese piso tiene daños.'],
                      ...(movil ? [[Layers, 'Daños', 'Abre la lista de daños del piso, con su explicación, las capas y las fotos.']] : []),
                      [Rotate3d, 'Afuera', 'El edificio completo, visto desde afuera.'],
                      [MapIcon, 'Planta', 'Vista desde arriba, como un plano.'],
                      [Footprints, 'Caminar', 'Entra al piso; usa las flechas de la pantalla o W A S D.'],
                      [Scissors, 'Cortar', 'Quita lo que está encima para ver el piso por dentro.'],
                      [ZoomIn, 'Acercar y alejar', 'También con la rueda o pellizcando.'],
                      [RotateCw, 'Girar', 'Da la vuelta al edificio de a poco.'],
                      [House, 'Inicio', 'Vuelve a la vista inicial.'],
                      [Navigation2, 'Brújula', 'La flecha roja apunta al norte; tócala para poner el norte arriba.'],
                      [Camera, 'Fotos', 'Cámaras azules: registro fotográfico de cada espacio. Rojas: fotos de las fichas de lesión, donde se tomó cada una. Verdes: fotos de obra. Tócalas para ver las fotos.'],
                      [Share2, 'Compartir', 'Envía una imagen y un enlace que abre esta misma vista, en el mismo punto y desde el mismo ángulo.'],
                      ...(movil ? [[ChevronDown, 'Detalle abajo', 'Desliza hacia abajo la hoja de fotos o de un daño para ver el modelo; tócala para abrirla de nuevo.']] : []),
                    ].map(([I, n, d]) => (
                      <li key={n} className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><I size={18} aria-hidden="true" /></span>
                        <span><b>{n}.</b> {d}</span>
                      </li>
                    ))}
                  </ul>
                  <h4 className="mt-3 text-sm font-black uppercase tracking-wide text-slate-500">Colores</h4>
                  <p className="mt-1 text-[15px] text-slate-700">Cada mancha de color es un daño marcado en los planos de calificación. Tócala para ver qué es, dónde está y su área. En la lista <b>¿Qué daños hay?</b> puedes leer qué significa cada uno y encenderlo o apagarlo con el ojo.</p>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ---------- Leyenda ---------- */}
        <aside className={`rounded-xl border border-slate-200 bg-white p-3 flex-col gap-2 min-h-0 ${movil ? 'hidden' : 'flex'} ${solo ? 'h-full' : 'lg:max-h-[76svh]'}`} aria-labelledby={panelLateral ? 'detalle3d' : 'leyenda3d'}>
          {panelLateral ? (
            <motion.div key={puntoSel.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={t} className="flex min-h-0 flex-col gap-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Fichas de lesión · {meta?.pisos.find(p => p.id === puntoSel.piso)?.nombre}</p>
                  <h3 id="detalle3d" className="text-lg font-black leading-tight text-slate-900">{puntoSel.lugar ? `${puntoSel.lugar} y alrededores` : puntoSel.cerca ? `Cerca de ${puntoSel.cerca}` : 'Fotos en este punto'}</h3>
                  <p className="text-sm text-slate-600">{puntoSel.items.length} {puntoSel.items.length === 1 ? 'foto' : 'fotos'}. Cada número está en el modelo donde se tomó la foto.</p>
                </div>
                <button type="button" onClick={() => setPuntoSel(null)} aria-label="Cerrar y volver a la lista de daños" className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={20} aria-hidden="true" /></button>
              </div>
              <div className="min-h-0 overflow-y-auto pr-1">{listaDetalle(puntoSel)}</div>
              <button type="button" onClick={compartir} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-white hover:opacity-90"><Share2 size={16} aria-hidden="true" /> Enviar este espacio</button>
            </motion.div>
          ) : leyendaContenido(false)}
        </aside>
      </div>
      {visor && <FotoLightbox fotos={visor.fotos} indice={visor.indice} onIndice={(i) => setVisor(v => ({ ...v, indice: i }))} onCerrar={() => setVisor(null)} />}
    </div>
  );
}
