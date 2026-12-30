// Registro único de herramientas: alimenta el menú lateral, el Inicio, el buscador y el ruteo.

export const GROUPS = [
  { id: 'ventas', title: 'Ventas y compras' },
  { id: 'impresion', title: 'Impresión' },
  { id: 'rotulacion', title: 'Rotulación' }
];

export const TOOLS = [
  {
    id: 'presupuestos',
    path: '/presupuestos',
    group: 'ventas',
    icon: 'calculator',
    title: 'Presupuestos',
    subtitle: 'Fotocopias, impresiones, papeles especiales y anillados.',
    description: 'Calculá el precio de fotocopias, impresiones y anillados, y copiá el mensaje para el cliente.',
    keywords: 'precio cotizar fotocopia anillado descuento cliente',
    src: '/presupuestos.html'
  },
  {
    id: 'todopedidos',
    path: '/todopedidos',
    group: 'ventas',
    icon: 'cart',
    title: 'TodoPedidos',
    subtitle: 'Pedidos a proveedores con Excel opcional, precios estimados y listas guardadas.',
    description: 'Armá pedidos para proveedores, guardá listas y compará contra un Excel de precios.',
    keywords: 'proveedor compra lista excel stock',
    src: '/apps/todopedidos/index.html',
    // Tiene una barra fija abajo: se muestra con alto de pantalla y scroll propio.
    fixedHeight: true
  },
  {
    id: 'imprimir',
    path: '/imprimir',
    group: 'impresion',
    icon: 'printer',
    title: 'Imprimir',
    subtitle: 'Elegí cómo imprimir el PDF del cliente y mirá cada hoja, frente y dorso, antes de mandarlo.',
    description: 'Mostrador de impresión: presets listos, vista previa hoja por hoja, doble faz, plan lector y papeles especiales.',
    keywords: 'imprimir impresion impresora pdf doble faz simple faz plan lector color blanco negro ilustracion adhesivo chambril mostrador'
  },
  {
    id: 'talonarios',
    path: '/talonarios',
    aliases: ['/presets-talonarios'],
    group: 'impresion',
    icon: 'receipt',
    title: 'Talonarios',
    subtitle: 'Numerá un PDF limpio con ORIGINAL/COPIA, prefijos y rangos. Incluye presets.',
    description: 'Numerá PDFs con ORIGINAL/COPIA, prefijos y rangos. Guardá presets para trabajos repetidos.',
    keywords: 'numerar numeracion original copia factura recibo preset pdf'
  },
  {
    id: 'tarjetas',
    path: '/tarjetas',
    group: 'impresion',
    icon: 'cards',
    title: 'Tarjetas',
    subtitle: 'Hojas A4 con 10 tarjetas de 90 × 50 mm, simple o doble faz.',
    description: 'Armá hojas A4 con 10 tarjetas de 90 × 50 mm, simple o doble faz, con demasía y marcas de corte.',
    keywords: 'tarjeta personal presentacion doble faz corte'
  },
  {
    id: 'autofigu',
    path: '/autofigu',
    group: 'impresion',
    icon: 'images',
    title: 'AutoFigu',
    subtitle: 'Figuritas, fotos carnet, personalizados (A4 o A3) y folletos A6/A5.',
    description: 'Armá láminas A4 de figuritas, fotos carnet y folletos a partir de tus fotos.',
    keywords: 'figurita foto carnet folleto lamina a6 a5 a4 a3 personalizado copias',
    src: '/apps/autofigu/index.html'
  },
  {
    id: 'inversor-bn-impresion',
    path: '/inversor-bn-impresion',
    group: 'impresion',
    icon: 'contrast',
    title: 'Inversor B/N',
    subtitle: 'Invertí archivos con fondo negro para ahorrar tóner al imprimir.',
    description: 'Invertí imágenes o PDF con fondo negro para imprimir más claro y ahorrar tóner.',
    keywords: 'invertir negro blanco toner pdf imagen',
    src: '/apps/inversor-bn-impresion/index.html'
  },
  {
    id: 'auto-poster',
    path: '/auto-poster',
    group: 'impresion',
    icon: 'poster',
    title: 'Auto Póster',
    subtitle: 'Dividí una imagen en 2, 4 o 6 hojas A4 o A3 para armar un póster.',
    description: 'Subí una imagen y dividila en 2, 4 o 6 hojas A4 o A3 con margen de 5 mm, lista para imprimir al 100% y pegar.',
    keywords: 'poster afiche gigante mosaico dividir imagen hojas a4 a3 pegar ampliar',
    src: '/apps/auto-poster/index.html'
  },
  {
    id: 'dni',
    path: '/dni',
    group: 'impresion',
    icon: 'idcard',
    title: 'DNI',
    subtitle: 'Frente y dorso del DNI recortados en una sola hoja, a tamaño real.',
    description: 'Subí fotos o un PDF del DNI: se detecta y endereza cada cara y quedan frente y dorso en una A4 a 8,56 × 5,4 cm.',
    keywords: 'dni documento identidad frente dorso fotocopia recortar escanear tarjeta credencial carnet',
    src: '/apps/dni/index.html'
  },
  {
    id: 'todoautos',
    path: '/todoautos',
    group: 'rotulacion',
    icon: 'car',
    title: 'TodoAutos',
    subtitle: 'Carteles A4 para vinilo rotulado con exportación SVG o PNG transparente (v1.1).',
    description: 'Generá carteles A4 para vinilo con encabezado calado y exportá en SVG o PNG.',
    keywords: 'cartel vinilo auto venta svg png rotulo',
    src: '/apps/todoautos/index.html'
  },
  {
    id: 'silhouette-corte',
    path: '/silhouette-corte',
    group: 'rotulacion',
    icon: 'scissors',
    title: 'Contorno Silhouette',
    subtitle: 'Línea de corte con desplazamiento para stickers, lista para Silhouette Studio.',
    description: 'Quitá el fondo, separá cada sticker y generá la línea de corte con desplazamiento en un PNG que Silhouette traza solo.',
    keywords: 'sticker plotter silhouette cameo corte contorno offset desplazamiento dxf print and cut pegatina',
    src: '/apps/silhouette-corte/index.html'
  },
  {
    id: 'vector-vinilo',
    path: '/vector-vinilo',
    group: 'rotulacion',
    icon: 'vector',
    title: 'Vectorizar para vinilo',
    subtitle: 'Imagen a SVG con fondo quitado y línea de corte cian 100% para Illustrator.',
    description: 'Vectorizá una imagen en colores planos, quitá el fondo y agregá un contorno cian de 0,25 pt con desplazamiento, listo para Illustrator.',
    keywords: 'vector vectorizar svg illustrator ai trazar calco contorno corte cian cutcontour vinilo rotulado offset desplazamiento sticker fondo pdf cmyk',
    src: '/apps/vector-vinilo/index.html'
  }
];

export function findToolByPath(path) {
  const clean = path.replace(/\/+$/, '') || '/';
  return TOOLS.find((tool) => tool.path === clean || tool.aliases?.includes(clean)) || null;
}

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function searchTools(query) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return TOOLS;
  return TOOLS.filter((tool) => {
    const haystack = normalize(`${tool.title} ${tool.description} ${tool.keywords}`);
    return terms.every((term) => haystack.includes(term));
  });
}
