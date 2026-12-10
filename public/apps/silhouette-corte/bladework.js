// Exportación al formato de proyecto de Bladework (https://bladework.app): archivo .bladework (JSON).
// Mat estándar 12×12, hoja A4 en la esquina superior izquierda del mat y 4 marcas de registro en L.
// Coordenadas en mm, origen arriba a la izquierda del mat (= de la hoja), eje Y hacia abajo.
//
// Cada sticker va como un grupo propio: su recorte de imagen + su línea de corte. Bladework controla
// que ningún punto (incluidas las esquinas de cada imagen) caiga en las zonas de las marcas, así que
// una sola imagen grande siempre las pisaría; con un recorte por sticker no.
var Bladework = (() => {
  const A4 = { w: 210, h: 297 };
  // Valores por defecto de Bladework para las marcas: 4 en L, a 10 mm del borde, 20 mm de largo.
  const REG = { count: 4, inset: 10, length: 20 };
  const MARGIN = 1; // mm de aire extra respecto de la zona prohibida

  // ¿El punto (mm de la hoja) queda dentro del área de corte y fuera de las marcas?
  function pointOk(x, y) {
    const { inset: i, length: L } = REG, W = A4.w, H = A4.h, m = MARGIN;
    if (x < i + m || x > W - i - m || y < i + m || y > H - i - m) return false;
    const left = x < i + L + m, right = x > W - i - L - m, top = y < i + L + m, bottom = y > H - i - L - m;
    return !((left && top) || (right && top) || (left && bottom) || (right && bottom));
  }

  const corners = b => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];

  /**
   * Busca la escala (≤ 1) y posición para centrar el diseño en la A4 sin pisar las marcas.
   * stickers: [{ poly: [[x,y],...], box: {x0,y0,x1,y1} }] en mm relativos a la caja del diseño (w × h).
   * Devuelve { scale, tx, ty } o null si ni al 20% entra.
   */
  function fitA4(stickers, w, h) {
    const { inset: i } = REG, m = MARGIN;
    const pts = stickers.flatMap(s => [...s.poly, ...corners(s.box)]);
    const maxW = A4.w - 2 * (i + m), maxH = A4.h - 2 * (i + m);
    const ok = (s, tx, ty) => pts.every(([x, y]) => pointOk(tx + x * s, ty + y * s));
    for (let s = Math.min(1, maxW / w, maxH / h); s >= 0.2; s = Math.round((s - 0.005) * 1000) / 1000) {
      // Primero centrado; si no entra, se prueban otras posiciones dentro de la hoja (la más centrada que sirva).
      const cx = (A4.w - w * s) / 2, cy = (A4.h - h * s) / 2;
      if (ok(s, cx, cy)) return { scale: s, tx: cx, ty: cy };
      const sx = Math.max(0, (maxW - w * s) / 2), sy = Math.max(0, (maxH - h * s) / 2), N = 12, cand = [];
      for (let a = -N; a <= N; a++) for (let b = -N; b <= N; b++) cand.push([cx + sx * a / N, cy + sy * b / N]);
      cand.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
      for (const [tx, ty] of cand) if (ok(s, tx, ty)) return { scale: s, tx, ty };
    }
    return null;
  }

  const rid = () => 's' + Math.random().toString(36).slice(2, 11);
  const r4 = v => Math.round(v * 10000) / 10000;
  const ID = [1, 0, 0, 1, 0, 0];

  /**
   * Arma el proyecto. stickers: [{ poly, box, href }] (href = data URL del recorte de ese sticker,
   * que cubre exactamente box). Devuelve { text, fit } o null si no entra.
   */
  function build({ name, stickers, w, h }) {
    const fit = fitA4(stickers, w, h);
    if (!fit) return null;
    const { scale: s, tx, ty } = fit;
    const X = x => r4(tx + x * s), Y = y => r4(ty + y * s);
    const shapes = stickers.map(({ poly, box, href }, k) => ({
      kind: 'group', id: rid(), name: `Sticker ${k + 1}`, transform: ID,
      children: [
        { kind: 'image', id: rid(), name: 'Imagen', transform: [1, 0, 0, 1, X(box.x0), Y(box.y0)], width: r4((box.x1 - box.x0) * s), height: r4((box.y1 - box.y0) * s), href },
        { kind: 'path', id: rid(), name: 'Corte', transform: ID,
          segments: [...poly.map(([x, y], j) => ({ type: j ? 'L' : 'M', to: { x: X(x), y: Y(y) } })), { type: 'Z' }] }
      ]
    }));
    const doc = {
      format: 'bladework-project',
      version: 1,
      document: {
        matId: '12x12',
        shapes,
        sheet: { widthMm: A4.w, heightMm: A4.h },
        registration: { pageWidth: A4.w, pageHeight: A4.h, count: REG.count, inset: REG.inset }
      }
    };
    return { text: JSON.stringify(doc), fit, name };
  }

  return { build, fitA4, pointOk, A4, REG };
})();
if (typeof self !== 'undefined') self.Bladework = Bladework;
