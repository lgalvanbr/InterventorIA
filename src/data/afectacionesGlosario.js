// Explicaciones en lenguaje sencillo de los códigos de afectación de los planos de calificación
// (patología del patrimonio: A física, B mecánica, C química, D biológica, E antrópica).
// Las usa el visor 3D para que cualquier persona entienda qué significa cada color.

export const GRUPOS_AFECTACION = {
  'Física': { titulo: 'Agua y desgaste', texto: 'Daños por agua, humedad, suciedad o desgaste del material.' },
  'Mecánica': { titulo: 'Grietas y roturas', texto: 'Fisuras, piezas partidas, sueltas o fuera de nivel.' },
  'Química': { titulo: 'Reacciones del material', texto: 'Sales, óxido y otros cambios químicos en la superficie.' },
  'Biológica': { titulo: 'Plantas y animales', texto: 'Musgos, hongos, raíces o rastros de animales.' },
  'Alteraciones antrópicas': { titulo: 'Cambios hechos por personas', texto: 'Instalaciones, añadidos o demoliciones que no son originales.' },
};

export const DESCRIPCION_AFECTACION = {
  A1: 'Humedad que sube desde el suelo por los muros o columnas (capilaridad).',
  'A1.1': 'Entrada de agua a través de cubiertas, muros o pisos.',
  A2: 'Manchas o zonas mojadas por agua que entra desde afuera.',
  A3: 'Polvo, hollín o mugre acumulados sobre la superficie.',
  'A3.1': 'Manchas por un lavado desigual de la superficie.',
  A4: 'Desgaste de la superficie por agua, viento o uso.',
  A5: 'El acabado se separa en capas (delaminación).',
  A6: 'Pañete o pintura que se infla o forma ampollas.',
  A7: 'La pintura o el pañete se cae en cascarones (descascaramiento).',
  A8: 'Partes que faltan del acabado: huecos o vacíos (lagunas).',
  A9: 'Partes que faltan: huecos o faltantes de pañete o de piezas.',
  B1: 'Deformación de un elemento (pandeo, flecha).',
  B2: 'Grietas o fisuras.',
  'B2.1': 'Fisuras finas en la superficie.',
  'B2.2': 'Grietas que atraviesan el elemento.',
  'B2.3': 'Piezas partidas o fracturadas.',
  'B2.4': 'Red de fisuras muy finas en la superficie (craquelado).',
  'B2.5': 'Bordes o esquinas despicadas.',
  B3: 'Material que se soltó o se movió de su sitio.',
  B4: 'Pisos o elementos que bajaron de nivel.',
  C1: 'Manchas blancas de sales que salen con la humedad (eflorescencias).',
  C2: 'Óxido en metales o manchas de óxido.',
  C3: 'Metal que se carcome y pierde material por la corrosión.',
  C4: 'El material se deshace o se descompone por la acción del clima (meteorización).',
  C5: 'Capa oscura y dura de contaminación pegada a la piedra o al pañete (costra negra).',
  D1: 'Organismos que atacan la madera u otros materiales.',
  D2: 'Hongos y moho por la humedad.',
  D3: 'Plantas o raíces que crecen en la construcción (vegetación invasiva).',
  D4: 'Musgos, líquenes o algas que crecen con la humedad.',
  D5: 'Excremento, nidos o rastros de animales como palomas o roedores.',
  E1: 'Cables, tubos o equipos puestos sin orden sobre la construcción original.',
  E2: 'Elementos construidos después, que no son originales.',
  E3: 'Partes originales que fueron retiradas o demolidas.',
  E4: 'Daños hechos a propósito: grafitis, rayones o roturas (vandalismo).',
};
