import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Box, Building2, ExternalLink, Eye, EyeOff, Footprints, Layers, Loader2, Scissors, View } from 'lucide-react';
import { useProject } from '../context/ProjectContext';

// Modelo 3D del edificio por pisos (GLB generados con scripts/proyectos/pedroa_modelo3d.py) con
// las afectaciones de los planos de calificación encima, piso por piso. Se navega alrededor
// (órbita) o por dentro del piso (recorrido con teclas / arrastre).

const chip = 'shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-sm font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const boton = 'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const ALTURA_OJOS = 1.6;
const CORTE_SOBRE_PISO = 1.2;
// Cota del piso terminado (nivel arquitectónico del IFC); el zmin de la malla puede quedar muy por debajo
const nivelDe = (meta, p) => {
  const ns = (meta?.niveles || []).filter(n => n.piso === p.id);
  const n = ns.find(x => /ARQUITECT/i.test(x.nombre)) || ns[ns.length - 1];
  return n ? n.cota : p.zmin;
};

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const unirUrl = (base, archivo) => new URL(archivo, new URL(base, window.location.href)).toString();

export default function Modelo3DView() {
  const project = useProject();
  const cfg = project?.modelo3d || {};
  const montaje = useRef(null);
  const motor = useRef(null); // { renderer, scene, camera, controls, pisos: Map, afect: Group, plano }
  const [meta, setMeta] = useState(null);
  const [afect, setAfect] = useState(null);
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState({ cargados: 0, total: 0 });
  const [pisoSel, setPisoSel] = useState('TODOS');
  const [corte, setCorte] = useState(true);
  const [modo, setModo] = useState('orbita'); // 'orbita' | 'recorrido'
  const [verAfect, setVerAfect] = useState(true);
  const [codigosOff, setCodigosOff] = useState(() => new Set());
  const [seleccion, setSeleccion] = useState(null); // afectación tocada

  // ---------- Datos ----------
  useEffect(() => {
    if (!cfg.url) return;
    fetch(cfg.url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setMeta).catch(e => setError(`No se encontró el modelo 3D (${e.message}).`));
    if (cfg.afectaciones) {
      fetch(cfg.afectaciones).then(r => (r.ok ? r.json() : null)).then(setAfect).catch(() => setAfect(null));
    }
  }, [cfg.url, cfg.afectaciones]);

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
    renderer.domElement.setAttribute('aria-label', 'Modelo 3D del edificio');
    renderer.domElement.setAttribute('role', 'img');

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

    // El IFC viene con z arriba (raiz lo pasa a y arriba) y orientado al norte real: el pivote lo
    // gira sobre su centro para que quede alineado con los planos (config.modelo3d.giroGrados)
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
    // Punto del modelo (x, y en planta, z arriba) en coordenadas de la escena
    const aMundo = (x, y, z) => new THREE.Vector3(x, z, -y).sub(centro).applyAxisAngle(new THREE.Vector3(0, 1, 0), giro).add(centro);

    const camera = new THREE.PerspectiveCamera(50, el.clientWidth / el.clientHeight, 0.1, 5000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reduceMotion();
    controls.dampingFactor = 0.08;

    camera.position.set(centro.x + radio * 1.3, centro.y + radio * 0.9, centro.z + radio * 1.3);
    controls.target.copy(centro);
    controls.update();

    const plano = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // corte horizontal (y arriba)
    const pisos = new Map();
    motor.current = { renderer, scene, camera, controls, pisos, afect: afectGrupo, raiz, plano, centro, radio, bb, aMundo };
    if (import.meta.env.DEV) window.__modelo3d = motor.current; // depuración local

    // Carga de los pisos, de abajo hacia arriba
    // Los GLB vienen simplificados y comprimidos con gltfpack (meshopt)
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
            // Color por vértice si lo trae; si no, el color del material de la categoría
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

    // Recorrido con teclado (W A S D / flechas; Q E bajar y subir)
    const teclas = new Set();
    const abajo = (e) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && document.activeElement === renderer.domElement) { teclas.add(e.code); e.preventDefault(); } };
    const arriba = (e) => teclas.delete(e.code);
    renderer.domElement.tabIndex = 0;
    window.addEventListener('keydown', abajo);
    window.addEventListener('keyup', arriba);

    const reloj = new THREE.Clock();
    let raf;
    const animar = () => {
      const dt = Math.min(reloj.getDelta(), 0.1);
      if (teclas.size) {
        const v = 4 * dt * (teclas.has('ShiftLeft') ? 3 : 1);
        const frente = new THREE.Vector3();
        camera.getWorldDirection(frente);
        frente.y = 0;
        frente.normalize();
        const lado = new THREE.Vector3().crossVectors(frente, camera.up).normalize();
        const mov = new THREE.Vector3();
        if (teclas.has('KeyW') || teclas.has('ArrowUp')) mov.add(frente);
        if (teclas.has('KeyS') || teclas.has('ArrowDown')) mov.sub(frente);
        if (teclas.has('KeyD') || teclas.has('ArrowRight')) mov.add(lado);
        if (teclas.has('KeyA') || teclas.has('ArrowLeft')) mov.sub(lado);
        if (teclas.has('KeyE')) mov.y += 1;
        if (teclas.has('KeyQ')) mov.y -= 1;
        mov.multiplyScalar(v);
        camera.position.add(mov);
        controls.target.add(mov);
      }
      controls.update();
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
      scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
      renderer.dispose();
      renderer.domElement.remove();
      motor.current = null;
    };
  }, [meta, cfg.url]);

  // ---------- Afectaciones (polígonos por piso, en metros locales del modelo) ----------
  const codigos = useMemo(() => afect?.leyenda || [], [afect]);
  useEffect(() => {
    const m = motor.current;
    if (!m || !afect) return;
    m.afect.clear();
    for (const z of afect.zonas || []) {
      const piso = meta?.pisos.find(p => p.id === z.piso);
      if (!piso || !z.puntos?.length) continue;
      const forma = new THREE.Shape(z.puntos.map(([x, y]) => new THREE.Vector2(x, y)));
      (z.huecos || []).forEach(h => forma.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y)))));
      const color = afect.leyenda?.find(l => l.codigo === z.codigo)?.color || '#e11d48';
      const malla = new THREE.Mesh(new THREE.ShapeGeometry(forma), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      malla.position.z = (z.cota ?? nivelDe(meta, piso)) + 0.06;
      malla.renderOrder = 2;
      malla.userData = { zona: z, piso: piso.nombre };
      m.afect.add(malla);
    }
  }, [afect, meta, progreso.cargados]);

  // ---------- Visibilidad por piso, corte y filtros ----------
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
      o.visible = verAfect && !codigosOff.has(z.codigo) && (pisoSel === 'TODOS' || i === idx);
    });
  }, [pisoSel, corte, verAfect, codigosOff, meta, progreso.cargados, afect]);

  // ---------- Cámara ----------
  const irA = (vista) => {
    const m = motor.current;
    if (!m || !meta) return;
    const sel = meta.pisos.find(p => p.id === pisoSel);
    const b = sel ? sel.bbox : m.bb;
    const y0 = sel ? nivelDe(meta, sel) : 0;
    const c = m.aMundo((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, y0);
    if (vista === 'planta') {
      m.camera.position.set(c.x, y0 + m.radio * 1.6, c.z + 0.01);
      m.controls.target.set(c.x, y0, c.z);
      setModo('orbita');
    } else if (vista === 'recorrido') {
      // Dentro del piso, a la altura de los ojos y sin corte (si no, los muros se ven cortados)
      m.camera.position.set(c.x, y0 + ALTURA_OJOS, c.z + 6);
      m.controls.target.set(c.x, y0 + ALTURA_OJOS, c.z);
      setCorte(false);
      setModo('recorrido');
      m.renderer.domElement.focus();
    } else {
      m.camera.position.set(m.centro.x + m.radio * 1.3, m.centro.y + m.radio * 0.9, m.centro.z + m.radio * 1.3);
      m.controls.target.copy(m.centro);
      setModo('orbita');
    }
    m.controls.update();
  };

  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    // En recorrido la órbita gira en el sitio (como mirar alrededor)
    m.controls.rotateSpeed = modo === 'recorrido' ? 0.35 : 1;
    m.controls.minDistance = modo === 'recorrido' ? 0.5 : 0.5;
  }, [modo]);

  // Tocar una afectación muestra qué es
  useEffect(() => {
    const m = motor.current;
    if (!m) return undefined;
    const ray = new THREE.Raycaster();
    const tocar = (e) => {
      const r = m.renderer.domElement.getBoundingClientRect();
      const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(p, m.camera);
      const hit = ray.intersectObjects(m.afect.children.filter(o => o.visible), false)[0];
      setSeleccion(hit ? hit.object.userData : null);
    };
    const el = m.renderer.domElement;
    let t0 = 0;
    const down = () => { t0 = performance.now(); };
    const up = (e) => { if (performance.now() - t0 < 250) tocar(e); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); };
  }, [meta, progreso.total]);

  if (!cfg.url) return <div className="p-6 text-slate-600">Este proyecto no tiene modelo 3D.</div>;

  const cargando = progreso.total > 0 && progreso.cargados < progreso.total;
  const leyendaUsada = codigos.filter(l => (afect?.zonas || []).some(z => z.codigo === l.codigo && (pisoSel === 'TODOS' || z.piso === pisoSel)));

  return (
    <div className="flex-1 p-3 md:p-6 flex flex-col gap-3 max-w-[1600px] mx-auto w-full">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-2">
        <div>
          <h2 className="text-xl md:text-2xl font-black font-headline tracking-tight text-slate-900">Modelo 3D y afectaciones</h2>
          <p className="text-sm text-slate-600">{meta ? `${meta.fuente} · ${meta.pisos.length} pisos` : 'Cargando…'}{afect ? ` · ${afect.zonas?.length || 0} zonas de afectación` : ' · afectaciones pendientes de exportar de Revit'}</p>
        </div>
        {cfg.trimbleUrl && (
          <a href={cfg.trimbleUrl} target="_blank" rel="noopener noreferrer" className={`${boton} border-slate-300 bg-white text-slate-700 hover:border-primary`}>
            <ExternalLink size={16} aria-hidden="true" /> Abrir en Trimble Connect
          </a>
        )}
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {/* Pisos */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label="Piso">
        {[{ id: 'TODOS', nombre: 'Todo el edificio' }, ...(meta?.pisos || [])].map(p => (
          <button key={p.id} type="button" aria-pressed={pisoSel === p.id} onClick={() => { setPisoSel(p.id); setSeleccion(null); }}
            className={`${chip} ${pisoSel === p.id ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300 hover:border-primary'}`}>
            {p.id === 'TODOS' ? <Building2 size={16} aria-hidden="true" /> : <Layers size={16} aria-hidden="true" />} {p.nombre}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-3 min-h-0">
        <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100 h-[62svh] lg:h-[72svh]">
          <div ref={montaje} className="absolute inset-0" />
          {cargando && (
            <div className="absolute top-3 left-3 rounded-lg bg-white/90 px-3 py-2 text-sm text-slate-700 shadow flex items-center gap-2" role="status">
              <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Cargando pisos {progreso.cargados}/{progreso.total}
            </div>
          )}
          {/* Vistas y herramientas */}
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-2 justify-center">
            <button type="button" onClick={() => irA('exterior')} className={`${boton} bg-white/95 border-slate-300 text-slate-700`}><Box size={16} aria-hidden="true" /> Exterior</button>
            <button type="button" onClick={() => irA('planta')} className={`${boton} bg-white/95 border-slate-300 text-slate-700`}><View size={16} aria-hidden="true" /> Planta</button>
            <button type="button" onClick={() => irA('recorrido')} aria-pressed={modo === 'recorrido'} className={`${boton} ${modo === 'recorrido' ? 'bg-primary text-white border-primary' : 'bg-white/95 border-slate-300 text-slate-700'}`}><Footprints size={16} aria-hidden="true" /> Recorrer</button>
            {pisoSel !== 'TODOS' && (
              <button type="button" onClick={() => setCorte(c => !c)} aria-pressed={corte} className={`${boton} ${corte ? 'bg-primary text-white border-primary' : 'bg-white/95 border-slate-300 text-slate-700'}`}><Scissors size={16} aria-hidden="true" /> Corte a 1,2 m</button>
            )}
          </div>
          {modo === 'recorrido' && (
            <p className="absolute top-3 right-3 max-w-[260px] rounded-lg bg-slate-900/80 px-3 py-2 text-xs text-white">
              Recorrido: W A S D o flechas para caminar, Q/E para bajar o subir, Mayús para ir más rápido. Arrastra para mirar alrededor; en el celular, arrastra con dos dedos para moverte.
            </p>
          )}
          {seleccion && (
            <div className="absolute top-3 left-3 max-w-[280px] rounded-lg bg-white px-3 py-2 text-sm shadow-lg border border-slate-200">
              <p className="font-black text-slate-900">{seleccion.zona.codigo} · {seleccion.zona.nombre || codigos.find(l => l.codigo === seleccion.zona.codigo)?.nombre}</p>
              <p className="text-slate-600">{seleccion.piso}{seleccion.zona.area ? ` · ${seleccion.zona.area.toFixed(1)} m²` : ''}</p>
            </div>
          )}
        </div>

        {/* Leyenda de afectaciones */}
        <aside className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2 min-h-0" aria-label="Afectaciones">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black text-slate-900">Afectaciones</h3>
            <button type="button" onClick={() => setVerAfect(v => !v)} aria-pressed={verAfect} className={`${boton} border-slate-300 text-slate-700`}>
              {verAfect ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />} {verAfect ? 'Visibles' : 'Ocultas'}
            </button>
          </div>
          {!afect && <p className="text-sm text-slate-600">Aún no se han exportado las afectaciones de los planos de calificación (Revit). El modelo ya se puede recorrer.</p>}
          {afect && leyendaUsada.length === 0 && <p className="text-sm text-slate-600">Este piso no tiene afectaciones registradas.</p>}
          <ul className="flex flex-col gap-1 overflow-y-auto max-h-[60svh]">
            {leyendaUsada.map(l => {
              const off = codigosOff.has(l.codigo);
              const n = (afect.zonas || []).filter(z => z.codigo === l.codigo && (pisoSel === 'TODOS' || z.piso === pisoSel)).length;
              return (
                <li key={l.codigo}>
                  <button type="button" aria-pressed={!off} onClick={() => setCodigosOff(s => { const t = new Set(s); if (t.has(l.codigo)) t.delete(l.codigo); else t.add(l.codigo); return t; })}
                    className={`w-full min-h-[44px] flex items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-slate-50 ${off ? 'opacity-45' : ''}`}>
                    <span className="h-4 w-4 rounded shrink-0 border border-black/10" style={{ background: l.color }} aria-hidden="true" />
                    <span className="font-bold text-slate-900 w-7">{l.codigo}</span>
                    <span className="flex-1 text-slate-700 leading-tight">{l.nombre}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{n}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
