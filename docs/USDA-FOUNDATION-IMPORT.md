# Importar y validar USDA Foundation Foods sin conexión en NIÚMI

Este flujo permite cotejar la semilla actual con los CSV oficiales, sin API, claves, dependencias externas ni llamadas de red durante la ejecución.

## Preparar los archivos oficiales

1. Descarga Foundation Foods desde https://fdc.nal.usda.gov/download-datasets/.
2. Descomprime el archivo oficial de la versión que quieres auditar.
3. Ubica estos archivos dentro de la carpeta extraída: `food.csv`, `food_nutrient.csv` y `nutrient.csv`.
4. Conserva el nombre/fecha de la versión descargada. El release esperado por la semilla actual es `2026-10`.

## Ejecutar

Desde la raíz del repositorio, con Node.js 22:

```bash
node scripts/import-usda-foundation.mjs --dir "/ruta/a/FoundationFoods" --out "./usda-foundation-verified.json"
```

El script compara exclusivamente los FDC IDs ya incluidos en `usda-foundation-foods.mjs`. No importa alimentos adicionales ni modifica la semilla.

## Reglas de integridad

- Requiere una sola fila de `food.csv` por FDC ID y que `data_type` sea Foundation Foods.
- Usa IDs oficiales de nutrientes: proteína 1003, grasa 1004, carbohidratos 1005, fibra 1079 y sodio 1093. Para energía distingue 2047 (Atwater general factors), 2048 (Atwater specific factors) y 1008 (energía histórica). En Foundation Foods actual se valida 2047 o 2048 según la base declarada; 1008 solo se acepta si el registro está identificado expresamente como histórico.
- Comprueba unidades: g para macronutrientes/fibra, mg para sodio y kcal para energía.
- Si aparecen ambas bases de energía o más de una fila para el mismo alimento/nutriente, marca el registro como ambiguo. No promedia muestras ni selecciona una arbitrariamente.
- Los nutrientes ausentes permanecen `null`; nunca se convierten a cero.\n- Conserva el campo `loq` (límite de cuantificación). Si USDA registra cantidad cero con un LOQ positivo, el validador marca el dato como debajo del límite y bloquea la coincidencia para evitar tratarlo como cero exacto.
- Compara con tolerancias explícitas para diferencias de redondeo. Una discrepancia impide la exportación.
- La exportación JSON solo se escribe si todos los alimentos esperados coinciden.
- El CSV oficial debe corresponder exactamente al release `2026-10` fijado en la semilla. Una versión distinta detiene la validación. La fecha de publicación individual se conserva desde `food.csv`.

## Alcance y limitación

Foundation Foods puede incluir datos de muestras y variabilidad natural. USDA explica que ciertos valores cero pueden representar límites de cuantificación (LOQ), no ausencia exacta del nutriente. Este validador adopta deliberadamente una política estricta: si encuentra más de una fila para el mismo nutriente y FDC ID, detiene la exportación y exige revisión de la estructura/dataset, en lugar de calcular promedios no documentados. No sustituye la revisión de la documentación oficial del release.

## Licencia y referencias

USDA FoodData Central distribuye los datos bajo CC0 1.0 Universal. Mantén la atribución a USDA y los FDC IDs al redistribuir el subconjunto.
- Descargas: https://fdc.nal.usda.gov/download-datasets/
- Documentación Foundation Foods: https://fdc.nal.usda.gov/Foundation_Foods_Documentation/
- Licencia/API: https://fdc.nal.usda.gov/api-guide/
