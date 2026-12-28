# Todo Copias - Suite fusionada

Web app local con doce herramientas integradas:

- Presupuestos: calculadora para fotocopias, impresiones, papeles especiales y anillados, con una seccion plegable "Otros productos" (tarjetas x10 simple y doble faz, packs x4 de mini libretas A7 y A6) con precios editables con candado.
- Talonarios: numerador PDF ORIGINAL/COPIA para plantillas limpias.
- Presets de talonarios: configuraciones reutilizables para trabajos frecuentes.
- AutoFigu: generador de laminas A4 para figuritas, fotos carnet y folletos. Incluye rotacion de imagen, cantidad automatica en personalizado, hoja A4 o A3 en personalizado (en A3 entra el doble de copias; el PDF sale en 297 x 420 mm), botones independientes "Aplicar esta rotacion a todas las fotos" y "Aplicar este ajuste a todas las fotos", boton Deshacer general (tambien Ctrl+Z) que revierte paso a paso cualquier cambio (rotar, ajustar, recortar, tamanos, hoja, cantidades, modulo, agregar o quitar fotos) y opcion para ocultar marcas de corte.
- TARJETAS: matriz A4 de 10 tarjetas de 90 x 50 mm, simple o doble faz, con diseños de 95 x 55 mm, vista previa y marcas de corte solo en el frente.
- Inversor B/N Impresion: herramienta para invertir blanco y negro antes de imprimir.
- TodoPedidos: armado de pedidos para proveedores con Excel opcional, precios estimados y listas guardadas.
- TodoAutos V 1.1: generador de carteles A4 para vinilo rotulado con exportacion SVG/PNG transparente. El PNG exporta A4 a 150 DPI con metadata fisica para reducir peso.
- Auto Póster: divide una imagen en 2, 4 o 6 hojas A4 o A3 (margen de 5 mm por lado) y genera un PDF para imprimir al 100% y armar un póster.
- DNI: detecta y recorta frente y dorso del DNI desde dos fotos, una foto o escaneo con las dos caras, o un PDF con una cara por hoja, y los pone en una A4 a tamano real (85,6 x 54 mm).
- Contorno Silhouette: linea de corte con desplazamiento para hojas de stickers, lista para imprimir y cortar con Silhouette Studio.
- Vectorizar para vinilo: imagen a SVG (colores planos o imagen incrustada) con fondo quitado opcional y linea de corte cian 100% de 0,25 pt con pocos nodos y desplazamiento exterior o interior, lista para Illustrator. Tambien exporta PDF CMYK.

## Requisitos

- Node.js 20.19 o superior.
- Chrome o Edge.

## Instalacion y uso

```powershell
npm install
npm run dev
```

Luego abrir la URL local que muestre Vite, normalmente:

```text
http://127.0.0.1:5173
```

## Flujo

1. Elegir una herramienta desde Inicio (con buscador) o desde el menú lateral. El tema claro/oscuro se elige abajo en el menú.
2. Talonarios funciona en cuatro pasos:
   1. **PDF y preset**: cargar (o arrastrar) un PDF limpio sin numeración ni textos ORIGINAL/COPIA. Opcionalmente aplicar un preset guardado, o importar/exportar presets en un archivo .json.
   2. **Numeración**: rango, texto previo, prefijo, dígitos y textos de ORIGINAL/COPIA. Los errores se marcan en el campo.
   3. **Ubicar y estilo**: hacer clic en el PDF, arrastrar el marcador o moverlo con las flechas (Shift = 10 pt). Fuente, tamaño, color y alineación de cada campo.
   4. **Revisar y generar**: resumen, avisos, vista previa real, generar el PDF y guardar la configuración como preset.

Todo se procesa en el navegador. La app no sube archivos a internet ni requiere backend.

## TARJETAS

Abrir **TARJETAS** desde Inicio o la barra superior, o entrar a `/tarjetas`.

1. Elegir **Simple** o **Doble faz**.
2. Agregar uno o varios frentes (JPG, PNG, WebP o PDF) y ajustar la cantidad de cada diseño. Por defecto, cada diseño ocupa una hoja de 10 copias. Las cantidades se distribuyen en orden y continúan en hojas nuevas.
3. Seleccionar un diseño para ajustar su rotación, encuadre, zoom y posición. En un PDF se puede elegir la página; el contenido vectorial se conserva en la salida.
4. En doble faz, asignar un dorso a cada diseño. Se puede cargar otro archivo o usar la página 2 del PDF del frente. Elegir giro por borde largo o corto, igual que en el controlador de impresión.
5. Revisar frente y dorso, y descargar el PDF.

La hoja es A4 vertical (210 x 297 mm): dos columnas por cinco filas. El área completa de cada diseño mide 95 x 55 mm y tiene 2,5 mm de demasía por lado para un corte final de **90 x 50 mm**. La matriz comienza a 10 mm del borde izquierdo y 11 mm del borde superior, como en la plantilla de Illustrator. Las marcas se colocan en la demasía y terminan en el corte; tienen un trazo negro de 0,25 pt sobre una base blanca de 0,65 pt.

Las guías de diseño/corte, los números y la selección son solo de pantalla. El PDF incluye las marcas únicamente en el frente (también se pueden desactivar). En doble faz, las páginas se alternan: frente 1, dorso 1, frente 2, dorso 2. Los dorsos se reordenan para coincidir con los frentes, también en hojas incompletas. Para borde corto se giran además 180 grados.

**Imprimir SIN BORDES, ESCALA 100% REAL, en papel A4.** Desactivar “Ajustar a página” y la ampliación automática del modo sin bordes. El PDF solicita tamaño real y el giro elegido, pero el controlador puede reemplazar esas preferencias. Probar una hoja para verificar el registro mecánico de frente y dorso.

Los diseños que no tengan la proporción 95:55 se recortan para llenar por defecto; “Ajustar diseño completo” conserva todo el contenido y puede dejar blanco. Se admite un máximo de 1.000 tarjetas por PDF, 100 diseños y 50 MB por archivo. Las imágenes se procesan en su resolución original, hasta 40 megapíxeles.

### Verificación

```powershell
npm test
npm run build
```

Las pruebas comprueban medidas, demasía, paginado, alineación doble faz, PDF A4, marcas solo en frente, preferencias de impresión y PDFs de entrada rotados.

## Auto Póster

Abrir **Auto Póster** desde Inicio o entrar a `/auto-poster`.

1. Subir o arrastrar una imagen (también se puede pegar con Ctrl+V).
2. Elegir la **hoja** (A4 o A3) y la **cantidad de hojas** (2, 4 o 6).
3. Elegir la **disposición**: se calculan todas las combinaciones (por ejemplo 3 × 2 o 2 × 3, hojas verticales u horizontales) y se marca la que deja la imagen más grande. Se muestra el tamaño final de cada opción.
4. Elegir el **encaje**: *Imagen completa* (puede sobrar blanco) o *Llenar las hojas* (recorta los bordes).
5. Opcional: **superposición para pegar** (5, 10 o 15 mm) y número de hoja en el margen.
6. **Descargar PDF**: una página por hoja, en orden de lectura.

Cada hoja deja **5 mm sin imprimir por lado**: la imagen ocupa solo el área útil (A4: 200 × 287 mm, A3: 287 × 410 mm), así que el PDF se imprime al **100% / Tamaño real** sin que la impresora corte nada. Sin superposición, se recorta el margen blanco y se unen las hojas a tope; con superposición, cada hoja repite una franja de la siguiente (marcada con marquitas en el margen) para pegarlas encimadas. La página avisa si la imagen queda con menos de 150 DPI al tamaño final. La división está en `public/apps/auto-poster/poster.js` (probada en `tests/auto-poster.test.js`).

## DNI

Abrir **DNI** desde Inicio o entrar a `/dni`.

1. Subir o arrastrar los archivos (también se puede pegar con Ctrl+V). Sirven: **dos fotos** (frente y dorso, sacadas con el celular aunque estén torcidas o mal recortadas), **una foto o escaneo con las dos caras**, o un **PDF** con cada cara en una hoja completa. Se pueden subir juntos o de a uno.
2. En cada foto o página se busca la tarjeta, se corrige la perspectiva y se recorta al borde. Las caras se ordenan como vienen (la primera es el frente); **Intercambiar frente y dorso** las da vuelta y **Tomar de** permite elegir otra.
3. Si una cara muestra **Revisá el recorte** (o no quedó bien), **Ajustar recorte** abre un editor con las cuatro esquinas para arrastrar (con lupa), la vista del resultado y las opciones *Girar 90°*, *Volver al recorte automático* y *Usar la imagen completa*. **Girar 180°** corrige una cara que salió al revés.
4. Elegir el tamaño (**DNI real 85,6 × 54 mm** o **9 × 5,7 cm**), la ubicación en la A4 (arriba, al centro o en fila) y los retoques: mejorar contraste, blanco y negro, esquinas redondeadas y línea fina de corte.
5. **Descargar PDF** o **Imprimir**, siempre al 100% / tamaño real.

La detección (máscara por diferencia con el fondo y por bordes, cuadrilátero ajustado a cada lado de la tarjeta y puntaje por proporción ISO ID-1) y el enderezado por homografía están en `public/apps/dni/detect.js`, probados en `tests/dni.test.js`. Cada cara se genera a 300 dpi. Los PDF se leen con pdf.js (hasta 8 páginas, a 200 dpi). Las fotos HEIC del iPhone no se pueden abrir en el navegador: hay que mandarlas como JPG.

## Contorno Silhouette

Abrir **Contorno Silhouette** desde Inicio o entrar a `/silhouette-corte`.

1. Subir una o varias imágenes (JPG, PNG o WebP; también se pueden arrastrar o pegar con Ctrl+V).
2. Indicar la **cantidad de figuras** de cada imagen, o dejarla vacía para que se detecten solas. Con una cantidad fija, las piezas más cercanas se agrupan hasta llegar a ese número (los adornos sueltos se unen a su figura con un puente).
3. Ajustar el **ancho** de la hoja impresa (cm), el **desplazamiento** (mm) y el **suavizado** de la línea. En Ajustes avanzados: unir adornos, separación mínima entre cortes, tolerancia del fondo y unidades del DXF.
4. Tocar **Procesar**. La barra de progreso muestra cada paso (fondo, separación de stickers, líneas de corte) y queda en verde al terminar. Si después se cambia algún ajuste, la barra pasa a naranja y hay que volver a procesar antes de descargar.
5. Elegir el formato de descarga: **Silhouette Studio** (PNG) o **Bladework** (`.bladework`), y descargar.

El PNG es transparente por fuera de la línea de corte y tiene el borde blanco del sticker incluido. Silhouette Studio (también la edición Basic) auto-traza el borde de los PNG transparentes al abrirlos, así que la línea de corte queda pegada a la imagen: no hay que alinear ni escalar dos archivos. Si no aparecen las líneas de corte, activar una vez *Editar › Preferencias › Importar › PNG › Auto-trazado*. El PNG se exporta a 300 DPI como mínimo, con la resolución guardada para entrar al tamaño real; el nombre del archivo incluye la medida en mm para verificarla.

**Bladework** ([bladework.app](https://bladework.app/)): se descarga un proyecto `.bladework` (el formato propio de Bladework, JSON) que se abre con *File › Open…*. Viene armado con el **mat estándar 12×12**, una **hoja A4** en la esquina superior izquierda del mat y **4 marcas de registro en L** a 10 mm del borde (los valores por defecto de Bladework). Cada sticker va como un grupo con su recorte de imagen y su línea de corte, así se puede mover sin perder el registro. Bladework no deja cortar si algún punto (incluidas las esquinas de cada imagen) cae en las zonas de las marcas, así que el diseño se ubica en la A4 respetando esa regla y, si hace falta, se achica lo justo; la herramienta avisa el porcentaje antes de descargar. La imagen va a su resolución original (máximo 300 DPI), porque en Bladework el corte es vectorial. Para imprimir: *Print page* al 100%.

Opción avanzada: un ZIP con el corte en **DXF** (R12, mm o pulgadas), el PNG del mismo contorno exterior y un LEEME con las medidas, para alinearlos a mano con *Alinear › Centro + Medio*.

Todo se procesa en el navegador; el cálculo pesado corre en un Web Worker (`public/apps/silhouette-corte/worker.js`) sobre el núcleo `core.js`.

## Vectorizar para vinilo

Abrir **Vectorizar para vinilo** desde Inicio o entrar a `/vector-vinilo`.

1. Subir una imagen (JPG, PNG o WebP; también arrastrar o pegar con Ctrl+V).
2. Indicar el **ancho final** en cm y si se **quita el fondo** (blanco o transparente que toca los bordes).
3. Elegir el **dibujo**: *Vectorizar en colores planos* (cantidad de colores y suavizado) o *Incrustar la imagen original* (PNG de hasta 4000 px, con el fondo transparente si se quitó).
4. Elegir la **línea de corte**: siguiendo la silueta (con "Un solo contorno" une las partes sueltas con un puente), rectángulo redondeado o sin corte. Ajustar el **desplazamiento** (mm: positivo hacia afuera, negativo hacia adentro del dibujo), el **corte simple** y el **grosor** (0,25 pt por defecto).
5. Tocar **Procesar** y descargar el **SVG** (o el **PDF CMYK**).

El SVG usa 1 unidad = 1 pt (como lo interpreta Illustrator), así que el documento abre a tamaño real y el trazo mide exactamente lo indicado. Trae tres grupos: `BLANCO` (base blanca hasta el corte, opcional), `ARTE` y `CORTE`. Como SVG solo guarda RGB, la línea va en `#00AEEF` (equivalente de C100); en Illustrator, con el documento en CMYK, seleccionar *Igual › Color de trazo* y fijarla en C100 M0 Y0 K0. El PDF CMYK ya trae la línea en C100 exacto; el dibujo se convierte a CMYK de forma simple.

La línea de corte se arma para que el plotter la corte limpia: se desplaza la silueta (o se erosiona si el desplazamiento es negativo), se tapan los entrantes chicos con un cierre morfológico, se suaviza y se ajusta con pocas curvas Bézier (algoritmo de Schneider). "Corte simple" regula cuánto: más alto, menos nodos. La página muestra cuántos nodos tiene el corte.

Las capas de color se apilan de claro a oscuro y cada una cubre también lo que pintan las de arriba, así no quedan rendijas blancas entre colores. El fondo y la línea de corte usan el mismo núcleo que Contorno Silhouette (`public/apps/silhouette-corte/core.js`); el vectorizado está en `public/apps/vector-vinilo/tracer.js` y corre en un Web Worker.

## Apps fusionadas

Las aplicaciones agregadas quedaron copiadas dentro de:

```text
public/apps/autofigu
public/apps/inversor-bn-impresion
public/apps/todopedidos
public/apps/todoautos
public/apps/silhouette-corte
public/apps/auto-poster
public/apps/dni
public/apps/vector-vinilo
```

Las carpetas originales usadas como fuente no fueron modificadas.

### Código fuente de TodoPedidos

El código de TodoPedidos (React + TypeScript) está en `apps-src/todopedidos`. Para cambiarlo, editar ahí y recompilar; el resultado se escribe en `public/apps/todopedidos`:

```powershell
npm run build:todopedidos
```

Cada app integrada carga `public/apps/suite-theme.css` (colores y fuente comunes) y `public/apps/suite-embed.js`, que oculta su encabezado propio cuando se abre dentro de la suite. El registro de herramientas del menú y del Inicio está en `src/shell/tools.js`.
