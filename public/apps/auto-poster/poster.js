// Cálculo de la división de una imagen en varias hojas para armar un póster.
// Todas las medidas en mm. Cada hoja deja un margen sin imprimir de MARGIN mm por lado,
// así que solo se usa su área útil; al pegar las hojas, esas áreas quedan una al lado de la otra.
var Poster = (() => {
  const MARGIN = 5;
  const PAPERS = {
    a4: { id: 'a4', label: 'A4', width: 210, height: 297 },
    a3: { id: 'a3', label: 'A3', width: 297, height: 420 }
  };

  // Pares (columnas × filas) cuyo producto es n.
  function grids(n) {
    const out = [];
    for (let c = 1; c <= n; c++) if (n % c === 0) out.push({ cols: c, rows: n / c });
    return out;
  }

  /**
   * Todas las disposiciones posibles para n hojas, de mejor a peor.
   * img: { width, height } en píxeles (solo importa la proporción).
   * fit: 'contain' (imagen completa, puede sobrar blanco) o 'cover' (llena las hojas, recorta).
   * overlap: mm que cada hoja se superpone con la siguiente para pegar (0 = bordes a tope).
   */
  function layouts({ img, paper = 'a4', sheets = 4, fit = 'contain', overlap = 0 }) {
    const P = PAPERS[paper];
    const out = [];
    for (const { cols, rows } of grids(sheets)) {
      for (const orientation of ['portrait', 'landscape']) {
        const pageW = orientation === 'portrait' ? P.width : P.height;
        const pageH = orientation === 'portrait' ? P.height : P.width;
        const tileW = pageW - 2 * MARGIN, tileH = pageH - 2 * MARGIN;
        const stepX = tileW - overlap, stepY = tileH - overlap;
        const posterW = stepX * (cols - 1) + tileW, posterH = stepY * (rows - 1) + tileH;
        const scale = fit === 'cover'
          ? Math.max(posterW / img.width, posterH / img.height)
          : Math.min(posterW / img.width, posterH / img.height); // mm por píxel
        const imageW = img.width * scale, imageH = img.height * scale;
        // Cuánto del póster ocupa la imagen (contain) o cuánto de la imagen se ve (cover).
        const used = fit === 'cover'
          ? (posterW * posterH) / (imageW * imageH)
          : (imageW * imageH) / (posterW * posterH);
        out.push({
          paper: P.id, paperLabel: P.label, sheets, cols, rows, orientation, fit, overlap,
          pageW, pageH, tileW, tileH, stepX, stepY, posterW, posterH,
          imageX: (posterW - imageW) / 2, imageY: (posterH - imageH) / 2, imageW, imageH,
          scale, used,
          dpi: 25.4 / scale // píxeles de la imagen por pulgada impresa
        });
      }
    }
    // Mejor: la que aprovecha más (más grande la imagen en contain, menos recorte en cover);
    // a igualdad, la grilla más "cuadrada" y hojas verticales.
    const squareness = l => Math.abs(Math.log((l.cols * l.tileW) / (l.rows * l.tileH)));
    out.sort((a, b) =>
      (fit === 'cover' ? b.used - a.used : b.imageW * b.imageH - a.imageW * a.imageH) ||
      squareness(a) - squareness(b) ||
      (a.orientation === 'portrait' ? -1 : 1));
    // Quita duplicados exactos (misma grilla y orientación no se repite, pero por las dudas).
    return out.filter((l, i) => out.findIndex(m => m.cols === l.cols && m.rows === l.rows && m.orientation === l.orientation) === i);
  }

  /**
   * Hojas de una disposición, en orden de lectura (fila por fila, de izquierda a derecha).
   * Para cada hoja: posición del área útil dentro del póster (mm) y dónde va la imagen
   * relativa a esa área (mm), lista para dibujarla recortada.
   */
  function tiles(l) {
    const out = [];
    for (let r = 0; r < l.rows; r++) {
      for (let c = 0; c < l.cols; c++) {
        const x = c * l.stepX, y = r * l.stepY;
        out.push({
          index: out.length + 1, row: r + 1, col: c + 1,
          x, y, width: l.tileW, height: l.tileH,
          imageX: l.imageX - x, imageY: l.imageY - y, imageW: l.imageW, imageH: l.imageH
        });
      }
    }
    return out;
  }

  return { layouts, tiles, PAPERS, MARGIN };
})();
if (typeof self !== 'undefined') self.Poster = Poster;
