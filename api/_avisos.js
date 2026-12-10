// Avisos por WhatsApp (CallMeBot): cuando llegan correos nuevos o se suben fotos.
// Apagado hasta que se configure en Vercel la variable AVISOS_WHATSAPP_<PROYECTO> (p. ej.
// AVISOS_WHATSAPP_PEDROA) con "telefono:clave" de cada persona, separados por ";":
//   573001234567:1234567;573109876543:7654321
// Cada persona obtiene su clave escribiéndole al bot de CallMeBot desde su WhatsApp. El texto del
// aviso pasa por ese servicio (gratuito, de terceros); no se envían los cuerpos de los correos.
import { addBusinessDays, DEFAULT_PLAZO_DIAS_HABILES } from '../src/data/correspondencia.js';
import { nombresCortos, contextoNombres } from '../src/data/mensajeCorreo.js';

const APP_URL = 'https://interventor-ia.vercel.app';
const ESPERA_FOTOS_MIN = 15; // un aviso de fotos por frente cada 15 minutos como máximo

function destinatarios(projectId) {
  const valor = process.env[`AVISOS_WHATSAPP_${String(projectId).toUpperCase().replace(/-/g, '_')}`] || '';
  return valor.split(/[;\n]/).map(s => s.trim()).filter(Boolean).map(s => {
    const [telefono, clave] = s.split(':').map(x => (x || '').trim());
    return { telefono: telefono.replace(/[^\d+]/g, ''), clave };
  }).filter(d => d.telefono && d.clave);
}

export const avisosActivos = (projectId) => destinatarios(projectId).length > 0;

async function enviar(projectId, texto) {
  const lista = destinatarios(projectId);
  await Promise.all(lista.map(async ({ telefono, clave }) => {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(telefono)}&text=${encodeURIComponent(texto)}&apikey=${encodeURIComponent(clave)}`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) console.warn('Aviso WhatsApp no enviado:', r.status);
    } catch (err) {
      console.warn('Aviso WhatsApp falló:', err.message);
    }
  }));
}

const ddmm = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const corto = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Correos nuevos que llegaron en una sincronización (solo los recibidos). */
export async function avisarCorreos(projectId, config, nuevos) {
  if (!avisosActivos(projectId)) return;
  const recibidos = nuevos.filter(i => i.tipo === 'recibido');
  if (!recibidos.length) return;
  const ctx = contextoNombres(config);
  const plazo = config?.correspondencia?.plazoDiasHabiles || DEFAULT_PLAZO_DIAS_HABILES;
  const lineas = recibidos.slice(0, 6).map(i => {
    const vence = i.requiereRespuesta ? (i.fechaLimite || (i.fecha ? addBusinessDays(i.fecha, plazo) : '')) : '';
    const de = nombresCortos(i.remitente, { ...ctx, max: 1 });
    return `• ${i.componente ? `[${i.componente}] ` : ''}${de}: ${corto(i.asunto || '(sin asunto)', 90)}${vence ? ` (responder antes del ${ddmm(vence)})` : ''}`;
  });
  const mas = recibidos.length > 6 ? `\n… y ${recibidos.length - 6} más` : '';
  const texto = `*${ctx.proyecto || 'InterventorIA'}* · ${recibidos.length === 1 ? 'Llegó 1 correo nuevo' : `Llegaron ${recibidos.length} correos nuevos`}\n${lineas.join('\n')}${mas}\n\nVer: ${APP_URL}/p/${projectId}`;
  await enviar(projectId, texto);
}

/**
 * Fotos nuevas guardadas desde el portal. Un aviso por frente cada ESPERA_FOTOS_MIN minutos:
 * avisa que se están subiendo fotos, no cada una.
 * @param conteos [{ frenteId, nombre, fotos }]
 * @param estado  { leer(): Promise<object|null>, guardar(obj): Promise<boolean> } fila de avisos del proyecto
 */
export async function avisarFotos(projectId, config, conteos, estado) {
  if (!avisosActivos(projectId) || !conteos.length) return;
  const ahora = Date.now();
  const previo = (await estado.leer()) || {};
  const ultimos = { ...(previo.fotos || {}) };
  const avisar = conteos.filter(c => !ultimos[c.frenteId] || ahora - Date.parse(ultimos[c.frenteId]) > ESPERA_FOTOS_MIN * 60000);
  if (!avisar.length) return;
  avisar.forEach(c => { ultimos[c.frenteId] = new Date(ahora).toISOString(); });
  await estado.guardar({ ...previo, fotos: ultimos });
  const ctx = contextoNombres(config);
  const lineas = avisar.map(c => `• ${c.nombre}: ${c.fotos} ${c.fotos === 1 ? 'foto nueva' : 'fotos nuevas'}`);
  const texto = `*${ctx.proyecto || 'InterventorIA'}* · Se están subiendo fotos de obra\n${lineas.join('\n')}\n\nVer: ${APP_URL}/p/${projectId}`;
  await enviar(projectId, texto);
}
