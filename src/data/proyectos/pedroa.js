// Proyecto 2: Edificio Pedro A. López (Bogotá). Un edificio patrimonial: los frentes son sus niveles.
//
// El registro fotográfico del estado del edificio (fichas EPAL-CRL-RGF-PAT-002, exportadas de Revit)
// vive en su propia app, epal-fichas; esta configuración la enlaza (fichas.url) y cada frente abre
// las fichas de su nivel (fichaInicial). Las plantas clave de cada nivel (public/proyectos/pedroa/planos)
// reemplazan el mapa geográfico: cada frente se ubica en su planta (nivelPlano).
//
// POR DEFINIR (se completan en Configuración o en este archivo): número y objeto del contrato,
// contratista, interventoría, presupuestos, plazo, inicio de la semana 1 y dominios de correo.
// La ubicación en el mapa es aproximada (Av. Jiménez, centro de Bogotá): verificarla.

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
  contratante: '',
  marca: {
    nombre: 'Interventoría Edificio Pedro A. López',
    nombreCorto: 'EPAL',
    color: '#7a3b1e'
  },
  correspondencia: {
    plazoDiasHabiles: 5,
    inicioSeguimiento: '2026-11-01',
    dominiosEntidad: [],
    dominiosContratista: []
  },
  interventoria: {
    consorcio: '',
    contrato: ''
  },
  calendario: {
    // Semanas de sábado a viernes; provisional: la semana 1 empieza el sábado anterior a las fichas (14/10/2026)
    numeroPrimeraSemana: 1,
    fechaInicioPrimeraSemana: '2026-10-10'
  },
  // Planos por nivel (plantas clave de las fichas): reemplazan el mapa geográfico en toda la app
  planos: {
    url: '/proyectos/pedroa/planos/planos.json'
  },
  // Registro fotográfico por niveles (app epal-fichas)
  fichas: {
    url: 'https://pipeline-six-omega.vercel.app/',
    titulo: 'Fichas de registro fotográfico',
    codigo: 'EPAL-CRL-RGF-PAT-002',
    resumen: '214 láminas · 167 espacios · 1.215 fotos'
  },
  contratos: [
    {
      id: 'project_1',
      nombre: 'Intervención del Edificio Pedro A. López',
      nombreCorto: 'Edificio',
      etiquetaFrentes: 'Edificio',
      sigla: 'PA',
      numero: '',
      contratista: '',
      prefijo: 'f_pa',
      numeroInicial: 1,
      presupuestoObra: 0,
      presupuestoInterventoria: 0,
      duracionMeses: 0,
      avanceProgramado: 0,
      descripcion: 'Seguimiento por niveles del Edificio Pedro A. López, con el registro fotográfico del estado de cada espacio.',
      frentes: NIVELES_RAW
    }
  ]
};
