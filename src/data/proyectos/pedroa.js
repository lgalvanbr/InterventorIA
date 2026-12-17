// Proyecto 2: Edificio Pedro A. López (Bogotá). Un edificio patrimonial: los frentes son sus niveles.
//
// El registro fotográfico del estado del edificio (fichas EPAL-CRL-RGF-PAT-002, exportadas de Revit)
// vive en su propia app, epal-fichas; esta configuración la enlaza (fichas.url) y cada frente abre
// las fichas de su nivel (fichaInicial). Las plantas clave de cada nivel (public/proyectos/pedroa/planos)
// reemplazan el mapa geográfico: cada frente se ubica en su planta (nivelPlano).
//
// Datos del contrato tomados del cronograma general del consultor (EPAL-PRG-CRO_PTD-002 V3.0,
// corte 01/12/2026): consultoría de estudios y diseños para la restauración del edificio,
// contratante MADR, del 14/09/2026 al 27/07/2027 (42,2 semanas, con el otrosí de prórroga).
//
// POR DEFINIR: número del contrato, nombre y dominio de correo del consultor, datos y dominio
// de la interventoría, plazo contractual de respuesta a oficios y la ubicación exacta en el mapa.

import { ARBOL_TRIMBLE_PEDROA } from './pedroa_trimble.js';

const LAT = '4.601600';
const LNG = '-74.074200';

const nivel = (frenteNumber, eje, nivelPlano, fichaInicial, fichas, fotos, espacios) => ({
  civ: '',
  eje,
  desde: '',
  hasta: '',
  area: 0,
  lat: LAT,
  lng: LNG,
  status: 'al-dia',
  progress: 0,
  plannedProgress: 0,
  supervisor: '',
  tipoIntervencion: 'Nivel',
  frenteNumber,
  alias: eje,
  fichaInicial,
  nivelPlano,
  totalBudget: 0,
  executedBudget: 0,
  description: espacios
    ? `${eje} · ${espacios} espacios · ${fichas} fichas · ${fotos} fotos de registro`
    : `${eje} · ${fichas} fichas temáticas · ${fotos} fotos de registro`
});

// Conteos tomados de las fichas (data.json de epal-fichas, 214 láminas)
const NIVELES_RAW = [
  nivel(1, 'Sótano', 'SOTANO', 'F007', 47, 281, 40),
  nivel(2, 'Piso 1', 'PISO 01', 'F001', 43, 257, 37),
  nivel(3, 'Piso 2', 'PISO 02', 'F082', 36, 213, 31),
  nivel(4, 'Piso 3', 'PISO 03', 'F114', 35, 207, 30),
  nivel(5, 'Piso 4', 'PISO 04', 'F145', 16, 89, 11),
  nivel(6, 'Piso 5', 'PISO 05', 'F158', 15, 88, 12),
  nivel(7, 'Piso 6', '', 'F190', 3, 14, 0),
  nivel(8, 'Cubierta', 'CUBIERTA', 'F171', 11, 66, 10)
];

export const PEDROA_CONFIG = {
  id: 'pedroa',
  nombre: 'Edificio Pedro A. López',
  ubicacion: 'Avenida Jiménez, centro de Bogotá D.C.',
  contratante: 'MADR',
  marca: {
    nombre: 'Interventoría Edificio Pedro A. López',
    nombreCorto: 'EPAL',
    color: '#7a3b1e'
  },
  correspondencia: {
    // Días hábiles para responder un oficio (por confirmar con el contrato de interventoría)
    plazoDiasHabiles: 5,
    // Acta de inicio de la interventoría (hito 1.7 del cronograma): lo anterior queda como histórico
    inicioSeguimiento: '2026-11-23',
    // MADR (contratante), Ministerio de las Culturas e ICANH (aprobaciones de terceros)
    dominiosEntidad: ['minagricultura.gov.co', 'mincultura.gov.co', 'icanh.gov.co'],
    // Consultor: agregar su dominio o correos cuando se confirmen
    dominiosContratista: ['eyd.crl.2026@gmail.com', 'conurma.com', 'Conurma Rincón López'],
    // Gmail (Apps Script): este proyecto tiene su propia cuenta de correo, separada de la de
    // Usaquén, así que se envía todo su buzón (sin filtro). Si algún día comparte buzón con otro
    // proyecto, aquí va una búsqueda de Gmail, p. ej. '{"Pedro A. López" EPAL minagricultura.gov.co}'.
    filtroGmail: '',
    // El buzón se revisa cada 30 minutos (Apps Script acepta 5, 10, 15 o 30)
    sincronizarCadaMinutos: 30,
    // Equipo al que se asigna cada correo (sugerencias del campo Responsable); también se
    // sugieren los nombres ya usados. Ej.: { nombre: 'Ing. Ana Pérez', componentes: ['Estructural y geotecnia'] }
    responsables: [],
    // Histórico desde el inicio del contrato de consultoría
    fechaHistorico: '2026/09/14',
    // Dominio de la interventoría (sus correos cuentan como enviados); vacío = solo la cuenta propia
    dominioPropio: '',
    // Cuenta del buzón del proyecto: en los mensajes al grupo aparece como "Interventoría"
    cuentaPropia: 'incolta.agricultura',
    // Componentes de una consultoría de estudios y diseños patrimoniales (gana la primera regla que
    // coincida; si ninguna, "Técnico")
    // Notificaciones automáticas que llegan al buzón y no son correspondencia
    excluir: {
      remitentes: ['noreply@trimble.com', 'no-reply@emails.trimble.com', 'no-reply@google.com', 'incolta.meet.ia@gmail.com'],
      asuntos: ['verification code', 'código de verificación', 'invitation:', 'updated invitation', 'invitación:', 'invitación actualizada']
    },
    // Constancias de radicación (RPost del Ministerio) y carpetas compartidas: no piden respuesta
    informativos: { asuntos: ['registrado: respuesta', 'ha compartido la carpeta', 'ha compartido el archivo'] },
    // Cada especialidad con su color (correspondencia, documentos Trimble)
    componentes: [
      { nombre: 'Contractual', color: '#4338ca', palabras: ['hoja de vida', 'hojas de vida', 'personal mínimo', 'personal minimo', 'equipo de trabajo', 'vinculación', 'vinculacion', 'reemplazo', 'presentación correos', 'presentacion correos', 'presentacion_correos', 'equipo_interventoria', 'otrosí', 'otrosi', 'prórroga', 'prorroga', 'póliza', 'poliza', 'pólizas', 'polizas', 'liquidación', 'liquidacion', 'acta de inicio', 'suspensión', 'suspension', 'reprogramación', 'reprogramacion'] },
      { nombre: 'Financiero', color: '#047857', palabras: ['cuenta de cobro', 'factura', 'pago', 'pagos', 'desembolso', 'hito de pago'] },
      { nombre: 'Patrimonio y trámites', color: '#b45309', palabras: ['ministerio de las culturas', 'mincultura', 'icanh', 'arqueología', 'arqueologia', 'arqueológica', 'arqueologica', 'curaduría', 'curaduria', 'licencia de construcción', 'licencia de construccion', 'valoración patrimonial', 'valoracion patrimonial', 'bic', 'bienes muebles'] },
      { nombre: 'Estructural y geotecnia', color: '#b91c1c', palabras: ['estructural', 'vulnerabilidad', 'sísmica', 'sismica', 'reforzamiento', 'núcleo', 'núcleos', 'nucleo', 'nucleos', 'ensayo', 'ensayos', 'extracción', 'extracciones', 'extraccion', 'regata', 'regatas', 'geotecnia', 'geotécnico', 'geotecnico', 'sondeo', 'apique', 'apiques', 'plan de exploración', 'plan de exploracion'] },
      { nombre: 'Arquitectura y BIM', color: '#1d4ed8', palabras: ['arquitectónico', 'arquitectonico', 'bim', 'levantamiento', 'topográfico', 'topografico', 'nube de puntos', 'programa de necesidades', 'adecuación funcional', 'adecuacion funcional', 'bioclimática', 'bioclimatica', 'paisajístico', 'paisajistico', 'señalética', 'senaletica', 'fichas'] },
      { nombre: 'Instalaciones', color: '#0e7490', palabras: ['eléctricas', 'electricas', 'hidrosanitarias', 'hidráulicas', 'hidraulicas', 'redes', 'aire acondicionado', 'iluminación', 'iluminacion', 'humedades', 'inundabilidad'] },
      { nombre: 'SST', color: '#c2410c', palabras: ['sst', 'seguridad social', 'arl', 'seguridad y salud'] },
      // Informes, plan de trabajo, cronograma, reuniones y entregas de productos (lo que no es de una especialidad)
      { nombre: 'Seguimiento y entregables', color: '#6d28d9', palabras: ['informe', 'informes', 'reunión de seguimiento', 'reunion de seguimiento', 'seguimiento', 'pdt', 'plan de trabajo', 'cronograma', 'producto', 'productos', 'entrega', 'entregable', 'recorrido', 'comité', 'comite', 'acta de reunión', 'conclusiones', 'diagnóstico', 'diagnostico', 'estudios preliminares'] }
    ]
  },
  interventoria: {
    consorcio: '',
    contrato: ''
  },
  calendario: {
    // Semanas de lunes a domingo desde el acta de inicio de la interventoría (lunes 23/11/2026)
    numeroPrimeraSemana: 1,
    fechaInicioPrimeraSemana: '2026-11-23'
  },
  // Cronograma general del consultor (por cargar como datos: avance programado vs. ejecutado)
  cronograma: {
    codigo: 'EPAL-PRG-CRO_PTD-002',
    version: 'V3.0',
    corte: '2026-12-01',
    inicio: '2026-09-14',
    fin: '2027-07-27',
    avanceFisico: 28
  },
  // Planos por nivel (plantas clave de las fichas): reemplazan el mapa geográfico en toda la app
  planos: {
    url: '/proyectos/pedroa/planos/planos.json',
    // Norte real respecto de "arriba" en la planta (grados, horario +): flecha de norte de las láminas
    // de Revit (apunta ~39° a la izquierda de arriba)
    norteGrados: -39,
    // Calles que rodean el edificio, por lado de la planta (de las fichas: Palacio San Francisco al
    // otro lado de la Av. Jiménez en el costado norte, fachada occidente sobre la Carrera 8.ª,
    // accesos sobre la Séptima, fachada sur hacia la Calle 12C)
    calles: { arriba: 'Av. Jiménez', derecha: 'Carrera 7.ª', abajo: 'Calle 12C', izquierda: 'Carrera 8.ª' }
  },
  // Modelo 3D (IFC EPAL-CRL-M3D-PAT-001 convertido por piso con scripts/proyectos/pedroa_modelo3d.py)
  // y afectaciones de los planos de calificación (EPAL-CRL-PLA-PTG-001) encima, piso por piso
  modelo3d: {
    url: '/proyectos/pedroa/modelo3d/modelo.json',
    afectaciones: '/proyectos/pedroa/modelo3d/afectaciones.json',
    // Fotos del registro fotográfico ubicadas en los IfcSpace (scripts/proyectos/pedroa_fotos3d.py)
    fotos: '/proyectos/pedroa/modelo3d/fotos.json',
    // Fichas de calificación de lesiones (hojas de Revit con fotos, descripción y causa; scripts/proyectos/pedroa_lesiones.py)
    lesiones: '/proyectos/pedroa/modelo3d/lesiones.json',
    trimbleUrl: 'https://web.connect.trimble.com/projects/8vqTrvAIcsc/viewer/3d/?modelId=6-PylRFdaAA',
    // El IFC viene en coordenadas del sitio (eje X a -31,52°, IFCAXIS2PLACEMENT3D #86); se gira para alinearlo con los planos
    giroGrados: 31.52
  },
  // Documentos en Trimble Connect: árbol por especialidad para que cada especialista encuentre el
  // documento y copie su enlace (vista Documentos Trimble). proyectoUrl: enlace al proyecto en
  // Trimble Connect, cuando se tenga (también se puede pegar desde la app).
  trimble: {
    proyectoUrl: '',
    arbol: ARBOL_TRIMBLE_PEDROA
  },
  // Registro fotográfico por niveles: se ve dentro de InterventorIA (vista Fichas fotográficas y
  // fotos del espacio en los planos). Los datos se generan con scripts/proyectos/pedroa_fichas.py;
  // las imágenes se sirven desde el despliegue de epal-fichas (privado, no indexable).
  fichas: {
    datos: '/proyectos/pedroa/fichas/fichas.json',
    imagenes: 'https://pipeline-six-omega.vercel.app/',
    url: 'https://pipeline-six-omega.vercel.app/',
    titulo: 'Fichas de registro fotográfico',
    codigo: 'EPAL-CRL-RGF-PAT-002',
    resumen: '214 láminas · 167 espacios · 1.215 fotos'
  },
  contratos: [
    {
      id: 'project_1',
      nombre: 'Consultoría de estudios y diseños para la restauración del Edificio Pedro A. López',
      nombreCorto: 'Edificio',
      etiquetaFrentes: 'Edificio',
      sigla: 'PA',
      numero: '',
      contratista: 'Consorcio Conurma Rincón López', // consultor (remitente de los informes y productos EPAL)
      prefijo: 'f_pa',
      numeroInicial: 1,
      // Valor de la consultoría según el cronograma general
      presupuestoObra: 3070943501,
      presupuestoInterventoria: 0,
      // 14/09/2026 a 27/07/2027 (42,2 semanas)
      duracionMeses: 10.4,
      avanceProgramado: 0,
      descripcion: 'Estudios preliminares, diagnóstico y diseños (arquitectónico, estructural, instalaciones y bienes muebles), radicación ante el Ministerio de las Culturas y licenciamiento del Edificio Pedro A. López. El seguimiento se hace por niveles, con el registro fotográfico de cada espacio.',
      frentes: NIVELES_RAW
    }
  ]
};
