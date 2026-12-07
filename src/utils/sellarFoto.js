// Sello de la foto al estilo de las apps Timestamp: abajo a la derecha, texto blanco alineado a la
// derecha con sombra (fecha y hora, proyecto, nivel, punto, interventoría); abajo a la izquierda,
// en vez del mapa, la planta del nivel semitransparente con el punto donde se tomó. Se dibuja
// sobre la foto ya comprimida y queda pegado en la imagen (informes, PDF, descargas).

const imagenes = new Map();
function cargarImagen(url) {
  if (!imagenes.has(url)) {
    imagenes.set(url, new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => { imagenes.delete(url); reject(new Error('No se pudo cargar la planta.')); };
      img.src = url;
    }));
  }
  return imagenes.get(url);
}

const ZONA = 'America/Bogota';

// Fuentes de la app (Google Fonts) para el lienzo; si no cargan, se usa la del sistema
async function cargarFuentes(u) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`500 ${Math.round(40 * u)}px Inter`), document.fonts.load(`600 ${Math.round(40 * u)}px Inter`)]),
      new Promise(r => setTimeout(r, 1500))
    ]);
  } catch { /* fuente del sistema */ }
}

// Posición de la línea del punto en el sello (para volver a sellar)
// lineas: [fecha y hora, proyecto, nivel, punto, interventoría · semana]
export const LINEA_PUNTO = 3;

// "Dic 5, 2026 10:58:12" (como Timestamp: hora de 24 h con segundos)
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export function fechaHoraSello(ms) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(ms || Date.now())).map(x => [x.type, x.value]));
  return `${MESES[Number(partes.month) - 1]} ${partes.day}, ${partes.year} ${partes.hour}:${partes.minute}:${partes.second}`;
}

// "10:51 a. m."
export function horaSello(ms) {
  return new Date(ms || Date.now()).toLocaleTimeString('es-CO', { timeZone: ZONA, hour: 'numeric', minute: '2-digit', hour12: true });
}
// "sábado, 5 de diciembre de 2026"
export function fechaLargaSello(ms) {
  return new Date(ms || Date.now()).toLocaleDateString('es-CO', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function fechaSello(ms) {
  const d = new Date(ms || Date.now());
  const fecha = d.toLocaleDateString('es-CO', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = d.toLocaleTimeString('es-CO', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: true });
  return `${fecha} · ${hora}`;
}

function rectRedondeado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Recorte de la planta al contorno del edificio (cajas de los espacios + margen), en %
// pad: margen en % (con calles, más margen para escribirlas; puede salirse de la lámina)
function recorteEdificio(plano, pad = 2) {
  const cajas = plano?.espacios?.map(s => s.caja) || [];
  if (!cajas.length) return { x: 0, y: 0, w: 100, h: 100 };
  const x0 = Math.min(...cajas.map(c => c[0])) - pad, y0 = Math.min(...cajas.map(c => c[1])) - pad;
  const x1 = Math.max(...cajas.map(c => c[0] + c[2])) + pad, y1 = Math.max(...cajas.map(c => c[1] + c[3])) + pad;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * @param {Blob} blob foto JPEG ya comprimida
 * @param {{ lineas: string[], plano?: object, ubicacion?: object, calidad?: number, cubrir?: string[], orientacion?: object }} opciones
 *   orientacion: { norteGrados, calles: { arriba, derecha, abajo, izquierda } } para la mini-planta
 *   lineas: textos del sello, de arriba abajo; plano: nivel de planos.json; ubicacion: { x, y }
 *   cubrir: líneas del sello anterior, al volver a sellar una foto ya sellada: se pone un fondo
 *   oscuro detrás del texto nuevo que tapa el anterior, y la planta anterior se tapa
 *   taparPlano: tapa la planta anterior antes de dibujar la nueva (también con cubrir)
 *   soloPlano: no dibuja el texto (para actualizar solo la planta de una foto ya sellada)
 * @returns {Promise<Blob>} foto con el sello
 */
export async function sellarFoto(blob, { lineas = [], plano = null, ubicacion = null, calidad = 0.82, cubrir = null, orientacion = null, taparPlano = false, soloPlano = false } = {}) {
  const foto = await createImageBitmap(blob);
  const W = foto.width, H = foto.height;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(foto, 0, 0);
  foto.close?.();

  const u = Math.max(W, H) / 1600; // unidad: el sello se ve igual en fotos de cualquier tamaño
  const m = Math.round(26 * u);    // margen al borde

  // ---- Planta semitransparente con el punto (abajo a la izquierda, donde Timestamp pone el mapa) ----
  let anchoPlano = 0;
  if (plano?.img && ubicacion && Number.isFinite(Number(ubicacion.x))) {
    try {
      const img = await cargarImagen(plano.img);
      const calles = orientacion?.calles || null;
      const r = recorteEdificio(plano, calles ? 8 : 2);
      const sx = (r.x / 100) * img.naturalWidth, sy = (r.y / 100) * img.naturalHeight;
      const sw = (r.w / 100) * img.naturalWidth, sh = (r.h / 100) * img.naturalHeight;
      const lado = Math.round(Math.min(W, H) * 0.38);
      const escala = Math.min(lado / sw, lado / sh);
      const pw = Math.round(sw * escala), ph = Math.round(sh * escala);
      const bx = m, by = H - m - ph;
      // Al volver a sellar: velo blanco sobre la planta anterior (ocupaba como mucho este cuadro)
      if (cubrir || taparPlano) {
        const L = Math.round(Math.min(W, H) * 0.38) + Math.ceil(3 * u);
        const ancho = Math.max(L, pw), alto = Math.max(L, ph);
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        ctx.fillRect(m - Math.ceil(2 * u), H - m - alto, ancho + Math.ceil(2 * u), alto + Math.ceil(2 * u));
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by, pw, ph);
      ctx.globalAlpha = 0.62;
      // Solo la parte del recorte que cae dentro de la lámina (el margen de las calles queda en blanco)
      const cx0 = Math.max(0, sx), cy0 = Math.max(0, sy);
      const cx1 = Math.min(img.naturalWidth, sx + sw), cy1 = Math.min(img.naturalHeight, sy + sh);
      if (cx1 > cx0 && cy1 > cy0) {
        ctx.drawImage(img, cx0, cy0, cx1 - cx0, cy1 - cy0,
          bx + (cx0 - sx) * escala, by + (cy0 - sy) * escala, (cx1 - cx0) * escala, (cy1 - cy0) * escala);
      }
      ctx.restore();

      // Calles alrededor del edificio y norte
      if (calles) {
        const t = Math.max(11, Math.round(17 * u));
        ctx.save();
        ctx.font = `700 ${t}px Inter, Roboto, system-ui, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(15,23,42,0.9)';
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = Math.max(2, 3 * u);
        ctx.lineJoin = 'round';
        const margen = (4 / r.w) * pw; // centro del margen de 8 %
        const escribir = (texto, x, y, ang) => {
          if (!texto) return;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate((ang * Math.PI) / 180);
          ctx.strokeText(texto.toUpperCase(), 0, 0);
          ctx.fillText(texto.toUpperCase(), 0, 0);
          ctx.restore();
        };
        escribir(calles.arriba, bx + pw / 2, by + margen, 0);
        escribir(calles.abajo, bx + pw / 2, by + ph - margen, 0);
        escribir(calles.izquierda, bx + margen, by + ph / 2, -90);
        escribir(calles.derecha, bx + pw - margen, by + ph / 2, 90);
        ctx.restore();
      }
      if (orientacion && Number.isFinite(Number(orientacion.norteGrados))) {
        const rc = Math.max(10, 16 * u);
        const ncx = bx + pw - rc - 4 * u, ncy = by + rc + 4 * u;
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(ncx, ncy, rc, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(ncx, ncy);
        ctx.rotate((Number(orientacion.norteGrados) * Math.PI) / 180);
        ctx.beginPath();
        ctx.moveTo(0, -rc * 0.85);
        ctx.lineTo(rc * 0.32, rc * 0.1);
        ctx.lineTo(-rc * 0.32, rc * 0.1);
        ctx.closePath();
        ctx.fillStyle = '#b91c1c';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.font = `800 ${Math.round(rc * 0.8)}px Inter, Roboto, system-ui, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0f172a';
        // "N" en la punta de la flecha, siempre derecha
        const a = (Number(orientacion.norteGrados) * Math.PI) / 180;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = Math.max(2, 3 * u);
        const tx = ncx + Math.sin(a) * rc * 1.45, ty = ncy - Math.cos(a) * rc * 1.45;
        ctx.strokeText('N', tx, ty);
        ctx.fillText('N', tx, ty);
        ctx.restore();
      }
      // Marcador opaco, como el pin del mapa
      const px = bx + ((ubicacion.x - r.x) / r.w) * pw;
      const py = by + ((ubicacion.y - r.y) / r.h) * ph;
      const rad = Math.max(8, 13 * u);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 4 * u;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py - rad * 1.6, rad, Math.PI * 0.75, Math.PI * 0.25);
      ctx.closePath();
      ctx.fillStyle = '#e11d48';
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(px, py - rad * 1.6, rad * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      anchoPlano = pw + m;
    } catch {
      anchoPlano = 0; // sin planta: el sello lleva solo el texto
    }
  }

  // ---- Texto (abajo a la derecha, alineado a la derecha, sin recuadro) ----
  const textos = soloPlano ? [] : lineas.filter(Boolean);
  if (textos.length) {
    await cargarFuentes(u);
    const tam = Math.round(40 * u), alto = Math.round(48 * u);
    const sans = 'Inter, Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    const fuente = (i) => `${i === 0 ? 600 : 500} ${tam}px ${sans}`;
    const maxAncho = Math.max(W * 0.35, W - 2 * m - anchoPlano);
    const ajustar = (txt, f) => {
      ctx.font = f;
      if (ctx.measureText(txt).width <= maxAncho) return txt;
      let t = txt;
      while (t.length > 4 && ctx.measureText(`${t}…`).width > maxAncho) t = t.slice(0, -1);
      return `${t}…`;
    };
    const filas = textos.map((txt, i) => {
      const f = fuente(i);
      const t = ajustar(txt, f);
      ctx.font = f;
      return { f, s: t, ancho: ctx.measureText(t).width };
    });
    const x = W - m;
    const y0 = H - m - filas.length * alto;
    // Al volver a sellar: fondo oscuro que tapa el texto anterior
    if (cubrir) {
      const anteriores = cubrir.filter(Boolean);
      const anchoAnterior = anteriores.reduce((max, txt, i) => {
        const f = fuente(i);
        ctx.font = f;
        return Math.max(max, ctx.measureText(ajustar(txt, f)).width);
      }, 0);
      const pad = Math.round(14 * u);
      const bw = Math.max(anchoAnterior, ...filas.map(f => f.ancho)) + 2 * pad;
      const bh = Math.max(anteriores.length, filas.length) * alto + 2 * pad;
      ctx.fillStyle = 'rgba(20,22,26,0.85)';
      rectRedondeado(ctx, x - bw + pad, H - m - bh + pad, bw, bh, 12 * u);
      ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    ctx.lineJoin = 'round';
    filas.forEach((f, i) => {
      const y = y0 + i * alto;
      ctx.font = f.f;
      // Contorno y sombra suaves para leer sobre fondos claros (como Timestamp)
      ctx.lineWidth = Math.max(2, 3 * u);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.strokeText(f.s, x, y);
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 5 * u;
      ctx.shadowOffsetY = 1.5 * u;
      ctx.fillText(f.s, x, y);
      ctx.shadowColor = 'transparent';
    });
    ctx.textAlign = 'left';
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo sellar la foto.'))), 'image/jpeg', calidad)
  );
}
