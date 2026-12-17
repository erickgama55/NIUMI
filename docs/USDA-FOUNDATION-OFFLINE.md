# NIÚMI · Datos USDA Foundation Foods offline

## Versión de semilla

- Conjunto de origen: USDA FoodData Central, Foundation Foods.
- Corte de la descarga oficial disponible: octubre de 2026.
- Licencia: CC0 1.0 Universal (dominio público).
- Registros incluidos en esta primera curación: 4.
- Base de cantidad: 100 g de porción comestible.
- Sin API, conexión ni clave de pago durante el uso.

## Registros curados

| FDC ID | Alimento y estado | kcal | Proteína (g) | Carbohidratos (g) | Grasa (g) |
|---|---|---:|---:|---:|---:|
| 2710824 | Aguacate Hass, pulpa pelada cruda | 206 | 1.81 | 8.32 | 20.3 |
| 2646170 | Pechuga de pollo cruda, sin piel ni hueso | 112.20227 | 22.525 | 0 | 1.934 |
| 2647442 | Queso fresco sólido (referencia USDA) | 298 | 18.9 | 3 | 23.4 |
| 2747662 | Chile poblano sin semillas, crudo | 28 | 1.425625 | 5.143175 | 0.1906 |

Los valores no reportados permanecen vacíos. No se derivan fibra, sodio ni micronutrientes cuando la fuente no los aporta. Las calorías conservan la energía reportada por USDA; no se recalculan mediante 4/4/9.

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

La identidad, el nombre descriptivo, los FDC IDs y las fechas de publicación se contrastaron con páginas que exponen los registros USDA; los enlaces persistentes apuntan a las fichas oficiales para auditoría. Sin embargo, los valores de esta semilla todavía no han sido cotejados de forma reproducible contra el CSV oficial descargado. Por eso, cada registro se etiqueta `source-linked-unreconciled`: tiene una fuente y un FDC ID enlazados, pero no debe confundirse con una validación por archivo masivo. El campo `verificationStatus` cambiará a `bulk-verified` únicamente después de que el validador local exporte un informe `matched` desde el release oficial exacto. No ampliar nutrientes ni marcar como verificado antes de ese paso.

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
- FDC 2747662: https://fdc.nal.usda.gov/food-details/2747662/nutrients

## Próxima validación

Importar el CSV oficial de octubre de 2026, regenerar la selección mediante FDC IDs y comparar cada nutriente contra esta semilla. No se ampliará el conjunto hasta tener esa validación reproducible. La fecha de publicación de FDC 2647442 se registra como 2023-10-26; las fechas de publicación no equivalen a la fecha de consulta ni al release del dataset.
