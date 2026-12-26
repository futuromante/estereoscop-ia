#!/usr/bin/env python3
# Construye datos/lugares/indice-geonames.json desde cities15000.txt (GeoNames, CC BY 4.0).
#
# Copia actualizada de /workspace/lugares-fuentes/indice/construir-indice.py para el
# esquema "lugares-indice/2": agrega el geonameid como 8.ª columna de cada fila.
#
# Uso:
#   python3 herramientas/construir-indice-lugares.py cities15000.txt salida.json [admin1CodesASCII.txt] [--fecha-archivo AAAA-MM-DD]
#
# - admin1CodesASCII.txt es opcional: si no se indica, se busca junto al archivo
#   fuente y luego en el directorio actual (así el script corre desde cualquier
#   directorio).
# - --fecha-archivo es opcional: por defecto se toma la fecha interna de
#   cities15000.zip si está junto al archivo fuente, y si no, el mtime del
#   archivo fuente. Sirve para fijar explícitamente la fecha del archivo
#   descargado de GeoNames cuando el mtime no es confiable.
#
# Filas de salida (ordenadas por población descendente):
#   [nombre, otros_nombres, pais, region, lat, lon, poblacion, geonameid]
import argparse
import datetime
import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path


def resolvers(ruta):
    ruta = Path(ruta)
    if ruta.exists():
        return ruta
    sys.exit('No se encontró el archivo ' + str(ruta))


def resolver_admin1(fuente, dado):
    if dado:
        return resolvers(dado)
    for candidato in (fuente.parent / 'admin1CodesASCII.txt', Path.cwd() / 'admin1CodesASCII.txt'):
        if candidato.exists():
            return candidato
    sys.exit('No se encontró admin1CodesASCII.txt: pasarlo como tercer argumento, '
             'dejarlo junto al archivo fuente o en el directorio actual.')


def fecha_interna_zip(txt):
    """Fecha interna de cities15000.zip si está junto al archivo fuente."""
    zzip = txt.with_name(txt.stem + '.zip')
    if not zzip.exists():
        return None
    with zipfile.ZipFile(zzip) as z:
        for info in z.infolist():
            if Path(info.filename).name == txt.name:
                return datetime.date(*info.date_time[:3]).isoformat()
    return None


def main():
    parser = argparse.ArgumentParser(
        description='Construye el índice local de lugares (lugares-indice/2) desde cities15000.txt.')
    parser.add_argument('fuente', help='ruta de cities15000.txt')
    parser.add_argument('salida', help='ruta del JSON de salida')
    parser.add_argument('admin1', nargs='?',
                        help='ruta de admin1CodesASCII.txt (opcional: junto al fuente o al cwd)')
    parser.add_argument('--fecha-archivo', dest='fecha_archivo', metavar='AAAA-MM-DD',
                        help='fecha del archivo de GeoNames (opcional: zip interno o mtime del fuente)')
    args = parser.parse_args()

    fuente = resolvers(args.fuente)
    admin1 = resolver_admin1(fuente, args.admin1)

    fecha = args.fecha_archivo or fecha_interna_zip(fuente) \
        or datetime.date.fromtimestamp(fuente.stat().st_mtime).isoformat()

    adm = {}
    for l in open(admin1, encoding='utf8'):
        p = l.rstrip('\n').split('\t')
        if len(p) >= 2:
            adm[p[0]] = p[1]

    def norm(s):
        s = unicodedata.normalize('NFD', s.lower())
        return ''.join(c for c in s if unicodedata.category(c) != 'Mn')

    latin = re.compile(r"^[A-Za-zÀ-ɏ' .\-]+$")

    filas = []
    for l in open(fuente, encoding='utf8'):
        p = l.rstrip('\n').split('\t')
        nombre, ascii_, alts = p[1], p[2], p[3]
        lat, lon, cc, a1, pob = float(p[4]), float(p[5]), p[8], p[10], int(p[14] or 0)
        geonameid = int(p[0])
        if geonameid <= 0:
            sys.exit('geonameid inválido en ' + str(fuente) + ': ' + p[0])
        vistos = {norm(nombre), norm(ascii_)}
        extra = []
        if pob >= 1000000 and alts:
            for a in alts.split(','):
                if not latin.match(a) or len(a) < 4 or a.isupper():
                    continue
                n = norm(a)
                if n in vistos:
                    continue
                vistos.add(n)
                extra.append(a)
        region = adm.get(cc + '.' + a1, '')
        filas.append([nombre, '|'.join(extra), cc, region, round(lat, 4), round(lon, 4), pob, geonameid])

    filas.sort(key=lambda f: -f[6])

    doc = {
        "esquema": "lugares-indice/2",
        "fuente": {"nombre": "GeoNames", "archivo": "cities15000 (ciudades de más de 15.000 habitantes) y admin1CodesASCII", "url": "https://download.geonames.org/export/dump/", "fecha_descarga": "2026-12-14", "fecha_archivo": fecha},
        "licencia": {"spdx": "CC-BY-4.0", "url": "https://creativecommons.org/licenses/by/4.0/", "atribucion": "GeoNames (geonames.org), CC BY 4.0", "pagina": "https://www.geonames.org/export/"},
        "campos": ["nombre", "otros_nombres", "pais", "region", "lat", "lon", "poblacion", "geonameid"],
        "lugares": filas,
    }
    with open(args.salida, 'w', encoding='utf8') as destino:
        json.dump(doc, destino, ensure_ascii=False, separators=(',', ':'))
    print(f"{len(filas)} lugares, fecha_archivo {fecha} -> {args.salida}")


if __name__ == '__main__':
    main()
