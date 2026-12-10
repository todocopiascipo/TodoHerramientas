import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// core.js es un script de navegador/worker (define `Core` global): se evalúa aislado.
const source = readFileSync(new URL('../public/apps/silhouette-corte/core.js', import.meta.url), 'utf8');
const Core = new Function('self', `${source}\nreturn Core;`)({});

// Hoja blanca de 200 × 120 px (1 px = 1 mm) con figuras rojas.
function sheet(shapes) {
  const w = 200, h = 120, px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (shapes.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r)) {
      const i = (y * w + x) * 4; px[i] = 200; px[i + 1] = 30; px[i + 2] = 40;
    }
  }
  return { px, w, h };
}
const OPTS = { mmPerPx: 1, offsetMm: 3, joinMm: 2, gapMm: 1, tol: 40, smooth: 0.5, minPieceMm2: 4, mainFrac: 0.15, count: 0 };
const bbox = (poly) => poly.reduce((b, [x, y]) => ({
  x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y)
}), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });

// Tres stickers; el primero tiene un "corazón" suelto a ~1,5 mm.
const SHAPES = [[40, 60, 22], [62, 45, 3], [105, 60, 22], [165, 60, 22]];

test('detecta cada sticker y une los adornos cercanos', () => {
  const { px, w, h } = sheet(SHAPES);
  const r = Core.process(px, w, h, OPTS);
  assert.equal(r.contours.length, 3);
});

test('el corte rodea la figura con el desplazamiento pedido', () => {
  const { px, w, h } = sheet([[100, 60, 25]]);
  const [poly] = Core.process(px, w, h, OPTS).contours;
  const b = bbox(poly);
  const radius = (b.x1 - b.x0) / 2;
  assert.ok(Math.abs(radius - 28) < 1.5, `radio ${radius}`);
  for (const [x, y] of poly) assert.ok(Math.hypot(x - 100, y - 60) > 25.5, 'el corte no toca la figura');
});

test('con cantidad fija agrupa las piezas más cercanas', () => {
  const { px, w, h } = sheet(SHAPES);
  assert.equal(Core.process(px, w, h, { ...OPTS, count: 2 }).contours.length, 2);
  assert.equal(Core.process(px, w, h, { ...OPTS, count: 4 }).contours.length, 4);
});

test('los cortes de stickers vecinos no se tocan', () => {
  const { px, w, h } = sheet(SHAPES);
  const polys = Core.process(px, w, h, OPTS).contours;
  const [a, b] = polys.map(bbox).sort((p, q) => p.x0 - q.x0);
  assert.ok(b.x0 - a.x1 >= OPTS.gapMm - 0.5, `separación ${b.x0 - a.x1}`);
});

test('DXF R12 con polilíneas cerradas en milímetros', () => {
  const dxf = Core.toDXF([[[0, 0], [10, 0], [10, 5]]], 'mm');
  const lines = dxf.split('\r\n');
  assert.equal(lines[1], 'SECTION');
  assert.ok(dxf.includes('AC1009'));
  assert.equal(lines.filter((l) => l === 'VERTEX').length, 3);
  assert.equal(lines[lines.indexOf('POLYLINE') + 12], '1'); // flag 70 = cerrada
  assert.ok(dxf.trimEnd().endsWith('EOF'));
  assert.ok(Core.toDXF([[[25.4, 0], [0, 25.4], [0, 0]]], 'in').includes('\r\n1.0000\r\n'));
});

// ===================== Exportación a Bladework =====================
const bwSource = readFileSync(new URL('../public/apps/silhouette-corte/bladework.js', import.meta.url), 'utf8');
const Bladework = new Function('self', `${bwSource}\nreturn Bladework;`)({});

// Misma regla que usa Bladework para avisar "in the dead zones of the registration marks":
// 4 marcas en L, a 10 mm del borde y de 20 mm de largo, sobre A4.
function enZonaProhibida(x, y) {
  const i = 10, L = 20, W = 210, H = 297;
  const dentro = x >= i && x <= W - i && y >= i && y <= H - i;
  const [izq, arr, der, aba] = [x < i + L, y < i + L, x > W - i - L, y > H - i - L];
  return !dentro || (izq && arr) || (der && arr) || (izq && aba) || (der && aba);
}
const cuadrado = (x, y, l) => ({ poly: [[x, y], [x + l, y], [x + l, y + l], [x, y + l]], box: { x0: x, y0: y, x1: x + l, y1: y + l }, href: 'data:image/png;base64,AA==' });

test('Bladework: proyecto con mat 12×12, hoja A4 y marcas de registro', () => {
  const out = Bladework.build({ name: 'prueba', w: 100, h: 50, stickers: [cuadrado(0, 0, 50), cuadrado(50, 0, 50)] });
  const doc = JSON.parse(out.text);
  assert.equal(doc.format, 'bladework-project');
  assert.equal(doc.version, 1);
  assert.equal(doc.document.matId, '12x12');
  assert.deepEqual(doc.document.sheet, { widthMm: 210, heightMm: 297 });
  assert.deepEqual(doc.document.registration, { pageWidth: 210, pageHeight: 297, count: 4, inset: 10 });
  assert.equal(doc.document.shapes.length, 2);
  for (const g of doc.document.shapes) {
    assert.equal(g.kind, 'group');
    assert.deepEqual(g.children.map((c) => c.kind), ['image', 'path']);
    assert.equal(g.children[1].segments.at(-1).type, 'Z');
  }
  assert.equal(out.fit.scale, 1); // 10 × 5 cm entra a tamaño real
});

test('Bladework: ni cortes ni esquinas de imagen caen en las zonas de las marcas', () => {
  // Diseño casi del tamaño de la hoja, con stickers en las cuatro esquinas.
  const stickers = [cuadrado(0, 0, 40), cuadrado(150, 0, 40), cuadrado(0, 230, 40), cuadrado(150, 230, 40), cuadrado(75, 115, 40)];
  const out = Bladework.build({ name: 'esquinas', w: 190, h: 270, stickers });
  assert.ok(out.fit.scale < 1, 'tiene que achicarse para no tapar las marcas');
  for (const g of JSON.parse(out.text).document.shapes) {
    const [img, cut] = g.children;
    const [x, y] = img.transform.slice(4);
    const puntos = [[x, y], [x + img.width, y], [x, y + img.height], [x + img.width, y + img.height],
      ...cut.segments.filter((s) => s.to).map((s) => [s.to.x, s.to.y])];
    for (const [px, py] of puntos) assert.ok(!enZonaProhibida(px, py), `(${px}, ${py}) en zona prohibida`);
  }
});

test('Bladework: si no entra en la A4 ni achicado, no genera archivo', () => {
  assert.equal(Bladework.build({ name: 'x', w: 2000, h: 20, stickers: [cuadrado(0, 0, 20)] }), null);
});
