// Detección y recorte de las caras de un DNI (o cualquier tarjeta ISO ID-1, 85,6 × 54 mm)
// en una foto o una página escaneada. Todo trabaja sobre datos RGBA ({ data, width, height })
// para poder probarlo fuera del navegador (tests/dni.test.js).
var DniDetect = (() => {
  const CARD_W = 85.6; // mm, ISO/IEC 7810 ID-1
  const CARD_H = 54;
  const CARD_RATIO = CARD_W / CARD_H;
  const CORNER_R = 3.18; // radio de las esquinas redondeadas (mm)
  const A4 = { w: 210, h: 297 };
  const MIN_SCORE = 0.55;
  const INSET = 0.985;

  // ===================== Utilidades de imagen =====================
  // Promedio de caja separable (radio r) de un plano Float32Array.
  function boxBlur(plane, w, h, r) {
    if (r < 1) return plane;
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0, count = 0;
      for (let x = 0; x <= r && x < w; x++) { sum += plane[row + x]; count++; }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / count;
        const add = x + r + 1, sub = x - r;
        if (add < w) { sum += plane[row + add]; count++; }
        if (sub >= 0) { sum -= plane[row + sub]; count--; }
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0, count = 0;
      for (let y = 0; y <= r && y < h; y++) { sum += tmp[y * w + x]; count++; }
      for (let y = 0; y < h; y++) {
        out[y * w + x] = sum / count;
        const add = y + r + 1, sub = y - r;
        if (add < h) { sum += tmp[add * w + x]; count++; }
        if (sub >= 0) { sum -= tmp[sub * w + x]; count--; }
      }
    }
    return out;
  }

  function planes(img) {
    const { data, width: w, height: h } = img;
    const n = w * h;
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) { R[i] = data[j]; G[i] = data[j + 1]; B[i] = data[j + 2]; }
    return { R, G, B };
  }

  // Plano por mínimos cuadrados (v = a + b·x + c·y) sobre los índices de píxel dados.
  function fitPlane(indices, P, w) {
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sv = 0, sxv = 0, syv = 0;
    for (const i of indices) {
      const x = i % w, y = (i - x) / w, v = P[i];
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sv += v; sxv += x * v; syv += y * v;
    }
    // Sistema normal 3×3 resuelto por Cramer.
    const M = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], r = [sv, sxv, syv];
    const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d = det3(M);
    if (!n) return [0, 0, 0];
    if (Math.abs(d) < 1e-9) return [sv / n, 0, 0];
    return [0, 1, 2].map((c) => det3(M.map((row, k) => row.map((val, j) => (j === c ? r[k] : val)))) / d);
  }

  function residual(fit, P, i, w) {
    const x = i % w, y = (i - x) / w;
    let s = 0;
    for (let c = 0; c < 3; c++) {
      const d = P[c][i] - (fit[c][0] + fit[c][1] * x + fit[c][2] * y);
      s += d * d;
    }
    return Math.sqrt(s);
  }

  // Umbral de Otsu sobre valores en [0, max].
  function otsu(values, max) {
    const bins = 256, hist = new Float64Array(bins);
    const k = (bins - 1) / (max || 1);
    for (let i = 0; i < values.length; i++) hist[Math.min(bins - 1, Math.max(0, Math.round(values[i] * k)))]++;
    let total = values.length, sumAll = 0;
    for (let i = 0; i < bins; i++) sumAll += i * hist[i];
    let wB = 0, sumB = 0, best = 0, bestVar = -1;
    for (let i = 0; i < bins; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      const mB = sumB / wB, mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > bestVar) { bestVar = between; best = i; }
    }
    return (best + 0.5) / k;
  }

  // ===================== Morfología binaria =====================
  // Ventana cuadrada de radio r, separable. dilate: algún vecino; erode: todos los vecinos dentro de la imagen.
  function morph(mask, w, h, r, dilate) {
    if (r < 1) return mask;
    const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
    const pass = (src, dst, len, count, idx) => {
      for (let line = 0; line < count; line++) {
        let sum = 0, n = 0;
        for (let t = 0; t <= r && t < len; t++) { sum += src[idx(line, t)]; n++; }
        for (let t = 0; t < len; t++) {
          dst[idx(line, t)] = dilate ? (sum > 0 ? 1 : 0) : (sum === n ? 1 : 0);
          const add = t + r + 1, sub = t - r;
          if (add < len) { sum += src[idx(line, add)]; n++; }
          if (sub >= 0) { sum -= src[idx(line, sub)]; n--; }
        }
      }
    };
    pass(mask, tmp, w, h, (y, x) => y * w + x);
    pass(tmp, out, h, w, (x, y) => y * w + x);
    return out;
  }
  const close = (m, w, h, r) => morph(morph(m, w, h, r, true), w, h, r, false);
  const open = (m, w, h, r) => morph(morph(m, w, h, r, false), w, h, r, true);

  // Rellena los huecos: todo lo que no se alcanza desde el borde por el fondo pasa a ser objeto.
  function fillHoles(mask, w, h) {
    const reach = new Uint8Array(w * h);
    const stack = new Int32Array(w * h);
    let top = 0;
    const push = (i) => { if (!mask[i] && !reach[i]) { reach[i] = 1; stack[top++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (top) {
      const i = stack[--top], x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }
    const out = new Uint8Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = reach[i] ? 0 : 1;
    return out;
  }

  // Componentes conexas (4 vecinos) con al menos minArea píxeles.
  function components(mask, w, h, minArea) {
    const label = new Int32Array(w * h);
    const stack = new Int32Array(w * h);
    const list = [];
    let next = 0;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || label[s]) continue;
      next++;
      let top = 0, area = 0;
      label[s] = next;
      stack[top++] = s;
      const pixels = [];
      while (top) {
        const i = stack[--top], x = i % w;
        pixels.push(i);
        area++;
        if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = next; stack[top++] = i - 1; }
        if (x < w - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = next; stack[top++] = i + 1; }
        if (i >= w && mask[i - w] && !label[i - w]) { label[i - w] = next; stack[top++] = i - w; }
        if (i < w * (h - 1) && mask[i + w] && !label[i + w]) { label[i + w] = next; stack[top++] = i + w; }
      }
      if (area >= minArea) list.push({ id: next, area, pixels });
    }
    return { label, list };
  }

  // ===================== Geometría =====================
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function convexHull(points) {
    const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3) return p;
    const lower = [], upper = [];
    for (const q of p) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
      lower.push(q);
    }
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
      upper.push(q);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function polygonArea(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const j = (i + 1) % p.length;
      a += p[i].x * p[j].y - p[j].x * p[i].y;
    }
    return a / 2;
  }

  // Reduce un polígono convexo a 4 vértices quitando el que forma el triángulo más chico.
  function reduceToQuad(hull) {
    const p = hull.slice();
    while (p.length > 4) {
      let best = 0, bestArea = Infinity;
      for (let i = 0; i < p.length; i++) {
        const a = Math.abs(cross(p[(i + p.length - 1) % p.length], p[i], p[(i + 1) % p.length]));
        if (a < bestArea) { bestArea = a; best = i; }
      }
      p.splice(best, 1);
    }
    return p;
  }

  // Recta por mínimos cuadrados totales: { x, y } punto medio y { dx, dy } dirección.
  function fitLine(points) {
    let mx = 0, my = 0;
    for (const p of points) { mx += p.x; my += p.y; }
    mx /= points.length; my /= points.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of points) {
      const dx = p.x - mx, dy = p.y - my;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
    }
    const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) };
  }

  function intersect(l1, l2) {
    const det = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(det) < 1e-9) return null;
    const t = ((l2.x - l1.x) * l2.dy - (l2.y - l1.y) * l2.dx) / det;
    return { x: l1.x + t * l1.dx, y: l1.y + t * l1.dy };
  }

  // Ajusta cada lado del cuadrilátero aproximado con los puntos del borde que le quedan cerca
  // (sin las esquinas, que en una tarjeta son redondeadas) e intersecta los lados.
  function refineQuad(quad, boundary) {
    let q = quad;
    for (const tolK of [0.05, 0.02]) {
      const diag = Math.max(dist(q[0], q[2]), dist(q[1], q[3]));
      const tol = Math.max(2, diag * tolK);
      const sides = [[], [], [], []];
      for (const p of boundary) {
        let bestSide = -1, bestD = tol;
        for (let s = 0; s < 4; s++) {
          const a = q[s], b = q[(s + 1) % 4];
          const len = dist(a, b) || 1;
          const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len);
          if (t < 0.1 || t > 0.9) continue;
          const d = Math.abs(cross(a, b, p)) / len;
          if (d < bestD) { bestD = d; bestSide = s; }
        }
        if (bestSide >= 0) sides[bestSide].push(p);
      }
      const lines = sides.map((pts, s) => {
        const a = q[s], b = q[(s + 1) % 4];
        if (pts.length < 8) {
          const len = dist(a, b) || 1;
          return { x: a.x, y: a.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len };
        }
        return fitLine(pts);
      });
      const next = [];
      for (let s = 0; s < 4; s++) {
        const c = intersect(lines[(s + 3) % 4], lines[s]);
        if (!c) return q;
        next.push(c);
      }
      // Si el ajuste se va muy lejos (ruido), se descarta.
      if (next.some((c, i) => dist(c, q[i]) > diag * 0.15)) return q;
      q = next;
    }
    return q;
  }

  function isConvex(q) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
      if (Math.abs(c) < 1e-6) return false;
      const s = Math.sign(c);
      if (sign && s !== sign) return false;
      sign = s;
    }
    return true;
  }

  // Ordena las esquinas: arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda,
  // con el lado largo arriba (la tarjeta queda horizontal). De los dos lados largos,
  // el de arriba es el que está más arriba en la imagen (o más a la izquierda si la tarjeta está parada).
  function orderCorners(points) {
    let q = points.slice();
    if (polygonArea(q) < 0) q.reverse(); // sentido horario en coordenadas de pantalla (y hacia abajo)
    const len = (i) => dist(q[i], q[(i + 1) % 4]);
    const longFirst = len(0) + len(2) >= len(1) + len(3) ? 0 : 1;
    const cands = [longFirst, longFirst + 2];
    const score = (s) => {
      const a = q[s], b = q[(s + 1) % 4];
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
      // Lado más horizontal: el de menor y es el de arriba. Lado vertical: el de menor x.
      return dx >= dy ? (a.y + b.y) : (a.x + b.x);
    };
    let start = score(cands[0]) <= score(cands[1]) ? cands[0] : cands[1];
    // Con el lado de arriba elegido, ese lado va de izquierda a derecha si es horizontal.
    const out = [0, 1, 2, 3].map((k) => q[(start + k) % 4]);
    return out;
  }

  const pointInQuad = (q, x, y) => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      if (c === 0) continue;
      const s = c > 0 ? 1 : -1;
      if (sign && s !== sign) return false;
      sign = s;
    }
    return true;
  };

  function quadAspect(q) {
    const top = dist(q[0], q[1]), bottom = dist(q[3], q[2]);
    const left = dist(q[0], q[3]), right = dist(q[1], q[2]);
    return ((top + bottom) / 2) / (((left + right) / 2) || 1);
  }

  // Evalúa una componente: busca su cuadrilátero y le pone puntaje (0–1).
  function evaluate(comp, label, w, h) {
    const boundary = [];
    for (const i of comp.pixels) {
      const x = i % w, y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
        label[i - 1] !== comp.id || label[i + 1] !== comp.id || label[i - w] !== comp.id || label[i + w] !== comp.id) {
        boundary.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
    const hull = convexHull(boundary);
    if (hull.length < 4) return null;
    let quad = reduceToQuad(hull);
    quad = refineQuad(quad, boundary);
    if (!isConvex(quad)) return null;
    quad = orderCorners(quad);
    const qArea = Math.abs(polygonArea(quad));
    if (qArea < 1) return null;
    let inside = 0;
    for (const i of comp.pixels) {
      const x = i % w, y = (i - x) / w;
      if (pointInQuad(quad, x + 0.5, y + 0.5)) inside++;
    }
    const iou = Math.min(1, inside / (comp.area + qArea - inside));
    const ratio = quadAspect(quad);
    const aspect = Math.exp(-Math.pow(Math.log(ratio / CARD_RATIO) / 0.22, 2));
    // Los ángulos de una tarjeta fotografiada no se alejan demasiado de 90°.
    let angle = 1;
    for (let i = 0; i < 4; i++) {
      const a = quad[(i + 3) % 4], b = quad[i], c = quad[(i + 1) % 4];
      const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
      const cos = Math.abs((v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)));
      if (cos > 0.5) angle *= 0.5; // más de 30° de diferencia con un ángulo recto
    }
    return { corners: quad, score: iou * aspect * angle, iou, ratio, area: qArea };
  }

  const center = (q) => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 });

  // Busca tarjetas en la imagen (conviene pasarla reducida, ~800 px de lado mayor).
  // Devuelve [{ corners: [arriba-izq, arriba-der, abajo-der, abajo-izq], score }] en orden de lectura.
  function findCards(img, options = {}) {
    const { width: w, height: h } = img;
    const maxCards = options.maxCards || 4;
    const n = w * h;
    const S = Math.max(w, h);
    let { R, G, B } = planes(img);
    const br = Math.max(1, Math.round(S / 400));
    R = boxBlur(R, w, h, br); G = boxBlur(G, w, h, br); B = boxBlur(B, w, h, br);

    // Fondo: en cada canal se ajusta un plano (a + b·x + c·y) a una franja del borde, así una
    // foto con luz despareja (más clara de un lado) no confunde la mesa con la tarjeta.
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.02));
    const step = Math.max(1, Math.round(S / 600));
    const samples = [];
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if (x >= band && x < w - band && y >= band && y < h - band) continue;
        samples.push(y * w + x);
      }
    }
    const planesRGB = [R, G, B];
    let keep = samples;
    let fit = null;
    for (let pass = 0; pass < 3; pass++) {
      fit = planesRGB.map((P) => fitPlane(keep, P, w));
      const res = samples.map((i) => residual(fit, planesRGB, i, w));
      const sorted = res.slice().sort((a, b) => a - b);
      const cut = Math.max(6, sorted[Math.floor(sorted.length * 0.5)] * 3);
      // Fuera los puntos del borde que no son fondo (dedos, la tarjeta tocando el borde).
      const next = samples.filter((_, k) => res[k] <= cut);
      if (next.length < 12) break;
      keep = next;
    }
    const diff = new Float32Array(n);
    for (let i = 0; i < n; i++) diff[i] = residual(fit, planesRGB, i, w);
    // Dos umbrales: el de Otsu (fondo y tarjeta muy distintos) y uno según la variación
    // del propio fondo (tarjeta clara sobre el blanco de un escáner).
    const borderDiff = keep.map((i) => diff[i]).sort((a, b) => a - b);
    const p90 = borderDiff[Math.floor(borderDiff.length * 0.9)] || 0;
    const thresholds = [...new Set([Math.max(14, otsu(diff, 442)), Math.max(12, p90 * 1.6 + 4)].map(Math.round))];

    // Bordes (Sobel sobre la luminancia).
    const L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
    const grad = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const gx = L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1];
        const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
        grad[i] = Math.hypot(gx, gy);
      }
    }
    const tGrad = Math.max(40, otsu(grad, 1443));

    const edgeMask = new Uint8Array(n);
    for (let i = 0; i < n; i++) edgeMask[i] = grad[i] > tGrad ? 1 : 0;

    const r = (k) => Math.max(1, Math.round(S * k));
    const variants = [];
    for (const t of thresholds) {
      const colorMask = new Uint8Array(n);
      for (let i = 0; i < n; i++) colorMask[i] = diff[i] > t ? 1 : 0;
      variants.push({ mask: colorMask, close: r(0.003), open: r(0.004) }, { mask: colorMask, close: r(0.012), open: r(0.008) });
    }
    variants.push({ mask: edgeMask, close: r(0.02), open: r(0.01) }, { mask: edgeMask, close: r(0.006), open: r(0.006) });
    const minArea = n * 0.025;
    const found = [];
    for (const v of variants) {
      let m = close(v.mask, w, h, v.close);
      m = fillHoles(m, w, h);
      m = open(m, w, h, v.open);
      const { label, list } = components(m, w, h, minArea);
      list.sort((a, b) => b.area - a.area);
      for (const comp of list.slice(0, 6)) {
        // Una componente que ocupa casi toda la imagen es el fondo, no una tarjeta.
        if (comp.area > n * 0.97) continue;
        const ev = evaluate(comp, label, w, h);
        if (ev && ev.score >= (options.minScore ?? MIN_SCORE)) found.push(ev);
      }
    }
    // Mejores primero; se descartan las que se superponen con una ya elegida.
    found.sort((a, b) => b.score - a.score || b.area - a.area);
    const chosen = [];
    for (const c of found) {
      const cc = center(c.corners);
      // Un rectángulo dentro de otro mucho más grande (la foto del DNI dentro de la tarjeta) no es una tarjeta.
      if (found.some((o) => o.area >= c.area * 1.8 && pointInQuad(o.corners, cc.x, cc.y))) continue;
      if (chosen.some((o) => pointInQuad(o.corners, cc.x, cc.y) || pointInQuad(c.corners, center(o.corners).x, center(o.corners).y))) continue;
      chosen.push(c);
    }
    const biggest = Math.max(0, ...chosen.map((c) => c.area));
    const cards = chosen.filter((c) => c.area >= biggest * 0.35).slice(0, maxCards);
    // Orden de lectura: de arriba hacia abajo; si están a la misma altura, de izquierda a derecha.
    cards.sort((a, b) => {
      const ca = center(a.corners), cb = center(b.corners);
      const rowGap = Math.min(dist(a.corners[0], a.corners[3]), dist(b.corners[0], b.corners[3])) * 0.5;
      return Math.abs(ca.y - cb.y) > rowGap ? ca.y - cb.y : ca.x - cb.x;
    });
    // La máscara queda apenas más grande que la tarjeta (suavizado y sombra): se achica un poco
    // para que no aparezca un filo del fondo alrededor.
    return cards.map((c) => {
      const m = center(c.corners);
      return { corners: c.corners.map((p) => ({ x: m.x + (p.x - m.x) * INSET, y: m.y + (p.y - m.y) * INSET })), score: c.score };
    });
  }

  // ===================== Recorte con corrección de perspectiva =====================
  // Homografía que lleva los 4 puntos src a los 4 puntos dst (matriz 3×3 en un arreglo de 9).
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = src[i], X = dst[i].x, Y = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); b.push(X);
      A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b.push(Y);
    }
    // Eliminación de Gauss con pivoteo parcial.
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      if (Math.abs(A[c][c]) < 1e-12) throw new Error('Puntos alineados: no se puede recortar.');
      for (let r = c + 1; r < 8; r++) {
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    const hv = new Array(8);
    for (let r = 7; r >= 0; r--) {
      let s = b[r];
      for (let k = r + 1; k < 8; k++) s -= A[r][k] * hv[k];
      hv[r] = s / A[r][r];
    }
    return [...hv, 1];
  }

  const applyH = (H, x, y) => {
    const d = H[6] * x + H[7] * y + H[8];
    return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d };
  };

  // Endereza el cuadrilátero `corners` de `src` en una imagen de outW × outH.
  // ss: submuestras por lado (suaviza cuando la tarjeta es mucho más grande que la salida).
  function warp(src, corners, outW, outH, ss = 1) {
    const H = homography([{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }], corners);
    const { data, width: w, height: h } = src;
    const out = new Uint8ClampedArray(outW * outH * 4);
    const inv = 1 / (ss * ss);
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        let r = 0, g = 0, bl = 0;
        for (let sy = 0; sy < ss; sy++) {
          for (let sx = 0; sx < ss; sx++) {
            const p = applyH(H, x + (sx + 0.5) / ss, y + (sy + 0.5) / ss);
            const fx = p.x - 0.5, fy = p.y - 0.5;
            const x0 = Math.floor(fx), y0 = Math.floor(fy);
            if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) { r += 255; g += 255; bl += 255; continue; }
            const ax = fx - x0, ay = fy - y0;
            const xa = Math.min(w - 1, Math.max(0, x0)), xb = Math.min(w - 1, Math.max(0, x0 + 1));
            const ya = Math.min(h - 1, Math.max(0, y0)), yb = Math.min(h - 1, Math.max(0, y0 + 1));
            const i00 = (ya * w + xa) * 4, i10 = (ya * w + xb) * 4, i01 = (yb * w + xa) * 4, i11 = (yb * w + xb) * 4;
            const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
            r += data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
            g += data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
            bl += data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
          }
        }
        const o = (y * outW + x) * 4;
        out[o] = r * inv; out[o + 1] = g * inv; out[o + 2] = bl * inv; out[o + 3] = 255;
      }
    }
    return { data: out, width: outW, height: outH };
  }

  // ===================== Retoques =====================
  // Estira el rango de luminancia (fotos oscuras o lavadas), con una ganancia máxima moderada.
  function autoLevels(img) {
    const { data } = img;
    const hist = new Uint32Array(256);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      hist[Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])]++;
      n++;
    }
    const pct = (p) => {
      let acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * p) return v; }
      return 255;
    };
    let lo = pct(0.005), hi = pct(0.995);
    lo = Math.min(lo, 80);
    hi = Math.max(hi, 170);
    const gain = Math.min(1.8, 255 / Math.max(1, hi - lo));
    if (gain <= 1.02) return img;
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) data[i + c] = (data[i + c] - lo) * gain;
    }
    return img;
  }

  function grayscale(img) {
    const { data } = img;
    for (let i = 0; i < data.length; i += 4) {
      const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      data[i] = data[i + 1] = data[i + 2] = v;
    }
    return img;
  }

  // Pinta de blanco lo que queda fuera de las esquinas redondeadas (radio en píxeles).
  function roundCorners(img, radius) {
    const { data, width: w, height: h } = img;
    const r = Math.max(0, radius);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cx = x + 0.5 < r ? r : x + 0.5 > w - r ? w - r : null;
        const cy = y + 0.5 < r ? r : y + 0.5 > h - r ? h - r : null;
        if (cx === null || cy === null) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= r - 0.5) continue;
        const o = (y * w + x) * 4;
        const a = Math.min(1, d - (r - 0.5)); // borde suavizado
        data[o] += (255 - data[o]) * a; data[o + 1] += (255 - data[o + 1]) * a; data[o + 2] += (255 - data[o + 2]) * a;
      }
    }
    return img;
  }

  // ===================== Hoja =====================
  // Ubica frente y dorso en una A4 vertical. size: { w, h } en mm. arrangement:
  // 'stack-top' (uno debajo del otro, arriba), 'stack-center' (uno debajo del otro, centrados)
  // o 'side' (uno al lado del otro, arriba). Devuelve las posiciones en mm.
  function pageLayout({ size = { w: CARD_W, h: CARD_H }, arrangement = 'stack-top', gap = 10, top = 20 } = {}) {
    const { w, h } = size;
    if (arrangement === 'side' && 2 * w + gap <= A4.w - 10) {
      const x0 = (A4.w - (2 * w + gap)) / 2;
      return { page: A4, size, slots: [{ x: x0, y: top }, { x: x0 + w + gap, y: top }] };
    }
    const x = (A4.w - w) / 2;
    const y0 = arrangement === 'stack-center' ? (A4.h - (2 * h + gap)) / 2 : top;
    return { page: A4, size, slots: [{ x, y: y0 }, { x, y: y0 + h + gap }] };
  }

  return {
    CARD_W, CARD_H, CARD_RATIO, CORNER_R, A4,
    findCards, orderCorners, homography, applyH, warp, autoLevels, grayscale, roundCorners, pageLayout, quadAspect
  };
})();
if (typeof self !== 'undefined') self.DniDetect = DniDetect;
