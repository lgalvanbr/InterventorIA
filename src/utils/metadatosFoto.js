// Metadatos de una foto antes de subirla: si ya trae sello de una app de marca de tiempo
// (Timestamp Camera, Timemark, GPS Map Camera…) y la hora real de la toma (EXIF).
//
// Se leen los primeros 256 KB del archivo: ahí están el EXIF y el XMP de un JPEG. Las apps de
// sello dejan su nombre en el campo Software, en la descripción, en el comentario o en el XMP.

const LECTURA = 256 * 1024;

// Apps que pegan fecha/hora en la imagen
// (sin letra antes: así "GPSTimeStamp" o "GPSDateStamp" del EXIF/XMP normal no cuentan)
const APPS_SELLO = /(?:^|[^a-z])(time\s*-?\s*stamp|timemark|time\s*mark|marca\s+de\s+tiempo|photo\s*stamp|auto\s*stamp|date\s*stamp|gps\s*map\s*camera|solocator|notecam)/i;

function texto(view, offset, length) {
  let s = '';
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
}

// Lee las etiquetas que interesan del EXIF (IFD0 y su sub-IFD Exif)
function leerExif(view, tiff) {
  const le = view.getUint16(tiff) === 0x4949;
  const u16 = (o) => view.getUint16(o, le);
  const u32 = (o) => view.getUint32(o, le);
  const out = {};
  const ifd = (start, nombres) => {
    if (start <= 0 || start + 2 > view.byteLength) return;
    const n = u16(start);
    for (let i = 0; i < n; i++) {
      const e = start + 2 + i * 12;
      if (e + 12 > view.byteLength) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      const nombre = nombres[tag];
      if (!nombre) continue;
      if (nombre === 'exifIfd') { out.exifIfd = tiff + u32(e + 8); continue; }
      if (type === 2 || type === 7) { // ASCII o UNDEFINED (UserComment)
        const at = count > 4 ? tiff + u32(e + 8) : e + 8;
        out[nombre] = texto(view, nombre === 'comentario' ? at + 8 : at, Math.min(count, 512));
      }
    }
  };
  ifd(tiff + u32(tiff + 4), { 0x010e: 'descripcion', 0x010f: 'marca', 0x0110: 'modelo', 0x0131: 'software', 0x8769: 'exifIfd' });
  if (out.exifIfd) ifd(out.exifIfd, { 0x9003: 'fechaOriginal', 0x9286: 'comentario' });
  return out;
}

// "2026:12:05 10:42:31" (hora local del celular; Colombia UTC-5, sin horario de verano)
function fechaExif(s) {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s || '');
  if (!m) return null;
  const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}-05:00`);
  return Number.isFinite(t) ? t : null;
}

/**
 * @param {File} file
 * @returns {Promise<{ selloDetectado: boolean, app: string, fechaOriginal: number|null }>}
 */
export async function leerMetadatos(file) {
  const vacio = { selloDetectado: false, app: '', fechaOriginal: null };
  try {
    const buf = await file.slice(0, LECTURA).arrayBuffer();
    const view = new DataView(buf);
    let exif = {};
    // JPEG: recorre los segmentos hasta el EXIF (APP1 "Exif\0\0")
    if (view.byteLength > 4 && view.getUint16(0) === 0xffd8) {
      let o = 2;
      while (o + 4 < view.byteLength) {
        if (view.getUint8(o) !== 0xff) break;
        const marker = view.getUint8(o + 1);
        const len = view.getUint16(o + 2);
        if (marker === 0xe1 && texto(view, o + 4, 4) === 'Exif') { exif = leerExif(view, o + 10); break; }
        if (marker === 0xda) break; // empieza la imagen
        o += 2 + len;
      }
    }
    // Además del EXIF, el nombre de la app puede venir en el XMP u otro texto del encabezado
    let encabezado = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 8192) encabezado += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    const campos = [exif.software, exif.descripcion, exif.comentario, exif.marca, exif.modelo, file.name].filter(Boolean).join(' | ');
    const enCampos = APPS_SELLO.exec(campos);
    const enXmp = /<x:xmpmeta|xmlns:xmp/i.test(encabezado) ? APPS_SELLO.exec(encabezado) : null;
    const hallazgo = enCampos || enXmp;
    return {
      selloDetectado: !!hallazgo,
      app: hallazgo ? (exif.software && APPS_SELLO.test(exif.software) ? exif.software : hallazgo[1]) : '',
      fechaOriginal: fechaExif(exif.fechaOriginal)
    };
  } catch {
    return vacio;
  }
}
