// Texto limpio de un correo para compartirlo (grupo de WhatsApp, avisos): sin saludos, firmas,
// texto citado, encabezados de reenvío, membretes, enlaces de reuniones ni direcciones de correo.
import { displayName } from './correspondencia.js';

// Entidades HTML que algunos sistemas dejan en el texto plano (&#160; &#241; &nbsp; &amp;)
const ENTIDADES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const sinEntidades = (t) => t
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m);
// Sin guiones suaves ni caracteres invisibles
const nfc = (v) => sinEntidades(String(v ?? '')).replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '').normalize('NFC');

// Corta el cuerpo donde empieza lo que no es del mensaje: respuesta citada, firma, bloque de Teams
const CORTES = [
  /^\s*>/,                                                     // texto citado
  /^\s*(el|on)\s.+(escribió|wrote):\s*$/i,                     // "El jue, ... escribió:"
  /^\s*-{2,}\s*(mensaje original|original message)/i,
  /^\s*de:\s.+(enviado|sent):/i,                               // encabezado de Outlook en una línea
  /^\s*_{8,}\s*$/,                                             // bloque de Teams / avisos legales
  /^\s*--\s*$/,                                                // firma
  /^\s*(atentamente|cordialmente|saludos cordiales|cordial saludo|quedo atent[oa]|quedamos atent[oa]s)[\s,.:!]*$/i,
  /^\s*enviado desde mi\s/i,
  /^\s*este (correo|mensaje)\b.{0,60}(se genera|confidencial|es para uso)/i  // avisos legales y de Microsoft 365
];
const SALUDO = /^\s*(buen[oa]s?\s+(días|dias|tardes|noches)|buen día|buen dia|cordial saludo|estimad[oa]s?\b.*|señor(es|as)?\b.*|respetad[oa]s?\b.*|hola\b.*)[\s,.:!]*$/i;
const RUIDO = [
  /\[cid:[^\]]*\]/gi,                                          // imágenes incrustadas
  /<[^<>\s]+@[^<>\s]+>/g,                                      // <correo@dominio>
  /<https?:[^>]*>/g,                                           // <enlace> de Outlook
  /\bhttps?:\/\/(?!web\.connect\.trimble\.com)\S+/gi,          // enlaces (salvo Trimble Connect)
  /\*/g,                                                       // negritas de texto plano
  /\[[^\]]{1,40}\]/g,                                          // [icon], [image] y similares
  /\beste (correo|mensaje)\b.{0,60}(se genera|confidencial|es para uso).*$/i
];
// Saludo al comienzo del párrafo, con o sin nombre: "Buenas tardes Juan Fernando, ...", "Señor(a) X, ..."
const SALUDO_INICIAL = /^(cordial saludo|buen[oa]s?\s+(días|dias|tardes|noches)|buen día|buen dia|señor(\(a\)|es|as|a)?|estimad[oa]s?|respetad[oa]s?|hola)\b[^,.:;!]{0,60}[,.:;!]+\s*/i;

// Correo reenviado con poco texto propio ("PSI."): el contenido es el del mensaje original
function cuerpoUtil(cuerpo) {
  const t = nfc(cuerpo).replace(/\r/g, '');
  const m = t.match(/^-{5,}\s*(forwarded message|mensaje reenviado)\s*-{5,}\s*$/im);
  if (!m) return t;
  const antes = t.slice(0, m.index).trim();
  if (antes.replace(/\W/g, '').length > 40) return antes;
  // Salta las líneas de encabezado del reenvío (De:, Date:, Subject:, To:, Cc: y sus continuaciones)
  const despues = t.slice(m.index + m[0].length).replace(/^\s*\n/, '');
  const fin = despues.search(/\n\s*\n/);
  return fin === -1 ? despues : despues.slice(fin);
}

/** Resumen corto y limpio del cuerpo de un correo. */
export function resumenLimpio(cuerpo = '', max = 360) {
  const lineas = [];
  for (const l of cuerpoUtil(cuerpo).split('\n')) {
    if (CORTES.some(r => r.test(l))) break;
    lineas.push(l);
  }
  // Párrafos con texto corrido (los membretes, fechas y nombres sueltos quedan fuera)
  const parrafos = lineas.join('\n').split(/\n\s*\n/)
    .map(p => p.split('\n').filter(l => !SALUDO.test(l)).join(' '))
    .map(p => RUIDO.reduce((s, r) => s.replace(r, ' '), p).replace(/\s+/g, ' ').trim())
    .map(p => p.replace(/^(asunto|ref(erencia)?)\s*:\s*/i, '').replace(SALUDO_INICIAL, '').replace(/^cordial saludo[,.]?\s*/i, ''))
    .filter(p => p.length >= 40 && (p.match(/\b[a-záéíóúñ]{3,}\b/g) || []).length >= 5);
  let texto = parrafos.join(' ').trim();
  texto = texto.charAt(0).toUpperCase() + texto.slice(1);
  if (texto.length <= max) return texto;
  // Corta en el último punto antes del límite (o en una palabra)
  const corte = texto.slice(0, max);
  const punto = corte.lastIndexOf('. ');
  texto = punto > max * 0.5 ? corte.slice(0, punto + 1) : `${corte.slice(0, corte.lastIndexOf(' '))}…`;
  return texto;
}

// Nombres de las personas o entidades (sin direcciones); la cuenta propia es "Interventoría"
// alias: [[parte de la dirección, nombre]] para direcciones sin nombre (p. ej. el correo del consultor)
export function nombresCortos(lista = '', { propio = [], alias = [], max = 3 } = {}) {
  const nombres = [];
  for (const parte of nfc(lista).split(/,(?![^<]*>)/)) {
    const correo = (parte.match(/<([^>]+)>/)?.[1] || parte).trim().toLowerCase();
    if (!correo) continue;
    if (propio.some(p => p && correo.includes(String(p).toLowerCase()))) { nombres.push('Interventoría'); continue; }
    let n = displayName(parte).replace(/\s+via\s+.*$/i, '').replace(/^'+|'+$/g, '').trim();
    if (!n || n.includes('@')) n = alias.find(([m]) => m && correo.includes(String(m).toLowerCase()))?.[1] || correo.split('@')[0];
    nombres.push(n);
  }
  const unicos = [...new Set(nombres)];
  return unicos.length > max ? `${unicos.slice(0, max).join(', ')} y ${unicos.length - max} más` : unicos.join(', ');
}

// Adjuntos que dicen algo (sin invitaciones de calendario ni imágenes de firmas)
export function adjuntosUtiles(nombres = '', max = 2) {
  const lista = [...new Set(nfc(nombres).split('|').map(s => s.trim()))]
    .filter(n => n && !/\.(ics|png|jpe?g|gif|bmp)$/i.test(n) && !/^(image|outlook|logo)/i.test(n));
  if (!lista.length) return '';
  const corto = (n) => (n.length > 70 ? `${n.slice(0, 67)}…` : n);
  return lista.length > max ? `${lista.slice(0, max).map(corto).join(', ')} y ${lista.length - max} más` : lista.map(corto).join(', ');
}

const ddmm = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

/** Mensaje para el grupo: de qué se trata, de quién, para quién, quién está a cargo y para cuándo. */
export function mensajeGrupo(item, { responsable, componente, fechaLimite, requiereRespuesta } = {}, { proyecto = '', propio = [], alias = [] } = {}) {
  const resumen = resumenLimpio(item.cuerpo || item.resumen || '');
  const vence = item.tipo === 'recibido' && requiereRespuesta && (fechaLimite || item.plazo);
  const adjuntos = adjuntosUtiles(item.adjuntosNombres);
  return [
    `*${proyecto ? `${proyecto} · ` : ''}Correspondencia*`,
    `*${item.asunto || '(sin asunto)'}*`,
    item.radicado && `Radicado: ${item.radicado}`,
    `${item.tipo === 'enviado' ? 'Enviado' : 'Recibido'} el ${ddmm(item.fecha)}`,
    `De: ${nombresCortos(item.remitente, { propio, alias }) || '—'}`,
    `Para: ${nombresCortos(item.destinatario, { propio, alias }) || '—'}`,
    componente && `Especialidad: ${componente}`,
    `*Responsable: ${responsable?.trim() || 'por asignar'}*`,
    vence && `*Responder a más tardar: ${ddmm(vence)}*`,
    adjuntos && `Adjuntos: ${adjuntos}`,
    resumen && `\n${resumen}`
  ].filter(Boolean).join('\n');
}

// Datos del proyecto para los nombres: la cuenta propia y los alias del contratista
export function contextoNombres(config = {}) {
  const corr = config.correspondencia || {};
  const contratista = (config.contratos || []).map(c => c.contratista).find(Boolean) || '';
  return {
    proyecto: config.marca?.nombreCorto || config.nombre || '',
    propio: [corr.cuentaPropia, corr.dominioPropio].filter(Boolean),
    alias: contratista ? (corr.dominiosContratista || []).filter(d => d.includes('@') || d.includes('.')).map(d => [d, contratista]) : []
  };
}
