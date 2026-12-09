import fs from 'fs';
import path from 'path';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rjghsenbsrprbajhkwxr.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

import crypto from 'crypto';
import { diffReports, legacyArrayToChanges } from '../src/data/reportsMerge.js';
import { createReportsStore } from './_reportsStore.js';
import { createProjectsStore, summarizeProject, validateProjectConfig } from './_projectsStore.js';
import { draftProjectFromDocuments, isAssistantConfigured } from './_projectAssistant.js';
import { summarizeWeekActivities } from './_actividadesAI.js';
import { createCorrespondenciaStore } from './_correspondenciaStore.js';
import { avisarCorreos, avisarFotos, avisosActivos } from './_avisos.js';
import { normalizeItem, mapRecordKeys, reglasComponente, esRuido } from '../src/data/correspondencia.js';

// Supabase (una fila por semana) en producción; archivo local si no hay credenciales
const reportsStore = createReportsStore({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY });
const projectsStore = createProjectsStore({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY });
const DEFAULT_PROJECT = 'usaquen';
const PROJECT_ID = /^[a-z0-9-]{3,40}$/;
// Semanas de un proyecto (Usaquén usa las filas originales semana_<N>)
const weeksStoreFor = (projectId) => projectId === DEFAULT_PROJECT
  ? reportsStore
  : createReportsStore({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY, projectId });
// Copia en memoria de fotos/PDF subidos (respaldo para GET /uploads/* en Vercel). Lo usan
// /api/upload-photo y /api/upload-design: sin esta declaración ambos fallan con HTTP 500.
const memoryUploadedFiles = {};
const sortWeeks = (reports) => [...reports].sort((a, b) => Number(b.numero_semana) - Number(a.numero_semana));

// carpeta: '' para Usaquén (raíz, como siempre) o 'proyectos/<id>/' para los demás proyectos
async function uploadPhotoToSupabase(semana, frenteId, fileName, base64Data, bucketName = 'frentes-fotos', carpeta = '') {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase credentials (SUPABASE_URL/SUPABASE_KEY) are missing in environment variables.");
  }

  try {
    let base64Clean = base64Data;
    let contentType = 'image/jpeg';

    if (base64Data.includes(';base64,')) {
      const parts = base64Data.split(';base64,');
      const mimeMatch = parts[0].match(/data:(image\/[A-Za-z-+\/]+)/);
      if (mimeMatch) {
        contentType = mimeMatch[1];
      }
      base64Clean = parts[1];
    }

    const buffer = Buffer.from(base64Clean, 'base64');
    
    const filePath = `${carpeta}semana_${semana}/frente_${frenteId}/${fileName}`;
    const url = `${SUPABASE_URL}/storage/v1/object/${bucketName}/${filePath}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'apikey': SUPABASE_KEY,
        'Content-Type': contentType,
        'x-upsert': 'true'
      },
      body: buffer
    });

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const err = await response.json();
        errMsg = err.message || JSON.stringify(err);
      } catch (jsonErr) {}
      throw new Error(`Supabase Storage returned error: ${errMsg}`);
    }

    return `${SUPABASE_URL}/storage/v1/object/public/${bucketName}/${filePath}`;
  } catch (e) {
    console.error("Failed to upload photo to Supabase:", e);
    throw e;
  }
}

async function uploadDesignToSupabase(civId, fileName, base64Data, bucketName = 'frentes-fotos') {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase credentials are missing");
  }
  
  let base64Clean = base64Data;
  if (base64Data.includes(';base64,')) {
    base64Clean = base64Data.split(';base64,')[1];
  }
  
  const buffer = Buffer.from(base64Clean, 'base64');
  const contentType = 'application/pdf';
  
  const filePath = `disenos/design_${civId}.pdf`;
  const url = `${SUPABASE_URL}/storage/v1/object/${bucketName}/${filePath}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'apikey': SUPABASE_KEY,
      'Content-Type': contentType
    },
    body: buffer
  });

  if (!response.ok) {
    if (response.status === 409) {
      const putResponse = await fetch(url, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${SUPABASE_KEY}`,
          'apikey': SUPABASE_KEY,
          'Content-Type': contentType
        },
        body: buffer
      });
      if (!putResponse.ok) {
        throw new Error(`Failed to update design on Supabase: ${putResponse.status}`);
      }
    } else {
      throw new Error(`Failed to upload design: ${response.status}`);
    }
  }

  return `${SUPABASE_URL}/storage/v1/object/public/${bucketName}/${filePath}`;
}

async function getProjectInfoFromSupabase(row = 'project_info') {
  if (!SUPABASE_KEY) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/weekly_reports?id=eq.${row}&select=data`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });
    if (res.ok) {
      const rows = await res.json();
      if (rows && rows.length > 0) {
        return rows[0].data;
      }
    }
  } catch (e) {
    console.error("Failed to fetch project info from Supabase:", e);
  }
  return null;
}

async function saveProjectInfoToSupabase(infoData, row = 'project_info') {
  if (!SUPABASE_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/weekly_reports`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify({
        id: row,
        data: infoData
      })
    });
    return res.ok;
  } catch (e) {
    console.error("Failed to save project info to Supabase:", e);
  }
  return false;
}

async function getOverridesFromSupabase(row = 'design_overrides') {
  if (!SUPABASE_KEY) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/weekly_reports?id=eq.${row}&select=data`, {
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`
      }
    });
    if (res.ok) {
      const rows = await res.json();
      if (rows && rows.length > 0) {
        return rows[0].data;
      }
    }
  } catch (e) {
    console.error("Failed to fetch overrides from Supabase:", e);
  }
  return null;
}

async function saveOverridesToSupabase(overridesData, row = 'design_overrides') {
  if (!SUPABASE_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/weekly_reports`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify({
        id: row,
        data: overridesData
      })
    });
    return res.ok;
  } catch (e) {
    console.error("Failed to save overrides to Supabase:", e);
  }
  return false;
}

// Recursively list files from Supabase Storage bucket
async function listAllFilesRecursively(prefixes = [], bucketName = 'frentes-fotos', customFolders = []) {
  if (!SUPABASE_KEY) return [];
  const result = [];
  const seenPaths = new Set();

  // Se listan las carpetas semana_N pedidas; las subcarpetas de frente se descubren solas.
  const queue = [...prefixes, ...customFolders];
  
  const processedPrefixes = new Set();

  while (queue.length > 0) {
    const currentPrefix = queue.shift();
    if (!currentPrefix || processedPrefixes.has(currentPrefix)) continue;
    processedPrefixes.add(currentPrefix);

    try {
      const listRes = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${bucketName}`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          prefix: currentPrefix,
          limit: 1000,
          sortBy: { column: 'name', order: 'asc' }
        })
      });

      if (listRes.ok) {
        const items = await listRes.json();
        if (Array.isArray(items)) {
          for (const item of items) {
            const fullPath = currentPrefix ? `${currentPrefix}/${item.name}` : item.name;
            if (seenPaths.has(fullPath)) continue;
            seenPaths.add(fullPath);

            // In Supabase Storage, folders either have id: null, or lack metadata
            if (item.id === null || !item.metadata) {
              queue.push(fullPath);
            } else {
              result.push({
                name: item.name,
                fullPath,
                id: item.id,
                created_at: item.created_at,
                updated_at: item.updated_at
              });
            }
          }
        }
      }
    } catch (e) {
      console.warn("Storage list error for prefix:", currentPrefix, e);
    }
  }

  return result;
}

// Sync photos found in Supabase Storage into the weekly_reports structure
async function syncStoragePhotosIntoReports(reports, scannedFiles = [], customFiles = []) {
  if (!Array.isArray(reports) || reports.length === 0) return reports;

  const allFiles = [...scannedFiles, ...customFiles];

  if (allFiles.length === 0) return reports;

  let hasChanges = false;
  const updatedReports = reports.map(report => {
    const semNum = report.numero_semana;
    const matchingWeekFiles = allFiles.filter(f => !f.fullPath.includes('/miniaturas/') && (
      // Separador obligatorio: "semana_4" no debe coincidir con "semana_44/..."
      f.fullPath.startsWith(`semana_${semNum}/`) || f.fullPath.includes(`_SEM${semNum}_`)
    ));

    if (matchingWeekFiles.length === 0) return report;

    const newFrentes = (report.frentes || []).map(frente => {
      const frenteFiles = matchingWeekFiles.filter(file => 
        file.fullPath.includes(`/frente_${frente.id}/`) || 
        file.fullPath.includes(`_FRENTE_${frente.id}_`)
      );

      if (frenteFiles.length === 0) return frente;

      const currentMap = new Map();
      [...(frente.fotos || []), ...(frente.photos || [])].forEach(p => {
        const key = p.url || p.id;
        if (key) currentMap.set(key, p);
      });

      let addedCount = 0;
      frenteFiles.forEach(file => {
        const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/frentes-fotos/${file.fullPath}`;
        if (!currentMap.has(publicUrl)) {
          const dateMatch = file.name.match(/FECHA_(\d{4}-\d{2}-\d{2})/);
          const dateStr = dateMatch ? dateMatch[1] : (report.fecha_inicial_corte || '2026-09-09');

          currentMap.set(publicUrl, {
            id: `cloud_${file.name.replace(/\.[^/.]+$/, '')}`,
            url: publicUrl,
            caption: `Avance diario (Frente ${frente.frente || frente.id})`,
            date: dateStr,
            semana: report.numero_semana,
            category: 'avance'
          });
          addedCount++;
        }
      });

      if (addedCount > 0) {
        hasChanges = true;
        const photoList = Array.from(currentMap.values());
        return {
          ...frente,
          fotos: photoList,
          photos: photoList
        };
      }
      return frente;
    });

    return {
      ...report,
      frentes: newFrentes
    };
  });

  if (hasChanges) {
    // Solo se agregan fotos (operaciones por id): no pisa ediciones hechas mientras tanto
    for (const change of diffReports(reports, updatedReports)) {
      await reportsStore.applyChange(change);
    }
  }
  return updatedReports;
}

// Árbol de Trimble: solo los campos conocidos, enlaces web y tamaños acotados
function esEnlaceWeb(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function limpiarArbolTrimble(arbol) {
  if (!Array.isArray(arbol)) return { ok: false, error: 'Se espera { arbol: [...] }.' };
  let nodos = 0;
  let error = '';
  const texto = (v, max) => String(v ?? '').trim().slice(0, max);
  const limpiar = (lista, nivel) => {
    if (nivel > 8) { error = 'El árbol tiene demasiados niveles (máximo 8).'; return []; }
    return lista.filter(n => n && typeof n === 'object').map(n => {
      nodos++;
      const url = texto(n.url, 2000);
      if (url && !esEnlaceWeb(url)) error = `El enlace de "${texto(n.nombre, 80)}" debe empezar por https://`;
      return {
        id: texto(n.id, 60) || `n${nodos}`,
        tipo: n.tipo === 'documento' ? 'documento' : 'carpeta',
        nombre: texto(n.nombre, 160) || 'Sin nombre',
        url,
        nota: texto(n.nota, 300),
        hijos: Array.isArray(n.hijos) ? limpiar(n.hijos, nivel + 1) : []
      };
    });
  };
  const limpio = limpiar(arbol, 1);
  if (error) return { ok: false, error };
  if (nodos > 3000) return { ok: false, error: 'El árbol tiene demasiados elementos (máximo 3.000).' };
  return { ok: true, arbol: limpio, nodos };
}

function getBody(req) {
  return new Promise((resolve) => {
    let chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const data = Buffer.concat(chunks).toString();
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        resolve(data);
      }
    });
  });
}

export default async function handler(req, res) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const projectId = url.searchParams.get('proyecto') || DEFAULT_PROJECT;
  // Filas propias del proyecto (Usaquén conserva los nombres originales)
  const scopedRow = (row) => (projectId === DEFAULT_PROJECT || !PROJECT_ID.test(projectId) ? row : `${row}__${projectId}`);
  let pathname = url.pathname;
  const pathParam = url.searchParams.get('path');
  if (pathParam) {
    pathname = '/' + pathParam;
  }

  // GET /api/health -> verifica la conexión real con Supabase
  if (pathname === '/api/health' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    if (!SUPABASE_KEY) {
      res.status(200).json({ status: 'local', supabaseConnected: false, supabaseUrl: SUPABASE_URL });
      return;
    }
    try {
      const reports = await reportsStore.listWeeks();
      res.status(200).json({
        status: 'ok',
        supabaseConnected: true,
        supabaseUrl: SUPABASE_URL,
        semanas: reports.map(r => r.numero_semana).sort((x, y) => x - y)
      });
    } catch (err) {
      res.status(503).json({ status: 'error', supabaseConnected: false, supabaseUrl: SUPABASE_URL, error: err.message });
    }
    return;
  }

  // GET /uploads/* -> Serve static image from disk or fallback to Supabase Storage
  if (pathname.startsWith('/uploads/') && req.method === 'GET') {
    const relativePath = pathname.replace(/^\//, '');
    const localFilePath = path.join(process.cwd(), relativePath);
    const publicFilePath = path.join(process.cwd(), 'public', relativePath);
    
    const targetFile = fs.existsSync(localFilePath) ? localFilePath : (fs.existsSync(publicFilePath) ? publicFilePath : null);

    if (targetFile && fs.statSync(targetFile).isFile()) {
      const ext = path.extname(targetFile).toLowerCase();
      const MIME_TYPES = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.jfif': 'image/jpeg',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.pdf': 'application/pdf'
      };
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.status(200).send(fs.readFileSync(targetFile));
      return;
    }

    // Fallback: redirigir al bucket público de Supabase (sin pasar los bytes por la función)
    const storagePath = pathname.replace(/^\/uploads\//, '');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.redirect(302, `${SUPABASE_URL}/storage/v1/object/public/frentes-fotos/${storagePath}`);
    return;
  }


  // GET /api/sync-storage-photos?semana=44  or  POST { semanas: [44], folders, files }
  if (pathname === '/api/sync-storage-photos' && (req.method === 'GET' || req.method === 'POST')) {
    try {
      let customFolders = [];
      let customFiles = [];
      let semanas = url.searchParams.getAll('semana').map(Number).filter(Number.isFinite);
      if (req.method === 'POST') {
        const body = await getBody(req);
        if (body && Array.isArray(body.folders)) customFolders = body.folders;
        if (body && Array.isArray(body.files)) customFiles = body.files;
        if (body && Array.isArray(body.semanas)) semanas = body.semanas.map(Number).filter(Number.isFinite);
      }
      const reports = await reportsStore.listWeeks();
      // Por defecto solo la semana más reciente, para no recorrer todo el bucket.
      if (semanas.length === 0 && reports.length > 0) {
        semanas = [Math.max(...reports.map(r => Number(r.numero_semana)))];
      }
      const scannedFiles = await listAllFilesRecursively(semanas.map(n => `semana_${n}`), 'frentes-fotos', customFolders);
      const syncedReports = await syncStoragePhotosIntoReports(reports, scannedFiles, customFiles);

      res.status(200).json({
        success: true,
        semanas,
        scannedCount: scannedFiles.length,
        files: scannedFiles.map(f => f.fullPath),
        reportsCount: syncedReports.length
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
    return;
  }

  // ---------- Proyectos ----------
  // GET /api/proyectos -> resumen de todos los proyectos
  if (pathname === '/api/proyectos' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const list = await projectsStore.list();
      res.status(200).json(list.map(summarizeProject));
    } catch (err) {
      res.status(503).json({ error: 'No se pudieron leer los proyectos.', detail: err.message });
    }
    return;
  }

  // GET /api/proyectos/<id> -> configuración completa
  const projectMatch = pathname.match(/^\/api\/proyectos\/([a-z0-9-]{3,40})$/);
  if (projectMatch && req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-cache');
    try {
      const config = await projectsStore.get(projectMatch[1]);
      if (!config) {
        res.status(404).json({ error: 'Proyecto no encontrado.' });
        return;
      }
      res.status(200).json(config);
    } catch (err) {
      res.status(503).json({ error: 'No se pudo leer el proyecto.', detail: err.message });
    }
    return;
  }

  // POST /api/actividades/resumir -> área técnica concisa por frente, redactada con IA
  if (pathname === '/api/actividades/resumir' && req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    if (!isAssistantConfigured()) {
      res.status(503).json({ error: 'El resumen con IA no está configurado: falta la variable ANTHROPIC_API_KEY en Vercel.' });
      return;
    }
    const body = await getBody(req);
    const frentes = (Array.isArray(body?.frentes) ? body.frentes : [])
      .filter(f => f && f.id && Array.isArray(f.lineas) && f.lineas.length)
      .slice(0, 80)
      .map(f => ({ id: String(f.id), frente: String(f.frente || ''), lineas: f.lineas.slice(0, 80).map(l => String(l).slice(0, 600)) }));
    if (!frentes.length) {
      res.status(400).json({ error: 'No hay actividades registradas para resumir.' });
      return;
    }
    try {
      res.status(200).json({ frentes: await summarizeWeekActivities(frentes) });
    } catch (err) {
      console.error('Resumen de actividades:', err);
      res.status(err.status === 422 ? 422 : 502).json({ error: err.status === 422 ? err.message : 'La IA no respondió. Intenta de nuevo en unos minutos.' });
    }
    return;
  }

  // POST /api/proyectos/asistente -> borrador de proyecto a partir de documentos
  if (pathname === '/api/proyectos/asistente' && req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    if (!isAssistantConfigured()) {
      res.status(503).json({ error: 'El asistente no está configurado: falta la variable ANTHROPIC_API_KEY en el servidor.' });
      return;
    }
    const body = await getBody(req);
    const archivos = Array.isArray(body?.archivos) ? body.archivos.filter(a => a && typeof a.contenido === 'string') : [];
    if (!archivos.length && !String(body?.texto || '').trim()) {
      res.status(400).json({ error: 'Comparte al menos un archivo o una descripción del proyecto.' });
      return;
    }
    try {
      const draft = await draftProjectFromDocuments({ texto: body.texto, archivos });
      res.status(200).json({ ...draft, errores: validateProjectConfig(draft.proyecto) });
    } catch (err) {
      console.error('Asistente de proyecto:', err);
      res.status(err.status === 422 ? 422 : 502).json({ error: err.status === 422 ? err.message : 'El asistente no respondió. Intenta de nuevo en unos minutos.' });
    }
    return;
  }

  // POST /api/proyectos -> crear ({ crear: true, proyecto }) o actualizar ({ proyecto })
  if (pathname === '/api/proyectos' && req.method === 'POST') {
    const body = await getBody(req);
    const config = body?.proyecto;
    const errors = validateProjectConfig(config);
    if (errors.length) {
      res.status(400).json({ error: 'El proyecto tiene datos incompletos.', errores: errors });
      return;
    }
    try {
      const saved = await projectsStore.save(config, { create: !!body.crear });
      res.status(200).json({ success: true, proyecto: summarizeProject(saved) });
    } catch (err) {
      res.status(err.status === 409 ? 409 : 502).json({ error: err.message });
    }
    return;
  }

  // ---------- Correspondencia (oficios y correos) ----------
  if (pathname === '/api/correspondencia' || pathname === '/api/correspondencia/ingesta') {
    res.setHeader('Cache-Control', 'no-store');
    if (!PROJECT_ID.test(projectId)) {
      res.status(400).json({ error: 'Proyecto inválido.' });
      return;
    }
    let config;
    try {
      config = await projectsStore.get(projectId);
    } catch (err) {
      res.status(503).json({ error: 'No se pudo verificar el proyecto.', detail: err.message });
      return;
    }
    if (!config) {
      res.status(404).json({ error: 'Proyecto no encontrado.' });
      return;
    }
    const store = createCorrespondenciaStore({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY, projectId });

    // GET: todos los registros del proyecto
    if (pathname === '/api/correspondencia' && req.method === 'GET') {
      try {
        res.status(200).json(await store.get());
      } catch (err) {
        res.status(503).json({ error: 'No se pudo leer la correspondencia.', detail: err.message });
      }
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Método no permitido.' });
      return;
    }
    const body = await getBody(req);
    const raw = Array.isArray(body?.items) ? body.items.filter(i => i && typeof i === 'object') : [];
    if (raw.length === 0) {
      res.status(400).json({ error: 'Se espera { items: [...] } con al menos un registro.' });
      return;
    }
    if (raw.length > 2000) {
      res.status(413).json({ error: 'Envía como máximo 2.000 registros por petición.' });
      return;
    }

    const isIngest = pathname === '/api/correspondencia/ingesta';
    // Clave opcional para la integración (variable INTEGRACION_TOKEN en el servidor)
    if (isIngest && process.env.INTEGRACION_TOKEN) {
      const token = req.headers['x-integracion-token'] || body.token;
      if (token !== process.env.INTEGRACION_TOKEN) {
        res.status(401).json({ error: 'Clave de integración incorrecta.' });
        return;
      }
    }

    const corr = config.correspondencia || {};
    const hints = {
      entidad: [config.contratante, ...(corr.dominiosEntidad || [])].filter(Boolean),
      contratista: [...(config.contratos || []).map(c => c.contratista), ...(corr.dominiosContratista || [])].filter(Boolean)
    };
    // Fuente externa (Apps Script) o importación de Excel desde la app: se reconocen los
    // encabezados de la hoja y se combinan sin pisar lo gestionado en la app
    const fromSource = isIngest || body.fuente === 'excel';
    const origen = isIngest ? String(body.fuente || 'integracion').slice(0, 40) : (fromSource ? 'excel' : 'app');
    const reglas = reglasComponente(config);
    const items = raw
      .map(i => (fromSource ? normalizeItem(mapRecordKeys(i), { origen, hints, reglas }) : (i.id ? i : normalizeItem(i, { origen, hints, reglas }))))
      .filter(i => i.id && (i.fecha || i.asunto))
      // Correos automáticos del proyecto (notificaciones, códigos, invitaciones): no se guardan
      .filter(i => !(fromSource && esRuido(i, corr)));

    try {
      const inicioUpsert = new Date().toISOString();
      const result = await store.upsert(items, {
        origen: fromSource ? origen : 'app',
        sincronizacion: fromSource ? { fecha: new Date().toISOString(), fuente: origen, recibidos: items.length } : undefined
      });
      // Aviso por WhatsApp de los correos nuevos (no en la carga del histórico: solo los de los últimos 2 días)
      if (isIngest && result.added > 0 && avisosActivos(projectId)) {
        const desde = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
        const nuevos = result.doc.items.filter(i => (i.recibidoEn || '') >= inicioUpsert && (i.fecha || '') >= desde);
        await avisarCorreos(projectId, config, nuevos).catch(e => console.warn('Avisos:', e.message));
      }
      res.status(200).json({
        success: true,
        nuevos: result.added,
        actualizados: result.updated,
        total: result.doc.items.length,
        ...(isIngest ? {} : { items: result.doc.items, sincronizacion: result.doc.sincronizacion })
      });
    } catch (err) {
      console.error('Correspondencia:', err);
      res.status(502).json({ error: err.message });
    }
    return;
  }

  // Las semanas siempre pertenecen a un proyecto existente
  if (pathname === '/api/weekly-reports') {
    if (!PROJECT_ID.test(projectId)) {
      res.status(400).json({ error: 'Proyecto inválido.' });
      return;
    }
    if (projectId !== DEFAULT_PROJECT) {
      try {
        if (!(await projectsStore.get(projectId))) {
          res.status(404).json({ error: 'Proyecto no encontrado.' });
          return;
        }
      } catch (err) {
        res.status(503).json({ error: 'No se pudo verificar el proyecto.', detail: err.message });
        return;
      }
    }
  }

  // GET /api/weekly-reports -> siempre la versión real de Supabase (con ETag para no re-descargar)
  if (pathname === '/api/weekly-reports' && req.method === 'GET') {
    // no-cache: el navegador puede reutilizar su copia solo tras validar el ETag; la CDN no la guarda.
    res.setHeader('Cache-Control', 'no-cache');
    let reports;
    try {
      reports = sortWeeks(await weeksStoreFor(projectId).listWeeks());
    } catch (err) {
      console.error("No se pudieron leer los informes de Supabase:", err);
      res.status(503).json({ error: 'No hay conexión con la base de datos (Supabase).', detail: err.message });
      return;
    }
    const payload = JSON.stringify(reports);
    const etag = `"${crypto.createHash('sha1').update(payload).digest('base64url')}"`;
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(payload);
    return;
  }

  // POST /api/weekly-reports
  //   Formato nuevo: { changes: [{ semana, isNew, report } | { semana, meta, frentes }] }
  //   Formato antiguo (arreglo completo): solo se agregan semanas que no existen.
  if (pathname === '/api/weekly-reports' && req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    const body = await getBody(req);
    const isLegacy = Array.isArray(body);
    if (!isLegacy && !(body && Array.isArray(body.changes))) {
      res.status(400).json({ error: 'Formato inválido: se espera { changes: [...] }' });
      return;
    }

    let changes = isLegacy ? null : body.changes.filter(c => c && typeof c === 'object');
    const saved = [];
    const conflicts = [];
    try {
      if (isLegacy) {
        changes = legacyArrayToChanges(await weeksStoreFor(projectId).listWeeks(), body);
      }
      // Cada cambio se aplica sobre la última versión de su semana (con reintento si otro guardó en medio)
      for (const change of changes) {
        const result = await weeksStoreFor(projectId).applyChange(change);
        if (result.conflict) {
          conflicts.push(result.conflict);
          if (result.report) saved.push(result.report);
        } else {
          saved.push(result.report);
        }
      }
    } catch (err) {
      console.error("Fallo al guardar informes:", err);
      const status = err.status ? 502 : 503;
      res.status(status).json({
        success: false,
        persisted: false,
        savedWeeks: saved.map(r => r.numero_semana),
        error: err.message
      });
      return;
    }

    // Aviso por WhatsApp si se subieron fotos (ids photo_<ms> de los últimos 15 minutos)
    if (!isLegacy && avisosActivos(projectId)) {
      try {
        const ahora = Date.now();
        const conteos = new Map();
        for (const change of changes) {
          for (const f of change.frentes || []) {
            const nuevas = (f.fotos?.upsert || []).filter(ph => {
              const ms = Number(String(ph?.id || '').match(/^photo_(\d{12,})/)?.[1]);
              return ms && ahora - ms < 15 * 60000;
            }).length;
            if (!nuevas) continue;
            const frente = saved.flatMap(r => r.frentes || []).find(x => x.id === f.id);
            const prev = conteos.get(f.id);
            conteos.set(f.id, { frenteId: f.id, nombre: frente?.alias || frente?.eje || `Frente ${frente?.frente || f.id}`, fotos: (prev?.fotos || 0) + nuevas });
          }
        }
        if (conteos.size) {
          const config = await projectsStore.get(projectId);
          await avisarFotos(projectId, config, [...conteos.values()], {
            leer: () => getProjectInfoFromSupabase(scopedRow('avisos')),
            guardar: (obj) => saveProjectInfoToSupabase(obj, scopedRow('avisos'))
          });
        }
      } catch (e) {
        console.warn('Avisos de fotos:', e.message);
      }
    }

    // Una sola versión (la última) por semana en la respuesta
    const latestByWeek = new Map(saved.map(r => [Number(r.numero_semana), r]));
    res.status(200).json({ success: true, persisted: true, reports: [...latestByWeek.values()], conflicts });
    return;
  }

  // POST /api/upload-design
  if (pathname === '/api/upload-design' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const { civId, fileName, base64 } = body;

      if (!civId || !fileName || !base64) {
        res.status(400).json({ error: 'Missing parameters' });
        return;
      }

      // Try uploading to Supabase first if credentials are set
      let fileKey = `/uploads/designs/design_${civId}.pdf`;
      let uploadedToCloud = false;
      if (SUPABASE_KEY) {
        try {
          const cloudUrl = await uploadDesignToSupabase(civId, fileName, base64);
          fileKey = cloudUrl;
          uploadedToCloud = true;
        } catch (cloudErr) {
          console.warn("Failed to upload design to Supabase Cloud:", cloudErr);
        }
      }

      let base64Data = base64;
      if (base64.includes(';base64,')) {
        base64Data = base64.split(';base64,')[1];
      }
      const buffer = Buffer.from(base64Data, 'base64');
      
      // Save to memory storage
      memoryUploadedFiles[`/uploads/designs/design_${civId}.pdf`] = {
        buffer,
        contentType: 'application/pdf'
      };

      // Attempt disk write (local development)
      try {
        const absoluteDir = path.join(process.cwd(), 'public/uploads/designs');
        fs.mkdirSync(absoluteDir, { recursive: true });
        fs.writeFileSync(path.join(absoluteDir, `design_${civId}.pdf`), buffer);
      } catch (diskErr) {
        console.warn("Disk write for design PDF failed (expected on Vercel):", diskErr);
      }

      res.status(200).json({ 
        url: fileKey,
        success: true,
        persisted: uploadedToCloud,
        message: uploadedToCloud ? "Design PDF saved to Supabase Cloud Storage." : "Design PDF saved in local memory."
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to process upload' });
    }
    return;
  }

  // Árbol de documentos en Trimble Connect (por especialidad), fila trimble__<proyecto>
  if (pathname === '/api/trimble') {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') {
      res.status(200).json((await getProjectInfoFromSupabase(scopedRow('trimble'))) || {});
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Método no permitido.' });
      return;
    }
    const body = await getBody(req);
    const limpio = limpiarArbolTrimble(body?.arbol);
    if (!limpio.ok) {
      res.status(400).json({ error: limpio.error });
      return;
    }
    const proyectoUrl = String(body?.proyectoUrl || '').trim().slice(0, 2000);
    if (proyectoUrl && !esEnlaceWeb(proyectoUrl)) {
      res.status(400).json({ error: 'El enlace del proyecto debe empezar por https://' });
      return;
    }
    const actualizado = new Date().toISOString();
    const ok = await saveProjectInfoToSupabase({ arbol: limpio.arbol, proyectoUrl, actualizado }, scopedRow('trimble'));
    if (!ok) {
      res.status(502).json({ error: 'No se pudo guardar en la nube.' });
      return;
    }
    res.status(200).json({ success: true, actualizado, nodos: limpio.nodos });
    return;
  }

  // GET /api/project-info
  if (pathname === '/api/project-info' && req.method === 'GET') {
    const cloudInfo = await getProjectInfoFromSupabase(scopedRow('project_info'));
    if (cloudInfo) {
      res.status(200).json(cloudInfo);
      return;
    }
    // Fallback: read from local file if exists
    try {
      const filePath = path.join(process.cwd(), 'src/data/saved_project_info.json');
      if (fs.existsSync(filePath)) {
        res.status(200).json(JSON.parse(fs.readFileSync(filePath, 'utf8')));
        return;
      }
    } catch (e) {}
    res.status(200).json({});
    return;
  }

  // POST /api/project-info
  if (pathname === '/api/project-info' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const savedToCloud = await saveProjectInfoToSupabase(body, scopedRow('project_info'));
      
      // Also write to local file for dev
      try {
        const filePath = path.join(process.cwd(), 'src/data/saved_project_info.json');
        fs.writeFileSync(filePath, JSON.stringify(body, null, 2), 'utf8');
      } catch (diskErr) {
        console.warn("Disk write for project info failed:", diskErr);
      }

      res.status(200).json({ success: true, persisted: savedToCloud });
    } catch (e) {
      res.status(500).json({ error: 'Failed to process request' });
    }
    return;
  }

  // GET /api/design-overrides
  if (pathname === '/api/design-overrides' && req.method === 'GET') {
    const cloudOverrides = await getOverridesFromSupabase(scopedRow('design_overrides'));
    if (cloudOverrides) {
      res.status(200).json(cloudOverrides);
      return;
    }
    // Fallback: read from local file if exists
    try {
      const filePath = path.join(process.cwd(), 'src/data/saved_design_overrides.json');
      if (fs.existsSync(filePath)) {
        res.status(200).json(JSON.parse(fs.readFileSync(filePath, 'utf8')));
        return;
      }
    } catch (e) {}
    res.status(200).json({});
    return;
  }

  // POST /api/design-overrides
  if (pathname === '/api/design-overrides' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const savedToCloud = await saveOverridesToSupabase(body, scopedRow('design_overrides'));
      
      // Also write to local file for dev
      try {
        const filePath = path.join(process.cwd(), 'src/data/saved_design_overrides.json');
        fs.writeFileSync(filePath, JSON.stringify(body, null, 2), 'utf8');
      } catch (diskErr) {
        console.warn("Disk write for overrides failed:", diskErr);
      }

      res.status(200).json({ success: true, persisted: savedToCloud });
    } catch (e) {
      res.status(500).json({ error: 'Failed to process request' });
    }
    return;
  }

  // POST /api/upload-photo
  if (pathname === '/api/upload-photo' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const { semana, frenteId, fileName, base64, bucket } = body;

      if (!semana || !frenteId || !fileName || !base64) {
        res.status(400).json({ error: 'Missing parameters' });
        return;
      }

      const matches = base64.match(/^data:image\/([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        res.status(400).json({ error: 'Invalid base64 image data' });
        return;
      }

      const buffer = Buffer.from(matches[2], 'base64');
      const fileKey = `/uploads/semana_${semana}/frente_${frenteId}/${fileName}`;

      // Save to memory storage
      memoryUploadedFiles[fileKey] = {
        buffer,
        contentType: `image/${matches[1]}`
      };

      // Attempt disk write (local development)
      try {
        const absoluteDir = path.join(process.cwd(), `public/uploads/semana_${semana}/frente_${frenteId}`);
        fs.mkdirSync(absoluteDir, { recursive: true });
        fs.writeFileSync(path.join(absoluteDir, fileName), buffer);
      } catch (diskErr) {
        console.warn("Disk write for photo failed (expected on Vercel):", diskErr);
      }

      // Try uploading to Supabase Storage via backend credentials
      let responseUrl = null;
      let supabaseError = null;
      try {
        const bucketName = bucket || 'frentes-fotos';
        // Cada proyecto en su carpeta: las fotos de Pedro A. López no se mezclan con las de Usaquén
        const carpeta = projectId !== DEFAULT_PROJECT && PROJECT_ID.test(projectId) ? `proyectos/${projectId}/` : '';
        responseUrl = await uploadPhotoToSupabase(semana, frenteId, fileName, base64, bucketName, carpeta);
      } catch (supErr) {
        console.error("Backend error uploading to Supabase:", supErr);
        supabaseError = supErr.message || String(supErr);
      }

      // Check if we are in production (Vercel) and fail if cloud upload failed
      const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
      if (isProduction && !responseUrl) {
        res.status(500).json({ 
          error: 'Failed to upload photo to Supabase Storage', 
          details: supabaseError || 'Supabase credentials missing or invalid' 
        });
        return;
      }

      // Local fallback
      if (!responseUrl) {
        responseUrl = fileKey;
      }

      res.status(200).json({ 
        url: responseUrl,
        message: responseUrl.startsWith('http') ? "Photo uploaded to Supabase Storage." : "Photo uploaded to memory fallback."
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to process photo upload' });
    }
    return;
  }

  // Fallback endpoint handler for serving memory-uploaded files in serverless environment
  if (pathname.startsWith('/uploads/') && req.method === 'GET') {
    const cleanPath = pathname.replace(/^\//, '');
    const memoryFile = memoryUploadedFiles[pathname];
    if (memoryFile) {
      res.setHeader('Content-Type', memoryFile.contentType);
      res.status(200).send(memoryFile.buffer);
      return;
    }
    
    // If not in memory, try to serve from public disk (if compiled or locally available)
    try {
      const filePath = path.join(process.cwd(), 'public', cleanPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        const MIME_TYPES = {
          '.pdf': 'application/pdf',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.svg': 'image/svg+xml'
        };
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        res.status(200).send(fs.readFileSync(filePath));
        return;
      }
    } catch (e) {}

    res.status(404).send('404 Not Found');
    return;
  }

  res.status(404).json({ error: 'Endpoint not found' });
}
