# NIÚMI · Datos USDA Foundation Foods offline

## Versión de semilla

- Conjunto de origen: USDA FoodData Central, Foundation Foods.
- Corte de la descarga oficial disponible: octubre de 2026.
- Licencia: CC0 1.0 Universal (dominio público).
- Registros incluidos y cotejados contra el CSV oficial v2: 8.
- Base de cantidad: 100 g de porción comestible.
- Sin API, conexión ni clave de pago durante el uso.

## Registros curados

| FDC ID | Alimento y estado | kcal | Proteína (g) | Carbohidratos (g) | Grasa (g) |
|---|---|---:|---:|---:|---:|
| 2710824 | Aguacate Hass, pulpa pelada cruda | 206.0493 | 1.8125 | 8.3235 | 20.31 |
| 2646170 | Pechuga de pollo cruda, sin piel ni hueso | 112.20227 | 22.525 | 0 | 1.934 |
| 2647442 | Queso fresco sólido (referencia USDA) | 297.608 | 18.8848 | 2.9572 | 23.36 |
| 2747662 | Chile poblano sin semillas, crudo | 27.9906 | 1.425625 | 5.143175 | 0.1906 |\n| 2710835 | Harina de maíz para masa (masa harina) | 366.03011 | 7.5625 | 76.6895 | 4.34 |\n| 2710834 | Mango Ataulfo, pulpa cruda | 70.638801 | 0.6875 | 17.3962 | 0.6813 |\n| 2710826 | Granos de maíz dulce amarillo y blanco, crudos | 72.85765625 | 2.789375 | 14.689625 | 1.626 |\n| 2710817 | Plátano macho maduro, crudo | 122.789661 | 1.15625 | 30.95215 | 0.8933 |

Los valores no reportados permanecen vacíos. No se derivan nutrientes cuando la fuente no los aporta. Las calorías conservan la base energética USDA declarada por registro; cuando USDA publica ambas bases Atwater, se conserva la alternativa en metadatos y no se mezclan.

## Trazabilidad

Cada alimento conserva:
- FDC ID original.
- URL de la ficha USDA.
- Fuente y licencia.
- Release del conjunto.
- Base de 100 g.
- Estado/preparación descritos.
- Fecha de consulta y, cuando está documentada, fecha de publicación del registro.
- Base de energía cuando está identificada.

Los ocho registros fueron cotejados contra el CSV oficial USDA Foundation Foods 2026-10 v2. Se verificaron FDC ID, tipo `foundation_food`, descripción, fecha de publicación, valores nutricionales, unidades y base energética. El archivo oficial usado tuvo SHA-256 `c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a`. El estado persistido es `bulk-verified`; las dos bases energéticas publicadas para queso fresco, masa harina, mango Ataulfo, maíz dulce y plátano macho se conservan por separado, con una base primaria explícita.

## Límites importantes

- Aguacate Hass no representa todas las variedades ni preparaciones.
- Pechuga cruda no sustituye pollo cocido.
- Queso fresco sólido de USDA no debe asumirse idéntico a quesillo/Oaxaca ni a todas las marcas mexicanas.
- Chile poblano se refiere a la parte sin semillas y cruda.
- La información genérica no sustituye una etiqueta comercial.
- Los datos de composición varían naturalmente por origen, lote y preparación.

## Referencias oficiales y fichas de datos

- Descargas USDA FoodData Central: https://fdc.nal.usda.gov/download-datasets/
- Licencia CC0 y guía de API: https://fdc.nal.usda.gov/api-guide/
- Documentación de Foundation Foods: https://fdc.nal.usda.gov/Foundation_Foods_Documentation/
- FDC 2710824: https://fdc.nal.usda.gov/food-details/2710824/nutrients
- FDC 2646170: https://fdc.nal.usda.gov/food-details/2646170/nutrients
- FDC 2647442: https://fdc.nal.usda.gov/food-details/2647442/nutrients
- FDC 2747662: https://fdc.nal.usda.gov/food-details/2747662/nutrients\n- FDC 2710835: https://fdc.nal.usda.gov/food-details/2710835/nutrients\n- FDC 2710834: https://fdc.nal.usda.gov/food-details/2710834/nutrients\n- FDC 2710826: https://fdc.nal.usda.gov/food-details/2710826/nutrients\n- FDC 2710817: https://fdc.nal.usda.gov/food-details/2710817/nutrients

## Próxima validación

Importar el CSV oficial de octubre de 2026, regenerar la selección mediante FDC IDs y comparar cada nutriente contra esta semilla. No se ampliará el conjunto hasta tener esa validación reproducible. La fecha de publicación de FDC 2647442 se registra como 2023-10-26; las fechas de publicación no equivalen a la fecha de consulta ni al release del dataset.
