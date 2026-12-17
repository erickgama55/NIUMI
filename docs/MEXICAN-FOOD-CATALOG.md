# NIÚMI · Catálogo mexicano offline

## Alcance de la versión 1.2.0

`mexican-food-catalog.mjs` es un índice local de nombres, alias y categorías de alimentos comunes en México. Funciona sin red y no incorpora valores de energía ni macronutrientes.

Al copiar un alimento al catálogo personal:
- Se crea un registro nuevo; no se modifica otro registro.
- Porción, energía, proteína, carbohidratos, grasas, fibra, sodio y fuente quedan vacíos.
- El registro no debe utilizarse para cálculos hasta que el usuario capture una porción y datos nutricionales verificables.
- El origen del nombre se conserva como `catalogOrigin` y la versión del índice como `catalogVersion`.

## Identidad de alimentos\n\nQueso fresco y quesillo/queso Oaxaca se mantienen como entradas distintas. El nombre regional «quesillo» no se usa como alias de queso fresco. Ambas entradas son solo nombres y categorías; no contienen valores nutricionales.\n\n## Nuevas entradas con fuente nutricional disponible\n\nSe añadieron harina de maíz para masa (masa harina), granos de maíz dulce, mango Ataulfo y plátano macho maduro. Sus valores nutricionales se mantienen en la semilla USDA Foundation Foods y se vinculan por FDC ID; el índice mexicano solo resuelve nombres y alias. No se deben confundir la masa harina seca con la masa fresca ni los granos de elote con el elote entero.\n\n## Política de fuentes

No se copian tablas nutricionales mexicanas protegidas o con restricciones de redistribución. El portal LATINFOODS/MEXFOODS recomienda divulgación no comercial, prohíbe la reproducción total o parcial y solicita contacto para usos comerciales. Por ello, NIÚMI no reproduce sus registros ni extrae valores de sus tablas en este índice.

Para una futura capa de nutrientes genéricos se priorizará USDA FoodData Central, cuyos datos se publican bajo CC0 1.0 (dominio público), conservando el identificador de alimento, versión y atribución solicitada por USDA. Los productos comerciales mexicanos deberán venir de etiquetas capturadas/importadas por el usuario o de una fuente con permiso de reutilización claramente documentado.

## Próxima curación de datos

Cada registro nutricional integrado deberá incluir:
- Identificador estable de la fuente y del alimento.
- Nombre original, descripción y estado/preparación.
- Porción base y unidad inequívocas.
- Nutrientes disponibles sin convertir ausencias en cero.
- Fecha de extracción/consulta y versión del conjunto de datos.
- Licencia y atribución.
- Pruebas para asegurar que no se mezclen alimentos crudos/cocidos ni porciones masa/volumen.

Hasta completar esa curación, el índice es un buscador de alimentos y no una base de cálculo nutricional.

## Referencias

- USDA FoodData Central: https://fdc.nal.usda.gov/ — licencia CC0 1.0 y recomendación de atribución.
- USDA API Guide: https://fdc.nal.usda.gov/api-guide/
- Portal LATINFOODS/MEXFOODS: https://www.latinfoodsportal.net/paises/main.php?sg2=mx&sg3=mex — condiciones de divulgación y reproducción consultadas el 16 de diciembre de 2026.
