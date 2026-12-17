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
  A1: 'Humedad en muros, pisos o techos.',
  'A1.1': 'Entrada de agua a través de cubiertas, muros o pisos.',
  A2: 'Manchas o zonas mojadas por agua que entra desde afuera.',
  A3: 'Polvo, hollín o mugre acumulados sobre la superficie.',
  A4: 'Desgaste de la superficie por agua, viento o uso.',
  A5: 'Pérdida de color o decoloración del acabado.',
  A6: 'Pañete o pintura que se infla o se abomba.',
  A7: 'Manchas en la superficie.',
  A8: 'Pintura o acabado que se levanta en escamas.',
  A9: 'Partes que faltan: huecos o faltantes de pañete o de piezas.',
  B1: 'Deformación de un elemento (pandeo, flecha).',
  B2: 'Grietas o fisuras.',
  'B2.1': 'Fisuras finas en la superficie.',
  'B2.2': 'Grietas que atraviesan el elemento.',
  'B2.3': 'Piezas partidas o rotas.',
  'B2.4': 'Separación entre dos elementos que deberían estar unidos.',
  'B2.5': 'Bordes o esquinas despicadas.',
  B3: 'Material que se soltó o se movió de su sitio.',
  B4: 'Pisos o elementos que bajaron de nivel.',
  C1: 'Manchas blancas de sales que salen con la humedad (eflorescencias).',
  C2: 'Óxido en metales o manchas de óxido.',
  C3: 'Costras o capas duras sobre la superficie.',
  D1: 'Hongos.',
  D2: 'Insectos que dañan el material, como el comején.',
  D3: 'Plantas o raíces creciendo en la construcción.',
  D4: 'Musgos, líquenes o algas que crecen con la humedad.',
  D5: 'Excremento, nidos o rastros de animales como palomas o roedores.',
  E1: 'Cables, tubos o equipos puestos sin orden sobre la construcción original.',
  E2: 'Elementos construidos después, que no son originales.',
  E3: 'Partes originales que fueron retiradas o demolidas.',
  E4: 'Intervenciones mal hechas o con materiales inadecuados.',
};
