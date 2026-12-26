#!/usr/bin/env python3
"""Genera CREDITOS.md a partir de visor/catalogo/catalogo.json (libre) y visor/catalogo/catalogo-nc.json (no comercial).
No inventa datos. Uso (desde visor-src/):
  python3 herramientas/generar_creditos.py [--libre RUTA] [--nc RUTA] [--salida RUTA]
  python3 herramientas/generar_creditos.py --clasificar "CC BY-NC-SA 4.0"   # imprime libre / no_comercial / excluida
"""
import argparse, json, re, sys, unicodedata
from pathlib import Path

# Raíz del repositorio futuromante/estereoscop-ia (visor-src/herramientas/ → dos niveles arriba).
RAIZ = Path(__file__).resolve().parents[2]

def _norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn').upper()

def es_nd(n):
    n = _norm(n)
    return bool(re.search(r'(^|[^A-Z])ND([^A-Z]|$)', n)) or 'NODERIV' in n

def es_nc(n):
    n = _norm(n)
    return bool(re.search(r'(^|[^A-Z])NC([^A-Z]|$)', n)) or 'NONCOMMERCIAL' in n or 'NO COMERCIAL' in n

def clasificar_licencia(nombre):
    """Misma regla que visor-src/src/licencias.ts: ND nunca entra; NC va al catálogo no comercial; el resto libre reconocido."""
    if not nombre or not nombre.strip() or es_nd(nombre):
        return 'excluida'
    n = _norm(nombre)
    if es_nc(nombre):
        return 'no_comercial' if re.search(r'\bCC\b', n) else 'excluida'
    libres = [r'\bCC0\b', r'DOMINIO PUBLICO', r'PUBLIC DOMAIN', r'\bPDM\b', r'\bCC[ -]?BY\b']
    return 'libre' if any(re.search(r, n) for r in libres) else 'excluida'

def etiqueta_no_comercial(nombre):
    return f'No comercial · {nombre.strip()}' if clasificar_licencia(nombre) == 'no_comercial' else ''

def lineas_campo(etiqueta, valor):
    if valor is None or valor == '' or valor == []:
        return [f'**{etiqueta}:** no declarado']
    if isinstance(valor, list):
        out = [f'**{etiqueta}:**']
        out.extend(f'- {v}' for v in valor)
        return out
    return [f'**{etiqueta}:** {valor}']

def seccion(objetos, numero0):
    lineas = []
    for i, o in enumerate(objetos, numero0):
        a, lic = o['atribucion'], o['licencia']
        lineas.append(f"## {i}. {o['titulo']}")
        lineas.append('')
        etiqueta = etiqueta_no_comercial(lic['nombre'])
        if etiqueta:
            lineas.append(f'**Uso:** {etiqueta}')
            lineas.append('')
        lineas.append(f"**Licencia:** {lic['nombre']}")
        pu = o.get('puntero')
        if pu:
            lineas.append('')
            lineas.append(f"**Origen (solo desde la fuente, sin copia propia):** {pu.get('url_origen', 'no declarado')}")
            lineas.append('')
            lineas.append(f"**Fuente:** {pu.get('adaptador', 'no declarado')} · id {pu.get('id_en_fuente', 'no declarado')} · licencia SPDX {pu.get('licencia_spdx', 'no declarado')}")
        decl = (o.get('copia_visor') or {}).get('licencia_declarada')
        if decl:
            lineas.append('')
            lineas.append(f'**Licencia de la copia reducida:** {decl}')
        urls = lic.get('urls')
        lineas.append('')
        if urls:
            lineas.append('**URL de la licencia:**')
            for u in urls:
                lineas.append(f'- {u}')
        else:
            lineas.append('**URL de la licencia:** no declarado')
        lineas.append('')
        lineas.extend(lineas_campo('Atribución', a.get('texto')))
        lineas.append('')
        lineas.extend(lineas_campo('Nota', a.get('nota')))
        lineas.append('')
        lineas.extend(lineas_campo('Avisos de marca', a.get('avisos_marca')))
        lineas.append('')
    return lineas

def generar(libre, nc):
    lineas = [
        '# Créditos', '',
        'Créditos y licencias de los objetos del visor, tomados de `visor/catalogo/catalogo.json` (catálogo libre) y de `visor/catalogo/catalogo-nc.json` (catálogo no comercial).',
        'Nada de lo que sigue se completa a ojo: si un dato no consta, figura como «no declarado».',
        'Reglas: las licencias ND nunca entran; en el catálogo libre una derivada SA conserva la licencia original y la copia reducida se declara con esa licencia; las piezas no comerciales se muestran solo desde la fuente (punteros), nunca como copia propia.', '',
        '# Catálogo libre', '',
        'CC0, dominio público, CC BY y CC BY-SA.', '',
    ]
    lineas += seccion(libre['objetos'], 1)
    lineas += ['# Catálogo no comercial', '',
               'Punteros a piezas con licencia NC (CC BY-NC, CC BY-NC-SA): el visor las baja en vivo de la fuente y no guarda copia. Llevan la etiqueta «No comercial · CC BY-NC(-SA)» y se pueden ocultar.', '']
    if nc['objetos']:
        lineas += seccion(nc['objetos'], len(libre['objetos']) + 1)
    else:
        lineas += ['Sin piezas por ahora.', '']
    lineas += ['---', '',
               f"Generado desde `visor/catalogo/catalogo.json` (versión {libre.get('version', 'no declarada')}) y `visor/catalogo/catalogo-nc.json` (versión {nc.get('version', 'no declarada')}) con `visor-src/herramientas/generar_creditos.py`.", '']
    return '\n'.join(lineas)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--libre', default=str(RAIZ / 'visor' / 'catalogo' / 'catalogo.json'))
    ap.add_argument('--nc', default=str(RAIZ / 'visor' / 'catalogo' / 'catalogo-nc.json'))
    ap.add_argument('--salida', default=str(RAIZ / 'visor-src' / 'CREDITOS.md'))
    ap.add_argument('--clasificar')
    a = ap.parse_args()
    if a.clasificar is not None:
        print(clasificar_licencia(a.clasificar)); return
    libre = json.loads(Path(a.libre).read_text(encoding='utf-8'))
    ncp = Path(a.nc)
    nc = json.loads(ncp.read_text(encoding='utf-8')) if ncp.exists() else {'version': 'sin archivo', 'objetos': []}
    Path(a.salida).write_text(generar(libre, nc), encoding='utf-8')
    print(f'escrito {a.salida} ({len(libre["objetos"])} libres, {len(nc["objetos"])} no comerciales)')

if __name__ == '__main__':
    main()
