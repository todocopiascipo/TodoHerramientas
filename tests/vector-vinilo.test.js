import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// core.js y tracer.js son scripts de navegador/worker: se evalúan juntos, aislados.
const core = readFileSync(new URL('../public/apps/silhouette-corte/core.js', import.meta.url), 'utf8');
const tracer = readFileSync(new URL('../public/apps/vector-vinilo/tracer.js', import.meta.url), 'utf8');
const Tracer = new Function('self', `${core}\n${tracer}\nreturn Tracer;`)({});

// Lienzo blanco 160 × 140 px con margen de 20 px; 1 px = 0,5 mm.
// Figura: disco naranja (r=40) con un ojo negro (r=8) y un agujero blanco al centro del ojo.
const MARGIN = 20, W = 160, H = 140, MMPX = 0.5;
function sample() {
  const px = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, d = Math.hypot(x - 80, y - 70), e = Math.hypot(x - 95, y - 60);
    if (d <= 40) { px[i] = 245; px[i + 1] = 160; px[i + 2] = 30; }
    if (e <= 8) { px[i] = 20; px[i + 1] = 20; px[i + 2] = 20; }
    if (e <= 3) { px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; }
  }
  return px;
}
const OPTS = { mmPerPx: MMPX, margin: MARGIN, iw: W - 2 * MARGIN, ih: H - 2 * MARGIN, removeBg: true, tol: 40, art: 'vector', colors: 4, smooth: 0.5, speckleMm: 0.4, cut: 'figure', offsetMm: 3, single: true, joinMm: 2 };
const bbox = (loops) => loops.flat().reduce((b, [x, y]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return a / 2; };

test('separa los colores en capas apiladas de claro a oscuro', () => {
  const R = Tracer.run(sample(), W, H, OPTS);
  assert.ok(R.layers.length >= 2 && R.layers.length <= 4, `capas: ${R.layers.length}`);
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  for (let i = 1; i < R.layers.length; i++) assert.ok(lum(R.layers[i - 1].color) >= lum(R.layers[i].color));
  // la capa de abajo cubre toda la figura: disco de 80 px = 40 mm de diámetro
  const b = bbox(R.layers[0].loops);
  assert.ok(Math.abs((b.x1 - b.x0) - 40) < 1.5, `ancho ${b.x1 - b.x0}`);
  // el ojo negro es la última capa y tiene agujero: dos lazos con giro opuesto
  const eye = R.layers[R.layers.length - 1];
  assert.equal(eye.loops.length, 2);
  assert.ok(Math.sign(area(eye.loops[0])) !== Math.sign(area(eye.loops[1])));
});

test('la línea de corte rodea la figura con el desplazamiento pedido', () => {
  const R = Tracer.run(sample(), W, H, OPTS);
  assert.equal(R.cut.length, 1);
  const b = bbox(R.cut);
  // disco de 40 mm + 3 mm por lado = 46 mm
  assert.ok(Math.abs((b.x1 - b.x0) - 46) < 1.5, `ancho corte ${b.x1 - b.x0}`);
  assert.ok(Math.abs(b.x0 - (10 - 3)) < 1, `x0 ${b.x0}`); // el disco empieza a 10 mm del borde de la imagen
});

test('el SVG mide en pt, tiene grupos y trazo cian de 0,25 pt sin relleno', () => {
  const R = Tracer.run(sample(), W, H, OPTS);
  const { svg, box } = Tracer.buildSVG(R, { name: 'prueba', art: 'vector', removeBg: true, whiteBase: true, strokePt: 0.25, wMm: 60, hMm: 50 });
  assert.match(svg, /<g id="BLANCO">/);
  assert.match(svg, /<g id="ARTE">/);
  assert.match(svg, /<g id="CORTE"><path fill="none" stroke="#00AEEF" stroke-width="0.25"/);
  const m = svg.match(/width="([\d.]+)pt" height="([\d.]+)pt" viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  assert.ok(m, 'width/height en pt');
  assert.equal(m[1], m[3]);
  assert.ok(Math.abs(parseFloat(m[1]) - box.w * 72 / 25.4) < 0.01);
  assert.ok(Math.abs(box.w - (46 + 2)) < 1.6, `documento ${box.w} mm`); // corte + 1 mm de margen por lado
  assert.ok(!/NaN|Infinity/.test(svg));
});

test('sin quitar fondo + rectángulo: el corte rodea toda la imagen', () => {
  const R = Tracer.run(sample(), W, H, { ...OPTS, removeBg: false, cut: 'rect', offsetMm: 2 });
  const b = bbox(R.cut);
  assert.ok(Math.abs(b.x0 + 2) < 0.01 && Math.abs(b.x1 - 62) < 0.01, `x ${b.x0}..${b.x1}`);
  assert.ok(Math.abs(b.y0 + 2) < 0.01 && Math.abs(b.y1 - 52) < 0.01, `y ${b.y0}..${b.y1}`);
  // con fondo incluido, la capa clara (blanco) ocupa toda la imagen de 60 × 50 mm
  const lb = bbox(R.layers[0].loops);
  assert.ok(lb.x1 - lb.x0 > 58, `fondo ${lb.x1 - lb.x0}`);
});

test('sin línea de corte no se agrega el grupo CORTE ni la base blanca', () => {
  const R = Tracer.run(sample(), W, H, { ...OPTS, cut: 'none' });
  const { svg } = Tracer.buildSVG(R, { name: 'x', art: 'vector', removeBg: true, whiteBase: true, strokePt: 0.25, wMm: 60, hMm: 50 });
  assert.doesNotMatch(svg, /id="CORTE"|id="BLANCO"/);
});

test('conversión CMYK simple: negro puro a K100 y cian RGB a cian', () => {
  assert.deepEqual(Tracer.rgb2cmyk([0, 0, 0]), [0, 0, 0, 1]);
  const [c, m, y, k] = Tracer.rgb2cmyk([0, 255, 255]);
  assert.equal(c, 1); assert.equal(m, 0); assert.equal(y, 0); assert.equal(k, 0);
});

test('desplazamiento negativo: la línea de corte va por dentro del dibujo', () => {
  const R = Tracer.run(sample(), W, H, { ...OPTS, offsetMm: -2 });
  assert.equal(R.cut.length, 1);
  const b = bbox(R.cut);
  // disco de 40 mm − 2 mm por lado = 36 mm
  assert.ok(Math.abs((b.x1 - b.x0) - 36) < 1.5, `ancho corte ${b.x1 - b.x0}`);
  assert.ok(Math.abs(b.x0 - (10 + 2)) < 1, `x0 ${b.x0}`);
  // rectángulo hacia adentro
  const r = Tracer.run(sample(), W, H, { ...OPTS, removeBg: false, cut: 'rect', offsetMm: -3 });
  const rb = bbox(r.cut);
  assert.ok(Math.abs(rb.x0 - 3) < 0.01 && Math.abs(rb.x1 - 57) < 0.01, `rect x ${rb.x0}..${rb.x1}`);
});

test('la línea de corte es simple: pocos nodos y sin escalones', () => {
  const R = Tracer.run(sample(), W, H, OPTS);
  const nodes = Tracer.cutNodes(R);
  assert.ok(nodes >= 4 && nodes <= 16, `nodos ${nodes}`);
  // todos los puntos de la curva quedan cerca de un círculo de 23 mm de radio (disco + 3 mm)
  const cx = 30, cy = 25; // centro del disco en mm dentro de la imagen
  for (const [x, y] of R.cut[0]) assert.ok(Math.abs(Math.hypot(x - cx, y - cy) - 23) < 0.8, `radio ${Math.hypot(x - cx, y - cy)}`);
  // con más simplicidad, nunca más nodos
  const R2 = Tracer.run(sample(), W, H, { ...OPTS, cutSimple: 1 });
  assert.ok(Tracer.cutNodes(R2) <= nodes);
  const { svg } = Tracer.buildSVG(R, { name: 'x', art: 'vector', removeBg: true, whiteBase: true, strokePt: 0.25, wMm: 60, hMm: 50 });
  const cut = svg.match(/<g id="CORTE">[\s\S]*?<\/g>/)[0];
  assert.equal((cut.match(/C/g) || []).length - 1, nodes); // la "C" de id="CORTE" no cuenta
});
