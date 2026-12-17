# Importar y validar USDA Foundation Foods sin conexión en NIÚMI

Este flujo coteja la semilla actual con los CSV oficiales, sin API, claves, dependencias externas ni llamadas de red durante la ejecución.

## Preparar los archivos oficiales

1. Descarga Foundation Foods desde https://fdc.nal.usda.gov/download-datasets/.
2. Selecciona el CSV Foundation Foods de octubre de 2026 (versión v2, corregida el 19/11/2026).
3. Descomprime el archivo y ubica `food.csv`, `food_nutrient.csv`, `nutrient.csv` y `food_portion.csv`.
4. Conserva el nombre y fecha exactos de la descarga. La semilla de NIÚMI está fijada al release `2026-10`.

## Ejecutar

Desde la raíz del repositorio, con Node.js 22:

```bash
node scripts/import-usda-foundation.mjs --dir "/ruta/a/FoundationFoods" --out "./usda-foundation-verified.json"
```

El script compara exclusivamente los FDC IDs ya incluidos en `usda-foundation-foods.mjs`. No importa alimentos adicionales ni modifica la semilla.

## Reglas de integridad

- Requiere una sola fila de `food.csv` por FDC ID y que `data_type` sea `foundation_food` (el CSV oficial usa singular).\n- Compara la descripción oficial y `publication_date` con la descripción y fecha declaradas en la semilla; discrepancias de identidad o fecha bloquean la exportación.
- Usa IDs oficiales: proteína 1003, grasa 1004, carbohidratos 1005, fibra 1079 y sodio 1093.
- Distingue los IDs de energía: 2047 (Atwater general factors), 2048 (Atwater specific factors) y 1008 (energía histórica). En Foundation Foods actual valida 2047 o 2048 según la base declarada en la semilla; 1008 solo se acepta si el registro está identificado expresamente como histórico.
- Comprueba unidades: g para macronutrientes/fibra, mg para sodio y kcal para energía.
- La semilla declara la base primaria (2047 o 2048) por alimento. Si USDA también publica la otra base, debe declararse como `energyAlternatives`; el validador coteja y conserva ambas cifras. No promedia muestras ni selecciona una arbitrariamente.
- Los nutrientes ausentes permanecen `null`; nunca se convierten a cero.
- Conserva `data_points`, `min`, `max`, `median`, `standard_error`, `derivation_id`, años de adquisición, `footnote` y `loq` cuando el CSV los proporcione. No calcula estadísticas faltantes ni combina muestras. Comprueba que los rangos mínimo/máximo sean coherentes y que el error estándar no sea negativo.
- Conserva el campo `loq` (límite de cuantificación). Si USDA registra cantidad cero con un LOQ positivo, marca el dato como debajo del límite y bloquea la coincidencia para evitar tratarlo como cero exacto.
- Compara con tolerancias explícitas para diferencias de redondeo. Una discrepancia impide la exportación.
- El CSV oficial debe corresponder exactamente al release `2026-10` fijado en la semilla. Una versión distinta detiene la validación.
- Lee `food_portion.csv` y conserva cada medida por FDC ID sin fusionar filas. Solo `gram_weight` numérico y positivo se marca como convertible; pesos ausentes o inválidos quedan como no convertibles. `amount`, unidad, descripción, modificador, número de observaciones y nota se conservan como metadatos.
- No deduce gramos a partir de tazas, piezas, cucharadas, descripciones ni unidades de medida. Tampoco convierte volumen a masa.
- La exportación JSON solo se escribe si todos los alimentos esperados coinciden. El informe de validación y cada alimento exportado incluyen `verificationStatus: "bulk-verified"`, el método `official-bulk-csv-reconciliation` y el release exacto cotejado. El export conserva también cualquier segunda base de energía USDA expresamente declarada. Si hay discrepancias, el informe queda `review-required` y no se genera exportación.

## Estado de verificación persistente\n\nLa descarga oficial usada para la auditoría de ocho registros tuvo SHA-256 `c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a`.\n\n`source-linked-unreconciled` significa que el registro tiene FDC ID y enlace de fuente, pero todavía no ha pasado por el CSV oficial. `bulk-verified` solo se emite en un informe/exportación creado por este validador cuando todos los alimentos esperados coinciden, el release es exacto y no existen discrepancias. Este estado describe la reconciliación con el archivo; no significa que los valores sean idénticos en todas las muestras ni que la composición de cualquier producto comercial sea igual.\n\n## Alcance y limitación

Foundation Foods incluye datos de muestras individuales y variabilidad natural. El informe conserva los metadatos analíticos publicados por USDA para que NIÚMI pueda distinguir una cantidad reportada de su dispersión y método de derivación. USDA explica que algunos valores cero pueden representar límites de cuantificación (LOQ), no ausencia exacta del nutriente. El validador detiene la exportación ante filas duplicadas o valores debajo del LOQ en vez de promediar o asumir una cifra exacta.

El archivo oficial no se descarga ni se procesa durante el uso de NIÚMI. El comando local requiere también `food_portion.csv` para adjuntar las medidas documentadas al informe. La validación se realiza localmente al ejecutar este comando.

## Licencia y referencias

USDA FoodData Central distribuye sus datos bajo CC0 1.0 Universal. Mantén la atribución a USDA y los FDC IDs al redistribuir el subconjunto.

- Descargas oficiales: https://fdc.nal.usda.gov/download-datasets/
- Documentación Foundation Foods: https://fdc.nal.usda.gov/Foundation_Foods_Documentation/
- Guía de licencia/API: https://fdc.nal.usda.gov/api-guide/
