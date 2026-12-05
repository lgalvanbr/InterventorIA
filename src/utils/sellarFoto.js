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
function recorteEdificio(plano) {
  const cajas = plano?.espacios?.map(s => s.caja) || [];
  if (!cajas.length) return { x: 0, y: 0, w: 100, h: 100 };
  const pad = 2;
  const x0 = Math.max(0, Math.min(...cajas.map(c => c[0])) - pad), y0 = Math.max(0, Math.min(...cajas.map(c => c[1])) - pad);
  const x1 = Math.min(100, Math.max(...cajas.map(c => c[0] + c[2])) + pad), y1 = Math.min(100, Math.max(...cajas.map(c => c[1] + c[3])) + pad);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * @param {Blob} blob foto JPEG ya comprimida
 * @param {{ lineas: string[], plano?: object, ubicacion?: object, calidad?: number, cubrir?: string[] }} opciones
 *   lineas: textos del sello, de arriba abajo; plano: nivel de planos.json; ubicacion: { x, y }
 *   cubrir: líneas del sello anterior, al volver a sellar una foto ya sellada: se pone un fondo
 *   oscuro detrás del texto nuevo que tapa el anterior
 * @returns {Promise<Blob>} foto con el sello
 */
export async function sellarFoto(blob, { lineas = [], plano = null, ubicacion = null, calidad = 0.82, cubrir = null } = {}) {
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
      const r = recorteEdificio(plano);
      const sx = (r.x / 100) * img.naturalWidth, sy = (r.y / 100) * img.naturalHeight;
      const sw = (r.w / 100) * img.naturalWidth, sh = (r.h / 100) * img.naturalHeight;
      const lado = Math.round(Math.min(W, H) * 0.36);
      const escala = Math.min(lado / sw, lado / sh);
      const pw = Math.round(sw * escala), ph = Math.round(sh * escala);
      const bx = m, by = H - m - ph;
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by, pw, ph);
      ctx.globalAlpha = 0.62;
      ctx.drawImage(img, sx, sy, sw, sh, bx, by, pw, ph);
      ctx.restore();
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
  const textos = lineas.filter(Boolean);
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
