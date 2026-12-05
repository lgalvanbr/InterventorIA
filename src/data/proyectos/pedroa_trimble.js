// Árbol inicial de documentos en Trimble Connect del Edificio Pedro A. López, por especialidad
// (las mismas de la correspondencia y del cronograma EPAL-PRG-CRO_PTD-002). Es solo el punto de
// partida: desde la app (Documentos Trimble → Editar árbol) se agregan carpetas y documentos y se
// pegan los enlaces; lo editado se guarda en Supabase y reemplaza a este árbol.

const c = (id, nombre, hijos = [], nota = '') => ({ id, tipo: 'carpeta', nombre, url: '', nota, hijos });

export const ARBOL_TRIMBLE_PEDROA = [
  c('contractual', 'Contractual', [
    c('contractual-contrato', 'Contrato, otrosíes y prórrogas'),
    c('contractual-polizas', 'Pólizas'),
    c('contractual-actas', 'Actas (inicio, suspensión, reinicio, liquidación)'),
    c('contractual-cronograma', 'Cronograma general', [], 'EPAL-PRG-CRO_PTD-002'),
    c('contractual-informes', 'Informes mensuales de interventoría'),
    c('contractual-oficios', 'Oficios y correspondencia')
  ]),
  c('financiero', 'Financiero', [
    c('financiero-cobros', 'Cuentas de cobro y facturas'),
    c('financiero-hitos', 'Hitos de pago'),
    c('financiero-flujo', 'Flujo de caja')
  ]),
  c('patrimonio', 'Patrimonio y trámites', [
    c('patrimonio-valoracion', 'Valoración patrimonial'),
    c('patrimonio-mincultura', 'Ministerio de las Culturas (aprobaciones)'),
    c('patrimonio-icanh', 'ICANH: arqueología'),
    c('patrimonio-licencia', 'Licencia de construcción (curaduría)'),
    c('patrimonio-muebles', 'Bienes muebles')
  ]),
  c('estructural', 'Estructural y geotecnia', [
    c('estructural-plan', 'Plan de exploración'),
    c('estructural-ensayos', 'Ensayos de materiales'),
    c('estructural-nucleos', 'Extracción de núcleos'),
    c('estructural-regatas', 'Regatas'),
    c('estructural-geotecnia', 'Estudio geotécnico (sondeos y apiques)'),
    c('estructural-vulnerabilidad', 'Vulnerabilidad sísmica y reforzamiento')
  ]),
  c('arquitectura', 'Arquitectura y BIM', [
    c('arquitectura-levantamiento', 'Levantamiento arquitectónico y topográfico'),
    c('arquitectura-nube', 'Nube de puntos'),
    c('arquitectura-bim', 'Modelo BIM (Revit)'),
    c('arquitectura-planos', 'Planos por nivel'),
    c('arquitectura-fichas', 'Fichas de registro fotográfico', [], 'EPAL-CRL-RGF-PAT-002'),
    c('arquitectura-necesidades', 'Programa de necesidades y adecuación funcional')
  ]),
  c('instalaciones', 'Instalaciones', [
    c('instalaciones-electricas', 'Eléctricas e iluminación'),
    c('instalaciones-hidro', 'Hidrosanitarias'),
    c('instalaciones-aire', 'Aire acondicionado'),
    c('instalaciones-humedades', 'Humedades e inundabilidad')
  ]),
  c('sst', 'SST', [
    c('sst-plan', 'Plan de seguridad y salud en el trabajo'),
    c('sst-seguridad-social', 'Seguridad social y ARL'),
    c('sst-reportes', 'Reportes e incidentes')
  ])
];
