# Afectaciones de los planos de calificación (Revit EPAL-CRL-PLA-PTG-001) para el visor 3D.
# Lee los DXF exportados desde Revit (una planta por archivo, con coordenadas compartidas y en metros)
# y escribe public/proyectos/pedroa/modelo3d/afectaciones.json con:
#   leyenda: [{ codigo, nombre, color }]
#   zonas:   [{ piso, codigo, nombre, puntos: [[x, y], ...], huecos, area, cota }]  (metros locales del modelo)
#
# Uso: python scripts/proyectos/pedroa_afectaciones.py <carpeta_dxf> [modelo.json] [salida.json]
#   Los DXF se nombran por piso: SOTANO.dxf, P1.dxf … P6.dxf (o contienen "SOTANO", "L1"…"L6" en el nombre).
#   El código de cada zona (A1…E4) sale del nombre de la capa o del patrón del sombreado.
import json, os, re, sys
import ezdxf
from ezdxf import colors as ezcolors

CARPETA = sys.argv[1]
BASE = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'proyectos', 'pedroa', 'modelo3d')
MODELO = sys.argv[2] if len(sys.argv) > 2 else os.path.join(BASE, 'modelo.json')
SALIDA = sys.argv[3] if len(sys.argv) > 3 else os.path.join(BASE, 'afectaciones.json')
CODIGO = re.compile(r'(?<![A-Z0-9])([A-E][1-9])(?![0-9])', re.I)

modelo = json.load(open(MODELO, encoding='utf-8'))
ox, oy = modelo['origen'][0], modelo['origen'][1]
zmin_piso = {p['id']: p['zmin'] for p in modelo['pisos']}

def piso_de_archivo(nombre):
    n = nombre.upper()
    if 'SOTANO' in n or 'SÓTANO' in n:
        return 'SOTANO'
    m = re.search(r'(?:^|[^A-Z])(?:L|P|PISO_?0?)(\d)(?:[^0-9]|$)', n)
    return f'P{m.group(1)}' if m else None

def color_hex(e, doc):
    if e.dxf.hasattr('true_color'):
        r, g, b = ezcolors.int2rgb(e.dxf.true_color)
    else:
        aci = e.dxf.color
        if aci in (0, 256):  # por bloque / por capa
            capa = doc.layers.get(e.dxf.layer) if doc.layers.has_entry(e.dxf.layer) else None
            aci = capa.color if capa else 7
        r, g, b = ezcolors.aci2rgb(aci)
    return '#%02x%02x%02x' % (r, g, b)

def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2

def caminos(hatch):
    """Contornos del sombreado como listas de puntos (arcos aproximados)."""
    out = []
    for path in hatch.paths:
        pts = []
        if hasattr(path, 'vertices') and path.vertices:  # polilínea
            pts = [(v[0], v[1]) for v in path.vertices]
        else:
            for edge in getattr(path, 'edges', []):
                try:
                    for v in edge.flattening(0.05) if hasattr(edge, 'flattening') else [edge.start, edge.end]:
                        pts.append((v[0], v[1]))
                except Exception:
                    if hasattr(edge, 'start'):
                        pts.append((edge.start[0], edge.start[1]))
        if len(pts) >= 3:
            out.append(pts)
    return out

leyenda, zonas, sin_codigo = {}, [], {}
for archivo in sorted(os.listdir(CARPETA)):
    if not archivo.lower().endswith('.dxf'):
        continue
    piso = piso_de_archivo(archivo)
    if not piso:
        print('Sin piso en el nombre:', archivo)
        continue
    doc = ezdxf.readfile(os.path.join(CARPETA, archivo))
    msp = doc.modelspace()
    # Los sombreados pueden venir sueltos o dentro de bloques (el DWG importado): se expanden
    entidades = list(msp.query('HATCH'))
    for ins in msp.query('INSERT'):
        try:
            entidades += [e for e in ins.virtual_entities() if e.dxftype() == 'HATCH']
        except Exception:
            pass
    n0 = len(zonas)
    for h in entidades:
        texto = f'{h.dxf.layer} {h.dxf.pattern_name}'
        m = CODIGO.search(texto)
        if not m:
            sin_codigo[texto] = sin_codigo.get(texto, 0) + 1
            continue
        codigo = m.group(1).upper()
        color = color_hex(h, doc)
        leyenda.setdefault(codigo, {'codigo': codigo, 'nombre': '', 'color': color})
        conts = caminos(h)
        if not conts:
            continue
        conts.sort(key=area, reverse=True)
        exterior = [[round(x - ox, 3), round(y - oy, 3)] for x, y in conts[0]]
        huecos = [[[round(x - ox, 3), round(y - oy, 3)] for x, y in c] for c in conts[1:]]
        a = area(conts[0]) - sum(area(c) for c in conts[1:])
        if a < 0.02:
            continue
        zonas.append({'piso': piso, 'codigo': codigo, 'puntos': exterior, 'huecos': huecos, 'area': round(a, 2), 'cota': zmin_piso.get(piso)})
    print(f'{archivo}: piso {piso}, {len(entidades)} sombreados, {len(zonas) - n0} zonas con código')

if sin_codigo:
    print('Sombreados sin código (capa / patrón):')
    for k, v in sorted(sin_codigo.items(), key=lambda kv: -kv[1])[:25]:
        print(f'  {v:>5}  {k}')

json.dump({'fuente': 'EPAL-CRL-PLA-PTG-001 (planos de calificación)', 'leyenda': sorted(leyenda.values(), key=lambda l: l['codigo']), 'zonas': zonas},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False)
print('Escrito', os.path.abspath(SALIDA), len(zonas), 'zonas')
