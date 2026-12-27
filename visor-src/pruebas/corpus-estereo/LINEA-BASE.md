# Línea de base del corte automático (fase A)

Medida con `evaluar-corpus.mjs`, que importa el `cortarTarjeta` real del repo y acepta si la confianza es mayor o igual que 0,35. Sin red. Cada imagen del corpus se evalúa a su resolución guardada (ancho 560 px). El detalle por caso está en `linea-base.json`.

## Matriz de confusión (positivo = aceptar)

| Conjunto | VP | FP | FN | VN | Precisión | Recall | Exactitud | F1 |
|---|---|---|---|---|---|---|---|---|
| ajuste | 42 | 34 | 6 | 14 | 55,3 % | 87,5 % | 58,3 % | 0,677 |
| prueba | 46 | 35 | 5 | 18 | 56,8 % | 90,2 % | 61,5 % | 0,697 |
| total | 88 | 69 | 11 | 32 | 56,1 % | 88,9 % | 60,0 % | 0,688 |

## Intersección sobre unión de los recortes (solo positivos)

IoU medio de las dos vistas contra los recortes esperados, calculado aunque el caso quede por debajo del umbral.

| Conjunto | Positivos | IoU medio, todos | IoU medio, solo aceptados | IoU ≥ 0,5 | IoU ≥ 0,75 |
|---|---|---|---|---|---|
| ajuste | 48 | 0,647 | 0,663 | 40 | 10 |
| prueba | 51 | 0,661 | 0,676 | 43 | 15 |
| total | 99 | 0,655 | 0,670 | 83 | 25 |

## Dónde falla

- Falsos positivos: 37 de 42 dorsos y los 13 dorsos de estuche se aceptan; también 19 de 38 postales comunes. Fotos simples, reversos y el díptico se rechazan.
- Falsos negativos: 6 tarjetas comunes, 4 estuches y 1 de bajo contraste, con confianzas entre 0,157 y 0,345.

## Referencias del diagnóstico

| Referencia | Resolución usada | Confianza | Diagnóstico |
|---|---|---|---|
| Cincinnati | 1920×1296 | 0,5826 | 0,583 |
| Philadelphia | 1920×1267 | 0,5366 | 0,537 |
| Swan | 1920×1115 | 0,7611 | 0,761 |
| MET DP700228 | 3648×2162 (original) | 0,3479 | 0,348 en el original |
| MET DP700228 | 2400×1422 (como el visor, ancho máximo 2400) | 0,3600 | 0,362 en la captura del visor |

Las tres primeras coinciden con 0,583 / 0,537 / 0,761 dentro del redondeo a tres decimales. La del MET depende de la resolución: en el original de 3648 px da 0,3479, por debajo del umbral, y reducida a 2400 px como hace el visor da 0,3600, por encima, cerca del 36,2 % de la captura. La diferencia que queda (0,3600 contra 0,362) se explica porque el navegador y sharp no reescalan igual.
