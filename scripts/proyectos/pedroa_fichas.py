"""Datos de las fichas fotográficas del Edificio Pedro A. López para InterventorIA.

Lee la app epal-fichas (data.json y maps.json, salida de su pipeline de Revit) y escribe en
public/proyectos/pedroa/:
  fichas/fichas.json   fichas en secuencia, agrupadas por nivel, con sus fotos y estados
  planos/planos.json   plantas clave por nivel con la caja de cada espacio (+ copia de las PNG)

Las imágenes de las fotos no se copian: se sirven desde el despliegue de epal-fichas
(config.fichas.imagenes), que es privado y no indexable.

Uso: python scripts/proyectos/pedroa_fichas.py "<ruta a epal-fichas/app>"
"""
import json, os, re, shutil, sys, unicodedata

src = sys.argv[1]
root = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'proyectos', 'pedroa')
D = json.load(open(os.path.join(src, 'data.json'), encoding='utf-8'))
M = json.load(open(os.path.join(src, 'maps.json'), encoding='utf-8'))

# Estados de cada foto según su descripción (mismas reglas de epal-fichas)
ESTADOS = [
    ('hum', r'humed|filtra|eflorescen|mancha|hongo|moho|gotera|escorrent'),
    ('det', r'fisur|griet|deterior|desprend|corros|oxid|acero.{0,25}expuest|\bdan(o|ad)|rotur|\broto|fractur|desgast|descascar|pudri|perdida'),
    ('des', r'desmont|demol|retir|mutil|ausencia|faltant|perfora|elimin'),
    ('ref', r'reforza|refuerz|malla|pantalla|platina|recalce|encamis'),
    ('ori', r'original|conserv|moldura|marmol|bronce|granito|ornament|pilastra|boveda'),
    ('obr', r'provisional|escombro|formaleta|protecci|protegid|apuntal|andamio'),
]
norm = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s or '') if not unicodedata.combining(c)).lower()
estados = lambda t: [k for k, rx in ESTADOS if re.search(rx, norm(t))]

is_space = lambda r: r.get('level') and r.get('loc') and re.match(r'^(S\d|\d)', r['name'], re.I)
grupo = lambda r: 'TEMA' if r.get('tema') else (r['level'] if is_space(r) else 'GEN')

def nombre_nivel(l):
    if l == 'GEN': return 'Generales'
    if l == 'TEMA': return 'Temáticas'
    if l == 'SOTANO': return 'Sótano'
    m = re.match(r'PISO\s*0?(\d+)', l)
    return f'Piso {m.group(1)}' if m else l.capitalize()

def orden(l):
    if l == 'GEN': return -1
    if l == 'TEMA': return 100
    if l == 'SOTANO': return 0
    m = re.search(r'\d+', l)
    return int(m.group()) if m else 99

fichas = []
for r in sorted(D, key=lambda r: r['num']):
    titulo = f"{r['tema']} · {nombre_nivel(r['level'])}" if r.get('tema') else r['name']
    fichas.append({
        'id': r['id'],
        'titulo': titulo,
        'grupo': grupo(r),
        'nivel': r.get('level') or '',
        'fecha': r.get('fecha') or '',
        'fotos': [{'n': p['n'], 'texto': p['text'], 'estados': estados(p['text'])} for p in r['photos']],
    })

grupos = sorted({f['grupo'] for f in fichas}, key=orden)
out = {
    'fuente': 'epal-fichas (láminas EPAL-CRL-RGF-PAT-002)',
    'estados': {
        'hum': 'Humedad y filtraciones', 'det': 'Fisuras y deterioro', 'des': 'Desmontes y demoliciones',
        'ref': 'Reforzamiento estructural', 'ori': 'Elementos originales', 'obr': 'Obra y protecciones provisionales',
    },
    'grupos': [{'id': g, 'nombre': nombre_nivel(g)} for g in grupos],
    'fichas': fichas,
}
os.makedirs(os.path.join(root, 'fichas'), exist_ok=True)
json.dump(out, open(os.path.join(root, 'fichas', 'fichas.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# Plantas clave
planos = {'fuente': out['fuente'], 'niveles': {}}
os.makedirs(os.path.join(root, 'planos'), exist_ok=True)
for lv, m in M.items():
    x0, y0, x1, y1 = m['key']
    kw, kh = x1 - x0, y1 - y0
    esp = []
    for r in D:
        if r.get('level') != lv or not r.get('loc'):
            continue
        a, b, c, d = r['loc']
        esp.append({'ficha': r['id'], 'nombre': r['name'], 'fotos': len(r['photos']),
                    'caja': [round((a - x0) / kw * 100, 2), round((b - y0) / kh * 100, 2), round((c - a) / kw * 100, 2), round((d - b) / kh * 100, 2)]})
    img = os.path.basename(m['img'])
    shutil.copyfile(os.path.join(src, m['img']), os.path.join(root, 'planos', img))
    planos['niveles'][lv] = {'img': f'/proyectos/pedroa/planos/{img}', 'aspecto': round(kw / kh, 4), 'espacios': esp}
json.dump(planos, open(os.path.join(root, 'planos', 'planos.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

print(f"{len(fichas)} fichas, {sum(len(f['fotos']) for f in fichas)} fotos, {len(grupos)} grupos, {len(planos['niveles'])} plantas")
