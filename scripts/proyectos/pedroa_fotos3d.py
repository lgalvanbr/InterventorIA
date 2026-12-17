# Ubica en el modelo 3D las fotos del registro fotográfico (fichas EPAL-CRL-RGF-PAT-002).
#
# Cada ficha de espacio lleva el número del espacio de Revit ("100", "S02A"...), el mismo Name de
# los IfcSpace del IFC EPAL-CRL-M3D-PAT-001: se toma el centro de cada IfcSpace como punto de las
# fotos. Lo que no tiene IfcSpace (fachadas, espacios sin habitación en el IFC) se ubica con la caja
# del espacio en la planta clave de las fichas (planos.json), pasada al modelo con una
# transformación afín ajustada, nivel por nivel, con los espacios que sí coinciden.
#
# Uso:
#   python scripts/proyectos/pedroa_fotos3d.py <archivo.ifc> [modelo.json] [fichas.json] [planos.json] [salida.json]
import json, re, sys, time
import numpy as np
import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element as ue

IFC = sys.argv[1]
RAIZ = 'public/proyectos/pedroa'
MODELO = sys.argv[2] if len(sys.argv) > 2 else f'{RAIZ}/modelo3d/modelo.json'
FICHAS = sys.argv[3] if len(sys.argv) > 3 else f'{RAIZ}/fichas/fichas.json'
PLANOS = sys.argv[4] if len(sys.argv) > 4 else f'{RAIZ}/planos/planos.json'
SALIDA = sys.argv[5] if len(sys.argv) > 5 else f'{RAIZ}/modelo3d/fotos.json'

# Nivel de las fichas → piso del modelo
PISO_FICHA = {'SOTANO': 'SOTANO', 'PISO 01': 'P1', 'PISO 02': 'P2', 'PISO 03': 'P3', 'PISO 04': 'P4', 'PISO 05': 'P5', 'CUBIERTA': 'P6'}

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

# Número de espacio comparable: "S-02A" (IFC) = "S02A" (fichas)
def clave_espacio(t):
    return re.sub(r'[^A-Z0-9]', '', (t or '').upper())

def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)

modelo3d = json.load(open(MODELO, encoding='utf-8'))
origen = np.array(modelo3d['origen'])
fichas = json.load(open(FICHAS, encoding='utf-8'))
planos = json.load(open(PLANOS, encoding='utf-8'))

# Abrir el IFC (1,25 GB) tarda: los centros de los IfcSpace se guardan junto al IFC para repetir rápido
CACHE = IFC + '.espacios.json'
try:
    espacios = json.load(open(CACHE, encoding='utf-8'))
    log('Espacios desde', CACHE)
except (OSError, ValueError):
    espacios = None
if espacios is None:
    log('Abriendo', IFC)
    ifc = ifcopenshell.open(IFC)
    log('Abierto')
    ajustes = ifcopenshell.geom.settings()
    ajustes.set(ajustes.USE_WORLD_COORDS, True)
    espacios = {}
    lista = ifc.by_type('IfcSpace')
else:
    lista = []
for s in lista:
    try:
        forma = ifcopenshell.geom.create_shape(ajustes, s)
    except Exception as e:
        log('Sin geometría', s.Name, e)
        continue
    v = np.array(forma.geometry.verts).reshape(-1, 3) - origen
    if not len(v):
        continue
    c = ue.get_container(s) or ue.get_aggregate(s)
    piso = piso_de(c.Name) if c is not None and c.is_a('IfcBuildingStorey') else 'OTROS'
    clave = clave_espacio(s.Name)
    lo, hi = v.min(0), v.max(0)
    espacios[clave] = {
        'piso': piso, 'nombre': s.LongName or '',
        'x': float((lo[0] + hi[0]) / 2), 'y': float((lo[1] + hi[1]) / 2), 'z': float(lo[2]),
    }
espacios = {clave_espacio(k): v for k, v in espacios.items()}
if lista:
    json.dump(espacios, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
log('IfcSpace con geometría:', len(espacios))

# Caja de cada espacio en la planta clave (porcentajes de la imagen)
cajas = {}
for nivel, d in planos['niveles'].items():
    asp = d.get('aspecto', 1)
    for e in d['espacios']:
        x, y, w, h = e['caja']
        # en unidades proporcionales (ancho = aspecto, alto = 1) para que el ajuste no se deforme
        cajas[e['ficha']] = (nivel, (x + w / 2) / 100 * asp, (y + h / 2) / 100)

# Afín por nivel de planta: [u, v, 1] → [x, y]
afines = {}
for nivel in planos['niveles']:
    A, B = [], []
    for f in fichas['fichas']:
        cj = cajas.get(f['id'])
        es = espacios.get(clave_espacio(f['titulo']))
        if cj and es and cj[0] == nivel:
            A.append([cj[1], cj[2], 1]); B.append([es['x'], es['y']])
    if len(A) >= 4:
        M, res, *_ = np.linalg.lstsq(np.array(A), np.array(B), rcond=None)
        err = np.abs(np.array(A) @ M - np.array(B)).mean()
        afines[nivel] = M
        log(f'Afín {nivel}: {len(A)} espacios, error medio {err:.2f} m')
# Niveles sin suficientes coincidencias: la afín del nivel más parecido (todas las plantas clave
# están a la misma escala y encuadre)
respaldo = afines.get('PISO 01') if 'PISO 01' in afines else (next(iter(afines.values())) if afines else None)

nivel_cota = {}
for n in modelo3d['niveles']:
    if re.search('ARQUITECT', n['nombre'], re.I):
        nivel_cota[n['piso']] = n['cota']

puntos = []
sin = []
for f in fichas['fichas']:
    if not f['fotos'] or f['grupo'] in ('TEMA',) or f['id'] == 'F000':
        continue
    piso = PISO_FICHA.get(f['nivel'])
    if not piso:
        sin.append(f['id']); continue
    es = espacios.get(clave_espacio(f['titulo']))
    cj = cajas.get(f['id'])
    if es and es['piso'] in (piso, 'OTROS'):
        x, y, fuente = es['x'], es['y'], 'ifc'
    elif cj and (afines.get(cj[0]) is not None or respaldo is not None):
        M = afines.get(cj[0], respaldo)
        x, y = (np.array([cj[1], cj[2], 1]) @ M).tolist()
        fuente = 'planta'
    else:
        sin.append(f['id']); continue
    puntos.append({
        'ficha': f['id'], 'titulo': f['titulo'], 'nombre': (es or {}).get('nombre', '') if es else '',
        'piso': piso, 'x': round(x, 2), 'y': round(y, 2), 'cota': nivel_cota.get(piso),
        'fotos': [{'n': p['n'], 'texto': p.get('texto', ''), 'estados': p.get('estados', [])} for p in f['fotos']],
        'fuente': fuente,
    })

# Afines para que la app ubique también las fotos de obra marcadas en las plantas (x, y en %):
# [x, y] = [x% / 100 * aspecto, y% / 100, 1] @ M
planta = {n: {'aspecto': planos['niveles'][n].get('aspecto', 1), 'M': np.round(M, 4).tolist()} for n, M in afines.items()}
if respaldo is not None:
    for n in planos['niveles']:
        planta.setdefault(n, {'aspecto': planos['niveles'][n].get('aspecto', 1), 'M': np.round(respaldo, 4).tolist()})
json.dump({'fuente': 'Fichas EPAL-CRL-RGF-PAT-002 ubicadas con los IfcSpace del IFC', 'estados': fichas.get('estados', {}),
           'planta': planta, 'pisoPlanta': PISO_FICHA, 'puntos': puntos},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
log('Puntos:', len(puntos), dict(Counter(p['fuente'] for p in puntos)), 'por piso:', dict(Counter(p['piso'] for p in puntos)))
log('Sin ubicar:', sin)
