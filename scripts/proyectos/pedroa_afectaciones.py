# Afectaciones de los planos de calificación (Revit EPAL-CRL-PLA-PTG-001) para el visor 3D.
# Lee los DXF exportados desde Revit (una planta por archivo, en metros y coordenadas compartidas)
# y escribe public/proyectos/pedroa/modelo3d/afectaciones.json con:
#   leyenda: [{ codigo, nombre, color, grupo }]
#   zonas:   [{ piso, codigo, puntos: [[x, y], ...], huecos, area, cota }]  (metros locales del modelo)
#
# Uso: python scripts/proyectos/pedroa_afectaciones.py <carpeta_dxf> [modelo.json] [salida.json]
#   Los DXF se reconocen por el nombre de la vista: "SÓTANO", "L1"…"L6", "CUBIERTA".
#   El código de cada zona sale del nombre de la capa del DWG de calificación ("A3_L_ FISICA SUCIEDAD…").
#
# Alineación: el plano de Revit y el IFC (EPAL-CRL-M3D-PAT-001) comparten la grilla en coordenadas locales;
# el IFC la ubica en el mundo con la ubicación del sitio (#86): giro de -31,52° y desplazamiento al origen
# geodésico. Se aplica esa misma transformación y luego se resta el origen de modelo.json.
import json, math, os, re, sys
import ezdxf
from ezdxf import colors as ezcolors
from ezdxf.disassemble import recursive_decompose

CARPETA = sys.argv[1]
BASE = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'proyectos', 'pedroa', 'modelo3d')
MODELO = sys.argv[2] if len(sys.argv) > 2 else os.path.join(BASE, 'modelo.json')
SALIDA = sys.argv[3] if len(sys.argv) > 3 else os.path.join(BASE, 'afectaciones.json')

# Ubicación del sitio en el IFC (IFCAXIS2PLACEMENT3D #86): origen y eje X
SITIO_ORIGEN = (1000336.0523255187, 1000592.5952988616)
SITIO_EJE_X = (0.85242904693479982, -0.52284292090629758)

CAPA = re.compile(r'^([A-E])(\d+)(?:_(\d+))?_+L?_*\s*(.*)$', re.I)
GRUPOS = {'A': 'Física', 'B': 'Mecánica', 'C': 'Química', 'D': 'Biológica', 'E': 'Alteraciones antrópicas'}

modelo = json.load(open(MODELO, encoding='utf-8'))
ox, oy = modelo['origen'][0], modelo['origen'][1]
pisos = {p['id']: p for p in modelo['pisos']}
# Cota del nivel arquitectónico de cada piso (local del modelo)
cota_piso = {}
for n in modelo.get('niveles', []):
    if 'ARQUITECT' in n['nombre'].upper() or n['piso'] not in cota_piso:
        cota_piso[n['piso']] = n['cota']

cx, cy = SITIO_EJE_X
def a_modelo(x, y):
    X = SITIO_ORIGEN[0] + cx * x - cy * y
    Y = SITIO_ORIGEN[1] + cy * x + cx * y
    return [round(X - ox, 2), round(Y - oy, 2)]

def piso_de_archivo(nombre):
    n = nombre.upper()
    if 'CUBIERTA' in n:
        return 'CUBIERTA'
    if 'SOTANO' in n or 'SÓTANO' in n:
        return 'SOTANO'
    m = re.search(r'\(L(\d)\b', n)
    return f'P{m.group(1)}' if m else None

def color_capa(doc, capa, e):
    if e.dxf.hasattr('true_color'):
        return '#%02x%02x%02x' % ezcolors.int2rgb(e.dxf.true_color)
    aci = e.dxf.color
    lay = doc.layers.get(capa) if doc.layers.has_entry(capa) else None
    if aci in (0, 256) and lay is not None:
        if lay.dxf.hasattr('true_color'):
            return '#%02x%02x%02x' % ezcolors.int2rgb(lay.dxf.true_color)
        aci = abs(lay.color)
    return '#%02x%02x%02x' % ezcolors.aci2rgb(aci if 0 < aci < 256 else 7)

def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2

def contornos(hatch):
    out = []
    for path in hatch.paths:
        pts = []
        if getattr(path, 'vertices', None):
            pts = [(v[0], v[1]) for v in path.vertices]
        else:
            for edge in getattr(path, 'edges', []):
                try:
                    if hasattr(edge, 'flattening'):
                        vs = list(edge.flattening(0.05))
                    elif hasattr(edge, 'construction_tool'):
                        vs = list(edge.construction_tool().flattening(0.05))
                    else:
                        vs = [edge.start, edge.end]
                except Exception:
                    vs = [edge.start] if hasattr(edge, 'start') else []
                pts.extend((v[0], v[1]) for v in vs)
        if len(pts) >= 3:
            out.append(pts)
    return out

def dentro(p, poly):
    x, y = p
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            c = not c
        j = i
    return c

def islas(conts):
    """Un sombreado puede traer muchas zonas: cada contorno exterior es una zona y los que quedan
    dentro de otro (profundidad impar) son sus huecos."""
    conts = sorted(conts, key=area, reverse=True)
    prof, padre = [0] * len(conts), [None] * len(conts)
    for i, c in enumerate(conts):
        px, py = sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)
        prueba = (px, py) if dentro((px, py), c) else c[0]
        for j in range(i - 1, -1, -1):  # el contenedor más pequeño primero
            if area(conts[j]) > area(c) and dentro(prueba, conts[j]):
                padre[i], prof[i] = j, prof[j] + 1
                break
    zonas = {}
    for i, c in enumerate(conts):
        if prof[i] % 2 == 0:
            zonas[i] = (c, [])
        elif padre[i] in zonas:
            zonas[padre[i]][1].append(c)
    return list(zonas.values())

TOLERANCIA = 0.03  # m: los arcos del DWG traen miles de vértices que no se ven a escala de edificio
def simplificar(ext, hue):
    try:
        from shapely.geometry import Polygon
    except ImportError:
        return ext, hue
    g = Polygon(ext, [h for h in hue if len(h) >= 3]).simplify(TOLERANCIA, preserve_topology=True)
    if g.is_empty or g.geom_type != 'Polygon':
        return ext, hue
    return list(g.exterior.coords)[:-1], [list(r.coords)[:-1] for r in g.interiors if len(r.coords) > 3]

def nombre_bonito(resto):
    t = re.sub(r'\s+', ' ', resto.replace('_', ' / ')).strip(' /')
    t = t.lower()
    t = re.sub(r'^(f[ií]sicas?|mec[aá]nicas?|qu[ií]micas?|biol[oó]gicas?|alteraciones antr[oó]picas)[\s/]*', '', t)
    for a, b in (('filtracion', 'filtración'), ('vacios', 'vacíos'), ('liquenes', 'líquenes'), ('deposito', 'depósito'),
                 ('oxidacion', 'oxidación'), ('erosion', 'erosión')):
        t = re.sub(rf'\b{a}\b', b, t)
    t = t.replace(' / ', ', ').replace('  ', ' ').strip(' ,/')
    return (t[:1].upper() + t[1:]) if t else ''

leyenda, zonas, sin_codigo, hechos, dwgs_leidos = {}, [], {}, set(), set()
for archivo in sorted(os.listdir(CARPETA), key=lambda a: (len(a), a)):
    if not archivo.lower().endswith('.dxf'):
        continue
    piso = piso_de_archivo(archivo)
    if not piso:
        print('Sin piso en el nombre:', archivo)
        continue
    if piso in hechos:
        print(f'{archivo}: {piso} ya procesado, se omite')
        continue
    doc = ezdxf.readfile(os.path.join(CARPETA, archivo))
    # La vista de cubierta muestra el mismo DWG del piso 6: no se duplica un DWG ya leído
    dwgs = {i.dxf.name.split('-')[0] for i in doc.modelspace().query('INSERT') if '_dwg' in i.dxf.name}
    if dwgs and dwgs <= dwgs_leidos:
        print(f'{archivo}: {piso} repite {sorted(dwgs)}, se omite')
        continue
    dwgs_leidos |= dwgs
    n0, nh = len(zonas), 0
    for h in recursive_decompose(doc.modelspace()):
        if h.dxftype() != 'HATCH':
            continue
        nh += 1
        capa = h.dxf.layer
        m = CAPA.match(capa)
        if not m:
            sin_codigo[capa] = sin_codigo.get(capa, 0) + 1
            continue
        codigo = f'{m.group(1).upper()}{m.group(2)}' + (f'.{m.group(3)}' if m.group(3) else '')
        if codigo not in leyenda:
            leyenda[codigo] = {'codigo': codigo, 'nombre': nombre_bonito(m.group(4)), 'grupo': GRUPOS.get(m.group(1).upper(), ''),
                               'color': color_capa(doc, capa, h)}
        piso_z = 'P6' if piso == 'CUBIERTA' else piso
        cota = (pisos['P6']['zmax'] - 0.5) if piso == 'CUBIERTA' else cota_piso.get(piso, pisos.get(piso, {}).get('zmin', 0))
        for ext, hue in islas(contornos(h)):
            a = area(ext) - sum(area(c) for c in hue)
            if a < 0.02:
                continue
            ext, hue = simplificar(ext, hue)
            if len(ext) < 3:
                continue
            zonas.append({'piso': piso_z, 'codigo': codigo, 'puntos': [a_modelo(x, y) for x, y in ext],
                          'huecos': [[a_modelo(x, y) for x, y in c] for c in hue], 'area': round(a, 2),
                          'cota': round(cota, 3), **({'cubierta': True} if piso == 'CUBIERTA' else {})})
    if len(zonas) > n0:
        hechos.add(piso)
    print(f'{archivo}: {piso}, {nh} sombreados, {len(zonas) - n0} zonas')

if sin_codigo:
    print('Sombreados sin código (capa):')
    for k, v in sorted(sin_codigo.items(), key=lambda kv: -kv[1])[:20]:
        print(f'  {v:>5}  {k}')

def orden(c):
    m = re.match(r'([A-E])(\d+)(?:\.(\d+))?', c)
    return (m.group(1), int(m.group(2)), int(m.group(3) or 0))

json.dump({'fuente': 'EPAL-CRL-PLA-PTG-001 (planos de calificación, Revit)',
           'leyenda': sorted(leyenda.values(), key=lambda l: orden(l['codigo'])), 'zonas': zonas},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('Escrito', os.path.abspath(SALIDA), len(zonas), 'zonas,', len(leyenda), 'códigos', f'{os.path.getsize(SALIDA)/1e6:.2f} MB')
for l in sorted(leyenda.values(), key=lambda l: orden(l['codigo'])):
    print(' ', l['codigo'], l['color'], l['grupo'], '·', l['nombre'], '·', sum(1 for z in zonas if z['codigo'] == l['codigo']))
