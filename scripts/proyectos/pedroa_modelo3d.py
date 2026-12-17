# Convierte el modelo IFC del Edificio Pedro A. López en un 3D liviano para la web, por piso:
#   public/proyectos/pedroa/modelo3d/modelo.json  (pisos, cotas, origen, archivos)
#   public/proyectos/pedroa/modelo3d/piso_<id>.glb (un GLB por piso, una malla por categoría)
#
# Uso:  python scripts/proyectos/pedroa_modelo3d.py "C:/ruta/EPAL-CRL-M3D-PAT-001.ifc" [salida]
#
# Los niveles estructural y arquitectónico de cada piso se juntan (Sótano, Piso 1 … Piso 6).
# Las coordenadas se pasan a metros locales: x, y respecto del origen (esquina del edificio) y z
# respecto de la cota del sótano; el origen real queda en modelo.json para alinear las afectaciones.
# Los GLB no van al repositorio (es público): la carpeta está excluida en .git/info/exclude.
import json, multiprocessing, os, re, sys, time
import numpy as np
import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element as ue
import trimesh

try:
    import fast_simplification
except ImportError:
    fast_simplification = None

IFC = sys.argv[1]
SALIDA = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'proyectos', 'pedroa', 'modelo3d')
MAX_TRIANGULOS_PISO = int(os.environ.get('MAX_TRI', '450000'))

# Piso de la app según el nombre del nivel de Revit
def piso_de(nombre):
    n = (nombre or '').upper()
    if 'SÓTANO' in n or 'SOTANO' in n or 'S\\X\\D3TANO' in n:
        return 'SOTANO'
    m = re.search(r'\bL(\d)\b', n)
    if m:
        return f'P{m.group(1)}'
    if '+0.00' in n or '(BP)' in n:
        return 'P1'
    return 'OTROS'

NOMBRES = {'SOTANO': 'Sótano', 'P1': 'Piso 1', 'P2': 'Piso 2', 'P3': 'Piso 3', 'P4': 'Piso 4', 'P5': 'Piso 5', 'P6': 'Piso 6', 'OTROS': 'Otros'}
ORDEN = ['SOTANO', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'OTROS']

# Categorías (color neutro: las afectaciones van encima en color)
CATEGORIAS = [
    ('muros', ('IfcWall', 'IfcWallStandardCase', 'IfcCurtainWall'), (0.86, 0.84, 0.80)),
    ('losas', ('IfcSlab', 'IfcCovering'), (0.72, 0.72, 0.74)),
    ('cubierta', ('IfcRoof',), (0.62, 0.36, 0.30)),
    ('estructura', ('IfcBeam', 'IfcColumn', 'IfcMember', 'IfcFooting', 'IfcPile'), (0.58, 0.62, 0.68)),
    ('vanos', ('IfcWindow', 'IfcDoor', 'IfcPlate'), (0.55, 0.70, 0.82)),
    ('circulacion', ('IfcStair', 'IfcStairFlight', 'IfcRamp', 'IfcRampFlight', 'IfcRailing'), (0.80, 0.74, 0.60)),
    ('otros', (), (0.78, 0.77, 0.74)),
]
def categoria_de(ifc_class):
    for nombre, clases, _ in CATEGORIAS:
        if ifc_class in clases:
            return nombre
    return 'otros'
COLOR = {n: c for n, _, c in CATEGORIAS}

def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)

log('Abriendo', IFC)
modelo = ifcopenshell.open(IFC)
log('Abierto. Esquema', modelo.schema)

# Piso de cada elemento (contenedor espacial; si es parte de otro, el del padre)
pisos_ifc = {s.id(): s for s in modelo.by_type('IfcBuildingStorey')}
def piso_elemento(el):
    for _ in range(4):
        c = ue.get_container(el)
        if c is not None:
            return piso_de(c.Name) if c.is_a('IfcBuildingStorey') else 'OTROS'
        p = ue.get_aggregate(el)
        if p is None:
            break
        el = p
    return 'OTROS'

excluir = ('IfcOpeningElement', 'IfcSpace', 'IfcAnnotation', 'IfcGrid', 'IfcVirtualElement', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey')
elementos = [e for e in modelo.by_type('IfcProduct') if not any(e.is_a(x) for x in excluir) and e.Representation is not None]
info = {e.id(): (piso_elemento(e), categoria_de(e.is_a())) for e in elementos}
log('Elementos con geometría:', len(elementos))

# Elementos muy pesados (mallas de millones de caras, p. ej. fachadas escaneadas): recortarles los
# vanos es lentísimo y no cambia lo que se ve; van en una segunda pasada sin recortes
def caras(el):
    total = 0
    for rep_ in (el.Representation.Representations if el.Representation else []):
        for it_ in rep_.Items:
            items = [it_]
            if it_.is_a('IfcMappedItem'):
                items = list(it_.MappingSource.MappedRepresentation.Items)
            for x in items:
                if x.is_a('IfcFacetedBrep'):
                    total += len(x.Outer.CfsFaces)
                elif x.is_a('IfcFaceBasedSurfaceModel') or x.is_a('IfcShellBasedSurfaceModel'):
                    for sh_ in (x.FbsmFaces if x.is_a('IfcFaceBasedSurfaceModel') else x.SbsmBoundary):
                        total += len(sh_.CfsFaces)
    return total

UMBRAL_CARAS = int(os.environ.get('UMBRAL_CARAS', '20000'))
pesados = []
livianos = []
for e in elementos:
    try:
        (pesados if caras(e) > UMBRAL_CARAS else livianos).append(e)
    except Exception:
        livianos.append(e)
log(f'Livianos: {len(livianos)}, pesados (>{UMBRAL_CARAS} caras, sin recorte de vanos): {len(pesados)}')

grupos = {}
def recorrer(lista, recortes, etiqueta):
    if not lista:
        return 0
    st = ifcopenshell.geom.settings()
    st.set('use-world-coords', True)
    st.set('weld-vertices', True)
    if not recortes:
        st.set('disable-opening-subtractions', True)
    it = ifcopenshell.geom.iterator(st, modelo, multiprocessing.cpu_count(), include=lista)
    n = 0
    t0 = time.time()
    if it.initialize():
        while True:
            sh = it.get()
            piso, cat = info.get(sh.id, ('OTROS', 'otros'))
            v = np.asarray(sh.geometry.verts, dtype=np.float32).reshape(-1, 3)
            f = np.asarray(sh.geometry.faces, dtype=np.int32).reshape(-1, 3)
            if len(f):
                g = grupos.setdefault((piso, cat), {'v': [], 'f': [], 'n': 0})
                g['v'].append(v)
                g['f'].append(f + g['n'])
                g['n'] += len(v)
            n += 1
            if n % 1000 == 0 or time.time() - t0 > 60:
                log(f'  {etiqueta}: {n}/{len(lista)} elementos')
                t0 = time.time()
            if not it.next():
                break
    return n

# SIN_RECORTES=1: ningún elemento con recorte de vanos (mucho más rápido; los vanos de los muros no se abren)
SIN_RECORTES = os.environ.get('SIN_RECORTES') == '1'
n = recorrer(livianos, not SIN_RECORTES, 'livianos') + recorrer(pesados, False, 'pesados')
log('Geometría lista:', n, 'elementos,', len(grupos), 'grupos')

# Origen local: esquina mínima en planta y cota del sótano
todos_min = np.min([np.min(np.vstack(g['v']).astype(np.float64), axis=0) for g in grupos.values()], axis=0)
origen = [float(todos_min[0]), float(todos_min[1]), float(todos_min[2])]
log('Origen', origen)

os.makedirs(SALIDA, exist_ok=True)
pisos_out = []
for piso in ORDEN:
    cats = [(c, grupos[(piso, c)]) for c, _, _ in CATEGORIAS if (piso, c) in grupos]
    if not cats:
        continue
    total = sum(sum(len(x) for x in g['f']) for _, g in cats)
    factor = min(1.0, MAX_TRIANGULOS_PISO / max(total, 1))
    escena = trimesh.Scene()
    zmin, zmax, bbox = 1e9, -1e9, [1e9, 1e9, -1e9, -1e9]
    tri_out = 0
    for cat, g in cats:
        V = np.vstack(g['v']).astype(np.float64) - np.array(origen)
        F = np.vstack(g['f'])
        if factor < 0.98 and fast_simplification is not None and len(F) > 2000:
            V, F = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_reduction=1 - factor)
        m = trimesh.Trimesh(vertices=V, faces=F, process=False)
        r, gr, b = COLOR[cat]
        m.visual = trimesh.visual.ColorVisuals(m, face_colors=np.tile([int(r * 255), int(gr * 255), int(b * 255), 255], (len(m.faces), 1)))
        escena.add_geometry(m, node_name=cat, geom_name=cat)
        zmin, zmax = min(zmin, float(V[:, 2].min())), max(zmax, float(V[:, 2].max()))
        bbox = [min(bbox[0], float(V[:, 0].min())), min(bbox[1], float(V[:, 1].min())), max(bbox[2], float(V[:, 0].max())), max(bbox[3], float(V[:, 1].max()))]
        tri_out += len(m.faces)
    archivo = f'piso_{piso.lower()}.glb'
    escena.export(os.path.join(SALIDA, archivo))
    tam = os.path.getsize(os.path.join(SALIDA, archivo))
    log(f'{piso}: {total} → {tri_out} triángulos, {tam / 1e6:.1f} MB')
    pisos_out.append({'id': piso, 'nombre': NOMBRES[piso], 'archivo': archivo, 'zmin': round(zmin, 3), 'zmax': round(zmax, 3),
                      'bbox': [round(x, 3) for x in bbox], 'triangulos': tri_out, 'categorias': [c for c, _ in cats]})

cotas = sorted({round(float(s.Elevation or 0) - origen[2], 3) for s in pisos_ifc.values()})
meta = {
    'fuente': os.path.basename(IFC),
    'unidades': 'm',
    'ejes': 'z arriba (IFC); el visor lo pasa a y arriba',
    'origen': origen,
    'niveles': [{'nombre': s.Name, 'piso': piso_de(s.Name), 'cota': round(float(s.Elevation or 0) - origen[2], 3)} for s in pisos_ifc.values()],
    'pisos': pisos_out,
    'colores': {c: '#%02x%02x%02x' % tuple(int(x * 255) for x in COLOR[c]) for c in COLOR},
    'generado': time.strftime('%Y-%m-%d %H:%M')
}
with open(os.path.join(SALIDA, 'modelo.json'), 'w', encoding='utf-8') as fh:
    json.dump(meta, fh, ensure_ascii=False, indent=1)
log('Listo:', os.path.abspath(SALIDA))
