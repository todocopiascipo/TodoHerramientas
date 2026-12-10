// ===== Vectorizador para vinilo: colores planos + contorno de corte con desplazamiento =====
// Usa el núcleo de Contorno Silhouette (../silhouette-corte/core.js, global `Core`) para
// detectar el fondo y calcular la línea de corte; acá se agrega el trazado a color y el SVG.
var Tracer = (() => {
  const CoreRef = () => (typeof Core !== 'undefined' ? Core : self.Core);

  // ---------- Cuantización de colores (median cut + k-means) ----------
  function quantize(rgba, mask, k) {
    const N = mask.length;
    let total = 0; for (let i = 0; i < N; i++) total += mask[i];
    if (!total) return { palette: [], idx: new Int16Array(N).fill(-1) };
    const stride = Math.max(1, Math.floor(total / 80000));
    const sample = []; let seen = 0;
    for (let i = 0; i < N; i++) if (mask[i] && (seen++ % stride === 0)) sample.push([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]);
    // median cut: partir siempre la caja con mayor rango × cantidad
    let boxes = [sample];
    while (boxes.length < k) {
      let bi = -1, bs = 0, bc = 0;
      boxes.forEach((b, j) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) {
          let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; }
          const score = (hi - lo) * Math.sqrt(b.length);
          if (score > bs) { bs = score; bi = j; bc = c; }
        }
      });
      if (bi < 0 || bs === 0) break;
      const b = boxes[bi].sort((p, q) => p[bc] - q[bc]), m = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, m), b.slice(m));
    }
    let pal = boxes.map(b => { const s = [0, 0, 0]; for (const p of b) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map(v => v / b.length); });
    // k-means sobre la muestra
    for (let it = 0; it < 6; it++) {
      const acc = pal.map(() => [0, 0, 0, 0]);
      for (const p of sample) { const j = nearest(pal, p[0], p[1], p[2]); const a = acc[j]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++; }
      pal = pal.map((c, j) => acc[j][3] ? [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]] : c);
    }
    // unir colores casi iguales
    const merged = [];
    for (const c of pal) if (!merged.some(m => (m[0] - c[0]) ** 2 + (m[1] - c[1]) ** 2 + (m[2] - c[2]) ** 2 < 100)) merged.push(c);
    pal = merged.map(c => c.map(v => Math.round(v)));
    const idx = new Int16Array(N).fill(-1);
    for (let i = 0; i < N; i++) if (mask[i]) idx[i] = nearest(pal, rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    return { palette: pal, idx };
  }
  function nearest(pal, r, g, b) {
    let bj = 0, bd = Infinity;
    for (let j = 0; j < pal.length; j++) { const c = pal[j], d = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2; if (d < bd) { bd = d; bj = j; } }
    return bj;
  }
  const lum = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

  // Filtro de mayoría 3×3: elimina píxeles sueltos (ruido JPG) sin mover bordes.
  function despeckle(idx, w, h) {
    const out = Int16Array.from(idx), cnt = new Map();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, v = idx[i]; if (v < 0) continue;
      let same = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (idx[i + dy * w + dx] === v) same++;
      if (same > 2) continue;
      cnt.clear(); let bv = v, bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = idx[i + dy * w + dx]; if (u < 0) continue; const c = (cnt.get(u) || 0) + 1; cnt.set(u, c); if (c > bc) { bc = c; bv = u; } }
      out[i] = bv;
    }
    return out;
  }

  // ---------- Contornos de una máscara binaria ----------
  function bilinear(f, w, h, x, y) {
    x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y));
    const x0 = x | 0, y0 = y | 0, tx = x - x0, ty = y - y0, i = y0 * w + x0;
    return (f[i] * (1 - tx) + f[i + 1] * tx) * (1 - ty) + (f[i + w] * (1 - tx) + f[i + w + 1] * tx) * ty;
  }
  // Orienta el lazo para que el relleno quede siempre del mismo lado: así contornos
  // exteriores y agujeros tienen giro opuesto y la regla "nonzero" también los respeta.
  function orient(loop, f, w, h) {
    const n = loop.length, order = [];
    for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n]; order.push([Math.hypot(b[0] - a[0], b[1] - a[1]), i]); }
    order.sort((p, q) => q[0] - p[0]);
    let vote = 0;
    for (const [len, i] of order.slice(0, 9)) {
      if (len < 1e-6) continue;
      const a = loop[i], b = loop[(i + 1) % n], nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      vote += bilinear(f, w, h, mx + nx * 0.6, my + ny * 0.6) - bilinear(f, w, h, mx - nx * 0.6, my - ny * 0.6);
    }
    return vote < 0 ? loop.slice().reverse() : loop;
  }
  // Lazos de la máscara (recortada a su caja), en coordenadas de píxel de la imagen.
  function traceMask(m, w, h, o) {
    const C = CoreRef();
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) if (m[r + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (x1 < 0) return [];
    const pad = 4 + o.blur * 3, bx = x0 - pad, by = y0 - pad, bw = x1 - x0 + 1 + 2 * pad, bh = y1 - y0 + 1 + 2 * pad;
    let f = new Float32Array(bw * bh);
    for (let yy = 0; yy < bh; yy++) { const y = by + yy; if (y < 0 || y >= h) continue; for (let xx = 0; xx < bw; xx++) { const x = bx + xx; if (x >= 0 && x < w && m[y * w + x]) f[yy * bw + xx] = 1; } }
    if (o.blur >= 1) f = C.boxBlur(f, bw, bh, o.blur);
    for (let x = 0; x < bw; x++) { f[x] = 0; f[(bh - 1) * bw + x] = 0; }
    for (let y = 0; y < bh; y++) { f[y * bw] = 0; f[y * bw + bw - 1] = 0; }
    const out = [];
    for (const lp of C.marching(f, bw, bh, 0.5)) {
      if (Math.abs(C.polyArea(lp)) < o.minArea) continue;
      const s = C.rdp(lp, o.eps);
      if (s.length < 3) continue;
      out.push(orient(s, f, bw, bh).map(([x, y]) => [x + bx, y + by]));
    }
    return out;
  }

  /**
   * Procesa la imagen de trabajo (con margen blanco alrededor).
   * opts: { mmPerPx, margin, iw, ih (tamaño de la imagen dentro del lienzo), removeBg, tol,
   *         art: 'vector'|'image', colors, smooth (0..1), speckleMm,
   *         cut: 'figure'|'rect'|'none', offsetMm, single, joinMm }
   * Devuelve geometría en mm con origen en la esquina superior izquierda de la imagen.
   */
  function run(rgba, w, h, o, progress = () => {}) {
    const C = CoreRef(), N = w * h, k = 1 / o.mmPerPx;
    const toMm = loops => loops.map(lp => lp.map(([x, y]) => [(x + 0.5 - o.margin) * o.mmPerPx, (y + 0.5 - o.margin) * o.mmPerPx]));
    progress(0.03, 'Quitando el fondo');
    const bg = C.backgroundMask(rgba, w, h, o.tol);
    const inImg = i => { const x = i % w, y = (i / w) | 0; return x >= o.margin && y >= o.margin && x < o.margin + o.iw && y < o.margin + o.ih; };
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) mask[i] = (o.removeBg ? !bg[i] : inImg(i)) ? 1 : 0;

    let layers = [];
    if (o.art === 'vector') {
      progress(0.1, 'Separando colores');
      const q = quantize(rgba, mask, Math.max(2, Math.min(40, o.colors | 0)));
      const idx = o.smooth > 0.15 ? despeckle(q.idx, w, h) : q.idx;
      // capas de claro a oscuro; cada capa cubre también lo que pintan las de arriba => sin huecos
      const order = q.palette.map((c, j) => j).sort((a, b) => lum(q.palette[b]) - lum(q.palette[a]));
      const rank = new Int16Array(q.palette.length); order.forEach((j, r) => { rank[j] = r; });
      const blur = o.smooth > 0.66 ? 2 : o.smooth > 0.05 ? 1 : 0;
      const tr = { blur, eps: 0.35 + 1.2 * o.smooth, minArea: Math.max(3, (o.speckleMm * k) ** 2) };
      const m = new Uint8Array(N);
      order.forEach((j, r) => {
        progress(0.15 + 0.55 * r / order.length, `Trazando color ${r + 1} de ${order.length}`);
        let any = 0;
        for (let i = 0; i < N; i++) { const v = idx[i]; const on = v >= 0 && rank[v] >= r; m[i] = on ? 1 : 0; if (v === j) any = 1; }
        if (!any) return;
        const loops = traceMask(m, w, h, tr);
        if (loops.length) layers.push({ color: q.palette[j], loops: toMm(loops) });
      });
    }

    let cut = [];
    if (o.cut === 'figure') {
      progress(0.72, 'Calculando la línea de corte');
      const r = C.process(rgba, w, h, {
        mmPerPx: o.mmPerPx, offsetMm: Math.max(0.01, o.offsetMm), joinMm: o.joinMm, gapMm: 1, tol: o.tol,
        smooth: 0.6, minPieceMm2: 6, mainFrac: 0.15, count: o.single ? 1 : 0,
        progress: (p, l) => progress(0.72 + 0.25 * p, l)
      });
      cut = toMm(r.contours.map(lp => lp.map(([x, y]) => [x, y])));
    } else if (o.cut === 'rect') {
      const d = o.offsetMm, W = o.iw * o.mmPerPx, H = o.ih * o.mmPerPx, rr = Math.min(d, W / 2, H / 2), pts = [];
      // rectángulo de la imagen agrandado `d` mm, con esquinas redondeadas de radio `d`
      const corners = [[W, H, 0], [0, H, 90], [0, 0, 180], [W, 0, 270]];
      for (const [cx, cy, a0] of corners) for (let s = 0; s <= 8; s++) { const a = (a0 + s * 90 / 8) * Math.PI / 180; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      cut = [pts];
    }
    // caja de la figura (para el tamaño del documento)
    let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
    for (let i = 0; i < N; i++) if (mask[i]) { const x = i % w, y = (i / w) | 0; if (x < fx0) fx0 = x; if (x > fx1) fx1 = x; if (y < fy0) fy0 = y; if (y > fy1) fy1 = y; }
    const fgBox = fx1 < 0 ? null : { x0: (fx0 - o.margin) * o.mmPerPx, y0: (fy0 - o.margin) * o.mmPerPx, x1: (fx1 + 1 - o.margin) * o.mmPerPx, y1: (fy1 + 1 - o.margin) * o.mmPerPx };
    progress(1, 'Listo');
    return { layers, cut, fgBox, bg: o.removeBg ? bg : null };
  }

  // ---------- Salida ----------
  const n3 = v => { const s = v.toFixed(3); return s.indexOf('.') < 0 ? s : s.replace(/0+$/, '').replace(/\.$/, ''); };
  // Polígono cerrado -> curvas Bézier (Catmull-Rom); los vértices con giro fuerte quedan como esquina.
  function pathD(loops, sc, dx, dy) {
    let d = '';
    const cornerCos = Math.cos(65 * Math.PI / 180);
    for (const raw of loops) {
      const P = raw.map(([x, y]) => [(x - dx) * sc, (y - dy) * sc]), n = P.length;
      if (n < 3) continue;
      const corner = P.map((p, i) => {
        const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
        const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
        const L = Math.hypot(ux, uy) * Math.hypot(vx, vy); return L > 0 && (ux * vx + uy * vy) / L < cornerCos;
      });
      const tan = P.map((p, i) => {
        if (corner[i]) return [0, 0];
        const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
      });
      d += 'M' + n3(P[0][0]) + ' ' + n3(P[0][1]);
      for (let i = 0; i < n; i++) {
        const p = P[i], q = P[(i + 1) % n], t0 = tan[i], t1 = tan[(i + 1) % n];
        // limitar la tangente al largo del tramo para que no haga rulos
        const seg = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const lim = (t) => { const L = Math.hypot(t[0], t[1]), mx = seg * 0.45; return L > mx ? [t[0] * mx / L, t[1] * mx / L] : t; };
        const a = lim(t0), b = lim(t1);
        d += 'C' + n3(p[0] + a[0]) + ' ' + n3(p[1] + a[1]) + ' ' + n3(q[0] - b[0]) + ' ' + n3(q[1] - b[1]) + ' ' + n3(q[0]) + ' ' + n3(q[1]);
      }
      d += 'Z';
    }
    return d;
  }
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
  const PT = 72 / 25.4; // pt por mm
  const CUT_RGB = '#00AEEF'; // equivalente RGB de C100 M0 Y0 K0

  // Caja final del documento en mm (corte + arte + margen).
  function docBox(R, o) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (const lp of R.cut) for (const [x, y] of lp) add(x, y);
    if (o.art === 'image' && !o.removeBg) { add(0, 0); add(o.wMm, o.hMm); }
    else if (R.fgBox) { add(R.fgBox.x0, R.fgBox.y0); add(R.fgBox.x1, R.fgBox.y1); }
    if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = o.wMm; y1 = o.hMm; }
    const m = 1;
    return { x0: x0 - m, y0: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  }

  /**
   * SVG en puntos (1 unidad = 1 pt, como lo interpreta Illustrator).
   * o: { name, art, removeBg, whiteBase, strokePt, wMm, hMm, imageHref }
   */
  function buildSVG(R, o) {
    const B = docBox(R, o), W = B.w * PT, H = B.h * PT;
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8"?>');
    L.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${n3(W)}pt" height="${n3(H)}pt" viewBox="0 0 ${n3(W)} ${n3(H)}">`);
    L.push(`<title>${esc(o.name || 'vector')}</title>`);
    if (o.whiteBase && R.cut.length) L.push(`<g id="BLANCO"><path fill="#FFFFFF" fill-rule="nonzero" d="${pathD(R.cut, PT, B.x0, B.y0)}"/></g>`);
    if (o.art === 'vector') {
      L.push('<g id="ARTE">');
      for (const ly of R.layers) L.push(`<path fill="${hex(ly.color)}" fill-rule="evenodd" d="${pathD(ly.loops, PT, B.x0, B.y0)}"/>`);
      L.push('</g>');
    } else if (o.imageHref) {
      L.push(`<g id="ARTE"><image x="${n3(-B.x0 * PT)}" y="${n3(-B.y0 * PT)}" width="${n3(o.wMm * PT)}" height="${n3(o.hMm * PT)}" preserveAspectRatio="none" xlink:href="${o.imageHref}" href="${o.imageHref}"/></g>`);
    }
    if (R.cut.length) L.push(`<g id="CORTE"><path fill="none" stroke="${CUT_RGB}" stroke-width="${n3(o.strokePt)}" stroke-linejoin="round" stroke-linecap="round" stroke-miterlimit="4" d="${pathD(R.cut, PT, B.x0, B.y0)}"/></g>`);
    L.push('</svg>');
    return { svg: L.join('\n'), box: B };
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // RGB -> CMYK simple (para el PDF; el corte sí va en C100 exacto).
  function rgb2cmyk([r, g, b]) {
    r /= 255; g /= 255; b /= 255; const kk = 1 - Math.max(r, g, b);
    if (kk >= 0.999) return [0, 0, 0, 1];
    return [(1 - r - kk) / (1 - kk), (1 - g - kk) / (1 - kk), (1 - b - kk) / (1 - kk), kk];
  }
  function nodeCount(R) { let n = 0; for (const l of R.layers) for (const lp of l.loops) n += lp.length; for (const lp of R.cut) n += lp.length; return n; }

  return { run, quantize, traceMask, pathD, buildSVG, docBox, rgb2cmyk, nodeCount, PT, CUT_RGB };
})();
if (typeof self !== 'undefined') self.Tracer = Tracer;
