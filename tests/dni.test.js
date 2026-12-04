import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/apps/dni/detect.js', import.meta.url), 'utf8');
const D = new Function('self', `${source}\nreturn DniDetect;`)({});

// Generador pseudoaleatorio fijo para que las pruebas sean repetibles.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Imagen sintética: fondo (liso o texturado) y tarjetas dibujadas como cuadriláteros con
// "texto" adentro. Cada tarjeta se define por sus 4 esquinas (arriba-izq, arriba-der, abajo-der, abajo-izq).
function scene({ width, height, background, noise = 0, cards, seed = 1 }) {
  const rand = rng(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const t = background === 'wood' ? 30 * Math.sin(x * 0.09 + Math.sin(y * 0.02) * 3) : 0;
      const nz = (rand() - 0.5) * noise;
      const base = background === 'white' ? [250, 250, 248] : background === 'table' ? [235 - 70 * x / width - 20 * y / height, 235 - 70 * x / width - 20 * y / height, 230 - 70 * x / width] : [120, 85, 60];
      data[o] = base[0] + t + nz; data[o + 1] = base[1] + t * 0.7 + nz; data[o + 2] = base[2] + t * 0.4 + nz; data[o + 3] = 255;
    }
  }
  for (const card of cards) {
    // Coordenadas de la tarjeta (u, v en 0..1) → imagen por homografía.
    const H = D.homography(card.corners, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
    const xs = card.corners.map((p) => p.x), ys = card.corners.map((p) => p.y);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(height, Math.ceil(Math.max(...ys))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(width, Math.ceil(Math.max(...xs))); x++) {
        const { x: u, y: v } = D.applyH(H, x + 0.5, y + 0.5);
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        // Esquinas redondeadas (radio ~3,7% del ancho).
        const ru = 0.037, rv = 0.037 * D.CARD_RATIO;
        const cu = u < ru ? ru : u > 1 - ru ? 1 - ru : u, cv = v < rv ? rv : v > 1 - rv ? 1 - rv : v;
        if (((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 > 1) continue;
        let c = card.color;
        // Foto a la izquierda y renglones de texto a la derecha.
        if (u > 0.05 && u < 0.34 && v > 0.2 && v < 0.8) c = [90, 80, 75]; // foto de 25 × 32 mm
        else if (u > 0.4 && u < 0.92 && v > 0.25 && v < 0.9 && Math.floor(v * 22) % 3 === 0 && Math.floor(u * 40) % 5 !== 0) c = [40, 40, 60];
        const o = (y * width + x) * 4;
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
      }
    }
  }
  return { data, width, height };
}

const rotRect = (cx, cy, w, h, deg) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c }));
};

function assertCorners(found, expected, tol, msg) {
  // Se acepta cualquier rotación del orden (la tarjeta puede quedar girada 180°).
  let best = Infinity;
  for (let k = 0; k < 4; k++) {
    const err = Math.max(...expected.map((p, i) => Math.hypot(p.x - found[(i + k) % 4].x, p.y - found[(i + k) % 4].y)));
    best = Math.min(best, err);
  }
  assert.ok(best <= tol, `${msg}: error de ${best.toFixed(1)} px (máx. ${tol})`);
}

test('foto de celular: tarjeta torcida sobre una mesa texturada', () => {
  const corners = rotRect(400, 300, 480, 480 / D.CARD_RATIO, 12);
  const img = scene({ width: 800, height: 600, background: 'wood', noise: 20, cards: [{ corners, color: [205, 215, 228] }] });
  const cards = D.findCards(img);
  assert.equal(cards.length, 1);
  assertCorners(cards[0].corners, corners, 6, 'esquinas');
});

test('foto con perspectiva (la tarjeta se ve como un trapecio)', () => {
  const corners = [{ x: 210, y: 140 }, { x: 610, y: 160 }, { x: 680, y: 470 }, { x: 150, y: 440 }];
  const img = scene({ width: 800, height: 600, background: 'wood', noise: 16, cards: [{ corners, color: [230, 226, 210] }] });
  const cards = D.findCards(img);
  assert.equal(cards.length, 1);
  assertCorners(cards[0].corners, corners, 7, 'esquinas');
});

test('mesa clara con luz despareja y tarjeta clara', () => {
  const corners = [{ x: 230, y: 150 }, { x: 600, y: 180 }, { x: 640, y: 430 }, { x: 190, y: 420 }];
  const img = scene({ width: 800, height: 600, background: 'table', noise: 14, cards: [{ corners, color: [205, 214, 230] }] });
  const cards = D.findCards(img);
  assert.equal(cards.length, 1);
  assertCorners(cards[0].corners, corners, 7, 'esquinas');
});

test('escaneo: una hoja con frente y dorso, en orden de lectura', () => {
  const front = rotRect(300, 230, 260, 260 / D.CARD_RATIO, 1.5);
  const back = rotRect(310, 560, 260, 260 / D.CARD_RATIO, -2);
  const img = scene({ width: 600, height: 848, background: 'white', noise: 4, cards: [
    { corners: back, color: [214, 226, 236] },
    { corners: front, color: [222, 230, 240] }
  ] });
  const cards = D.findCards(img);
  assert.equal(cards.length, 2);
  assertCorners(cards[0].corners, front, 5, 'frente');
  assertCorners(cards[1].corners, back, 5, 'dorso');
});

test('escaneo de una sola cara en una hoja completa', () => {
  const corners = rotRect(180, 160, 250, 250 / D.CARD_RATIO, 0);
  const img = scene({ width: 600, height: 848, background: 'white', noise: 3, cards: [{ corners, color: [226, 232, 238] }] });
  const cards = D.findCards(img);
  assert.equal(cards.length, 1);
  assertCorners(cards[0].corners, corners, 5, 'esquinas');
});

test('esquinas ordenadas con el lado largo arriba', () => {
  const portrait = rotRect(100, 100, 100, 60, 90); // tarjeta parada
  const q = D.orderCorners(portrait);
  const top = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), side = Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y);
  assert.ok(top > side);
  const flat = D.orderCorners(rotRect(100, 100, 100, 60, 3).reverse());
  assert.ok(flat[0].x < flat[1].x && flat[0].y < flat[3].y, 'arriba-izquierda primero, sentido horario');
});

test('enderezado: la homografía lleva las esquinas al rectángulo de salida', () => {
  const corners = [{ x: 10, y: 20 }, { x: 110, y: 15 }, { x: 120, y: 80 }, { x: 5, y: 70 }];
  const H = D.homography([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 126 }, { x: 0, y: 126 }], corners);
  const p = D.applyH(H, 200, 126);
  assert.ok(Math.abs(p.x - 120) < 1e-6 && Math.abs(p.y - 80) < 1e-6);
  const src = scene({ width: 140, height: 100, background: 'white', cards: [{ corners, color: [200, 30, 30] }] });
  const out = D.warp(src, corners, 200, 126, 2);
  const at = (x, y) => Array.from(out.data.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 3));
  assert.deepEqual(at(100, 8).map((v) => Math.round(v / 10)), [20, 3, 3], 'el color de la tarjeta llena la salida');
});

test('hoja A4: frente y dorso a tamaño DNI, centrados y sin superponerse', () => {
  const l = D.pageLayout();
  assert.equal(l.size.w, 85.6);
  assert.equal(l.size.h, 54);
  const [a, b] = l.slots;
  assert.ok(Math.abs(a.x + l.size.w / 2 - 105) < 1e-9, 'centrado horizontal');
  assert.ok(b.y >= a.y + l.size.h, 'el dorso va debajo del frente');
  const side = D.pageLayout({ arrangement: 'side' });
  assert.ok(side.slots[1].x >= side.slots[0].x + 85.6);
  assert.ok(side.slots[1].x + 85.6 <= 210, 'entra a lo ancho');
  const centered = D.pageLayout({ arrangement: 'stack-center', size: { w: 90, h: 56.8 } });
  assert.ok(Math.abs(centered.slots[0].y - (297 - centered.slots[1].y - 56.8)) < 1e-9, 'centrado vertical');
});
