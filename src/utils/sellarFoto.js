// Sello de la foto (como el de las apps tipo Timestamp, pero con la planta del nivel):
// abajo a la izquierda fecha, hora, proyecto, nivel y punto; abajo a la derecha una mini-planta
// recortada al edificio con el marcador del sitio donde se tomó. Se dibuja sobre la foto ya
// comprimida y queda pegado en la imagen (informes, PDF, descargas).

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
      Promise.all([document.fonts.load(`800 ${Math.round(64 * u)}px Archivo`), document.fonts.load(`600 ${Math.round(24 * u)}px Inter`), document.fonts.load(`700 ${Math.round(24 * u)}px Inter`)]),
      new Promise(r => setTimeout(r, 1500))
    ]);
  } catch { /* fuente del sistema */ }
}

// Posición de la línea del punto en el sello (para volver a sellar)
export const LINEA_PUNTO = 3;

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
 *   lineas: textos del sello (la primera va en negrita); plano: nivel de planos.json; ubicacion: { x, y }
 *   cubrir: líneas del sello anterior, al volver a sellar una foto ya sellada: el recuadro nuevo se
 *   dibuja opaco y al menos tan ancho como el anterior, para taparlo por completo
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
  const m = Math.round(18 * u);    // margen al borde

  // ---- Mini-planta con el marcador (abajo a la derecha) ----
  let anchoPlano = 0;
  if (plano?.img && ubicacion && Number.isFinite(Number(ubicacion.x))) {
    try {
      const img = await cargarImagen(plano.img);
      const r = recorteEdificio(plano);
      const sx = (r.x / 100) * img.naturalWidth, sy = (r.y / 100) * img.naturalHeight;
      const sw = (r.w / 100) * img.naturalWidth, sh = (r.h / 100) * img.naturalHeight;
      const lado = Math.round(Math.min(W, H) * 0.34);
      const escala = Math.min(lado / sw, lado / sh);
      const pw = Math.round(sw * escala), ph = Math.round(sh * escala);
      const pad = Math.round(8 * u);
      const bx = W - m - pw - 2 * pad, by = H - m - ph - 2 * pad;
      ctx.fillStyle = cubrir ? '#ffffff' : 'rgba(255,255,255,0.92)';
      rectRedondeado(ctx, bx, by, pw + 2 * pad, ph + 2 * pad, 10 * u);
      ctx.fill();
      ctx.drawImage(img, sx, sy, sw, sh, bx + pad, by + pad, pw, ph);
      // Marcador
      const px = bx + pad + ((ubicacion.x - r.x) / r.w) * pw;
      const py = by + pad + ((ubicacion.y - r.y) / r.h) * ph;
      const rad = Math.max(7, 11 * u);
      ctx.beginPath();
      ctx.arc(px, py, rad * 1.9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220,38,38,0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.lineWidth = Math.max(2, 3 * u);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      anchoPlano = pw + 2 * pad + m;
    } catch {
      anchoPlano = 0; // sin planta: el sello lleva solo el texto
    }
  }

  // ---- Texto (abajo a la izquierda) ----
  // Jerarquía tipo "timestamp": hora grande (Archivo), fecha, línea divisoria y datos (Inter).
  // lineas: [hora, fecha, proyecto · nivel, punto, interventoría · semana]
  const textos = lineas.filter(Boolean);
  if (textos.length) {
    await cargarFuentes(u);
    const pad = Math.round(18 * u), gap = Math.round(6 * u), barra = Math.round(7 * u);
    const sans = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    const estilo = (i) => {
      if (i === 0) return { f: `800 ${Math.round(64 * u)}px Archivo, ${sans}`, alto: Math.round(66 * u), color: '#ffffff' };
      if (i === 1) return { f: `600 ${Math.round(27 * u)}px ${sans}`, alto: Math.round(32 * u), color: '#f1f5f9', divisor: true };
      if (i === textos.length - 1 && i > 2) return { f: `500 ${Math.round(21 * u)}px ${sans}`, alto: Math.round(27 * u), color: '#cbd5e1' };
      return { f: `${i === 2 ? 700 : 600} ${Math.round(24 * u)}px ${sans}`, alto: Math.round(30 * u), color: '#ffffff' };
    };
    const maxAncho = Math.max(W * 0.3, W - 2 * m - anchoPlano - 2 * pad - barra);
    // Ajusta cada línea al ancho disponible (recorta con …)
    const ajustar = (txt, f) => {
      ctx.font = f;
      if (ctx.measureText(txt).width <= maxAncho) return txt;
      let t = txt;
      while (t.length > 4 && ctx.measureText(`${t}…`).width > maxAncho) t = t.slice(0, -1);
      return `${t}…`;
    };
    const espacioDivisor = Math.round(12 * u);
    const filas = textos.map((txt, i) => {
      const e = estilo(i);
      const t = ajustar(txt, e.f);
      ctx.font = e.f;
      return { ...e, s: t, ancho: ctx.measureText(t).width };
    });
    // Al volver a sellar, el recuadro tapa también el texto anterior (mismas fuentes y posiciones)
    const anchoAnterior = (cubrir || []).filter(Boolean).reduce((max, txt, i) => {
      const e = estilo(i);
      ctx.font = e.f;
      return Math.max(max, ctx.measureText(ajustar(txt, e.f)).width);
    }, 0);
    const bw = Math.max(anchoAnterior, ...filas.map(f => f.ancho)) + 2 * pad + barra;
    const bh = filas.reduce((a, f) => a + f.alto + (f.divisor ? espacioDivisor : 0), 0) + gap * (filas.length - 1) + 2 * pad;
    const bx = m, by = H - m - bh;
    ctx.fillStyle = cubrir ? '#15181c' : 'rgba(15,18,22,0.66)';
    rectRedondeado(ctx, bx, by, bw, bh, 14 * u);
    ctx.fill();
    // Barra de acento a la izquierda
    ctx.fillStyle = '#f59e0b';
    rectRedondeado(ctx, bx, by, barra, bh, Math.min(barra / 2, 14 * u));
    ctx.fill();
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 3 * u;
    ctx.shadowOffsetY = 1 * u;
    const x = bx + barra + pad;
    let y = by + pad;
    filas.forEach(f => {
      ctx.font = f.f;
      ctx.fillStyle = f.color;
      ctx.fillText(f.s, x, y);
      y += f.alto + gap;
      if (f.divisor) {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x, y + espacioDivisor / 2 - u, Math.min(bw - 2 * pad - barra, 520 * u), Math.max(1, 1.5 * u));
        ctx.restore();
        y += espacioDivisor;
      }
    });
    ctx.shadowColor = 'transparent';
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo sellar la foto.'))), 'image/jpeg', calidad)
  );
}
