# Fichas de calificación de lesiones del Pedro A. López (hojas F0xx de EPAL-CRL-PLA-PTG-001, Revit)
# → datos para el visor 3D: piso, código de lesión, descripción, causa, espacios afectados y fotos,
#   cada foto ubicada donde se tomó.
#
# Cada hoja trae una planta clave con los números de los espacios y las marcas F01…F06 de sus fotos.
# Los números de espacio coinciden con los IfcSpace del IFC (centros en <ifc>.espacios.json, que
# genera pedroa_fotos3d.py): con ellos se ajusta, hoja por hoja, una afín planta clave → modelo y
# cada marca queda en coordenadas del modelo 3D.
#
# Entrada: el PDF de las hojas exportado desde Revit (PDF Export, todas las hojas, un solo archivo).
# Salida:
#   public/proyectos/pedroa/modelo3d/lesiones.json        (textos y ubicaciones; va en el repositorio)
#   <carpeta_fotos>/F060_1.webp y sm/F060_1.webp           (fotos; van al despliegue de epal-fichas)
#
# Uso:
#   python scripts/proyectos/pedroa_lesiones.py <hojas.pdf> <carpeta_fotos> <ifc.espacios.json> [modelo.json] [salida.json]
import io, json, os, re, sys
from collections import Counter
import numpy as np
import fitz  # PyMuPDF
from PIL import Image

PDF, FOTOS, ESPACIOS = sys.argv[1], sys.argv[2], sys.argv[3]
MODELO = sys.argv[4] if len(sys.argv) > 4 else 'public/proyectos/pedroa/modelo3d/modelo.json'
SALIDA = sys.argv[5] if len(sys.argv) > 5 else 'public/proyectos/pedroa/modelo3d/lesiones.json'
# Mismo tamaño que las fotos del registro en epal-fichas (~1000 px, ~30 KB cada una)
GRANDE, PEQUENA = 1000, 360

def clave_espacio(t):
    return re.sub(r'[^A-Z0-9]', '', (t or '').upper())

def piso_de(nivel):
    n = (nivel or '').upper()
    if 'FACHADA' in n:  # las fotos de fachada se marcan sobre la planta del piso 1
        return 'P1'
    if 'SÓTANO' in n or 'SOTANO' in n:
        return 'SOTANO'
    if 'CUBIERTA' in n or 'TERRAZA' in n:
        return 'P6'
    m = re.search(r'PISO\s*0?(\d)', n)
    return f'P{m.group(1)}' if m else ''

def limpio(t):
    return re.sub(r'\s+', ' ', (t or '').replace('­', '')).strip()

def frase(t):
    t = limpio(t)
    return t[:1].upper() + t[1:].lower() if t.isupper() else t

def guardar(img, ruta, lado):
    im = img.copy()
    im.thumbnail((lado, lado), Image.LANCZOS)
    im.save(ruta, 'WEBP', quality=72, method=6)

espacios = {clave_espacio(k): v for k, v in json.load(open(ESPACIOS, encoding='utf-8')).items()}
modelo = json.load(open(MODELO, encoding='utf-8'))
cota = {n['piso']: n['cota'] for n in modelo['niveles'] if re.search('ARQUITECT', n['nombre'], re.I)}

os.makedirs(os.path.join(FOTOS, 'sm'), exist_ok=True)
doc = fitz.open(PDF)
fichas = []
sin_ubicar = []
for pagina in doc:
    W, H = pagina.rect.width, pagina.rect.height
    texto = pagina.get_text()
    if not re.search(r'C[OÓ]DIGO DE LESI', texto, re.I):
        continue
    bloques = [b for b in pagina.get_text('blocks') if b[6] == 0]
    palabras = pagina.get_text('words')  # x0, y0, x1, y1, palabra, bloque, línea, n

    # Bloque de valor debajo de un rótulo (DESCRIPCIÓN DE LA LESIÓN, POSIBLE CAUSA, ESPACIOS AFECTADOS)
    def bajo(rotulo):
        r = [b for b in bloques if re.match(rotulo, limpio(b[4]), re.I)]
        if not r:
            return ''
        x0, y0, x1, y1 = r[0][:4]
        cand = [b for b in bloques if b[1] >= y1 - 1 and abs(b[0] - x0) < 12 and b is not r[0]]
        cand.sort(key=lambda b: b[1])
        return limpio(cand[0][4]) if cand else ''

    # Encabezado: NIVEL, COMPONENTE, LESIÓN y CÓDIGO, de izquierda a derecha, bajo la fila de rótulos
    rot = [w for w in palabras if re.match(r'C[OÓ]DIGO', w[4], re.I) and w[1] < H * 0.1]
    fila = rot[0][3] if rot else H * 0.05
    lineas = {}
    for w in palabras:
        if fila < w[1] < fila + H * 0.035 and w[0] > W * 0.42:
            lineas.setdefault((w[5], w[6]), []).append(w)
    # Columnas por solape horizontal; dentro de cada una, las líneas de arriba abajo
    cols = []  # [x0, x1, [(y, texto)]]
    for ws in sorted(lineas.values(), key=lambda ws: min(w[0] for w in ws)):
        x0 = min(w[0] for w in ws); x1 = max(w[2] for w in ws); y = min(w[1] for w in ws)
        t = ' '.join(w[4] for w in sorted(ws, key=lambda w: w[0]))
        c = next((c for c in cols if x0 < c[1] + 8 and x1 > c[0] - 8), None)
        if c:
            c[0], c[1] = min(c[0], x0), max(c[1], x1); c[2].append((y, t))
        else:
            cols.append([x0, x1, [(y, t)]])
    cols.sort(key=lambda c: c[0])
    vals = [limpio(' '.join(t for _, t in sorted(c[2]))) for c in cols] + ['', '', '', '']
    vals = [re.sub(r'\s*[/-]\s*$', '', v) for v in vals]
    # Texto repetido por dos etiquetas superpuestas ("B2.1B2.1", "ACABADOS MUROS ACABADOS MUROS")
    vals = [re.sub(r'^(.+?)\s*\1$', r'\1', v) for v in vals]
    nivel, componente, lesion, codigo = vals[:4]
    ficha_m = re.findall(r'\bF\d{3}\b', texto)
    ficha = Counter(ficha_m).most_common(1)[0][0] if ficha_m else f'P{pagina.number}'
    contenido = re.search(r'\b[PS0-9A-Z]+_[A-ZÁÉÍÓÚÑ_ ]+_[A-E]\d+(?:\.\d+)?\b', texto)
    piso = piso_de(nivel)

    # Planta clave: números de espacio y marcas F01… con su posición
    caja = (W * 0.62, H * 0.12, W, H * 0.37)
    en_clave = [w for w in palabras if caja[0] < w[0] < caja[2] and caja[1] < w[1] < caja[3]]
    marcas = {int(w[4][1:]): ((w[0] + w[2]) / 2, (w[1] + w[3]) / 2) for w in en_clave if re.fullmatch(r'F\d{2}', w[4])}
    A, B = [], []
    for w in en_clave:
        k = clave_espacio(w[4])
        if re.fullmatch(r'(S\d+[A-Z]?|\d{3}[A-Z]?)', k) and k in espacios and (not piso or espacios[k]['piso'] in (piso, 'OTROS')):
            A.append([(w[0] + w[2]) / 2, (w[1] + w[3]) / 2, 1]); B.append([espacios[k]['x'], espacios[k]['y']])
    M = None
    if len(A) >= 4:
        M, *_ = np.linalg.lstsq(np.array(A), np.array(B), rcond=None)
        err = float(np.abs(np.array(A) @ M - np.array(B)).mean())
        if err > 3:  # etiquetas mal emparejadas: mejor sin ubicar que en un sitio equivocado
            M = None

    # Fotos: imágenes grandes de la mitad derecha (fuera del encabezado, la planta clave y el pie)
    fotos = []
    for info in pagina.get_image_info(xrefs=True):
        x0, y0, x1, y1 = info['bbox']
        if x1 - x0 < W * 0.08 or y1 - y0 < H * 0.08 or y1 > H * 0.9 or x0 < W * 0.3:
            continue
        fotos.append((y0, x0, x1, y1, info['xref']))
    fotos.sort(key=lambda f: (round(f[0] / (H * 0.05)), f[1]))
    salida = []
    for n, (y0, x0, x1, y1, xref) in enumerate(fotos, 1):
        ya = os.path.exists(os.path.join(FOTOS, 'sm', f'{ficha}_{n}.webp')) and os.path.exists(os.path.join(FOTOS, f'{ficha}_{n}.webp'))
        try:
            if ya:
                raise StopIteration
            img = Image.open(io.BytesIO(doc.extract_image(xref)['image'])).convert('RGB')
        except StopIteration:
            img = None
        except Exception:
            pix = pagina.get_pixmap(clip=fitz.Rect(x0, y0, x1, y1), dpi=200)
            img = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
        if img is not None:
            guardar(img, os.path.join(FOTOS, f'{ficha}_{n}.webp'), GRANDE)
            guardar(img, os.path.join(FOTOS, 'sm', f'{ficha}_{n}.webp'), PEQUENA)
        # Pie de foto: el texto que empieza bajo la imagen (sin las etiquetas F0 n)
        pie = [b for b in bloques if y1 - 2 <= b[1] < y1 + H * 0.07 and x0 - 4 <= b[0] < x1 and not re.fullmatch(r'F0\s*\d*', limpio(b[4]))]
        pie.sort(key=lambda b: (b[1], b[0]))
        t = re.sub(r'\s*F0\s*\d+\s*$', '', limpio(pie[0][4])) if pie else ''
        foto = {'n': n, 'texto': t}
        if M is not None and n in marcas:
            u, v = marcas[n]
            x, y = (np.array([u, v, 1]) @ M).tolist()
            foto.update({'x': round(x, 2), 'y': round(y, 2)})
        elif piso:
            sin_ubicar.append(f'{ficha}_{n}')
        salida.append(foto)

    fichas.append({
        'ficha': ficha, 'contenido': contenido.group(0) if contenido else '', 'fachada': 'FACHADA' in nivel.upper(),
        'nivel': frase(nivel), 'piso': piso, 'cota': cota.get(piso),
        'componente': frase(componente), 'lesion': frase(lesion), 'codigo': codigo.upper().replace(' ', ''),
        'descripcion': bajo(r'^DESCRIPCI[ÓO]N DE LA LESI'), 'causa': bajo(r'^DESCRIPCI[ÓO]N DE POSIBLE CAUSA'),
        'espacios': [e.strip() for e in re.split(r'[,;]|\sy\s', bajo(r'^ESPACIOS AFECTADOS').rstrip('.')) if e.strip() and e.strip() != '-'],
        'fotos': salida,
    })
    print(ficha, piso, codigo, componente, '|', lesion, '| fotos', len(salida), '| ubicadas', sum('x' in f for f in salida), flush=True)

json.dump({'fuente': 'Fichas de calificación EPAL-CRL-PLA-PTG-001 (Revit)', 'fichas': fichas},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('Fichas:', len(fichas), 'fotos:', sum(len(f['fotos']) for f in fichas), 'ubicadas:', sum('x' in p for f in fichas for p in f['fotos']))
print('Por piso:', dict(Counter(f['piso'] for f in fichas)))
print('Códigos:', dict(Counter(f['codigo'] for f in fichas)))
print('Sin ubicar:', len(sin_ubicar))
