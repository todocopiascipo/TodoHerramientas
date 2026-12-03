import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/apps/auto-poster/poster.js', import.meta.url), 'utf8');
const Poster = new Function('self', `${source}\nreturn Poster;`)({});
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`);

test('margen de 5 mm: área útil de cada hoja A4 y A3', () => {
  const [a4] = Poster.layouts({ img: { width: 1000, height: 1414 }, paper: 'a4', sheets: 2 }).filter((l) => l.orientation === 'portrait');
  near(a4.tileW, 200, 'ancho útil A4');
  near(a4.tileH, 287, 'alto útil A4');
  const [a3] = Poster.layouts({ img: { width: 1000, height: 1414 }, paper: 'a3', sheets: 2 }).filter((l) => l.orientation === 'portrait');
  near(a3.tileW, 287, 'ancho útil A3');
  near(a3.tileH, 410, 'alto útil A3');
});

test('2, 4 y 6 hojas: todas las grillas posibles, en vertical y horizontal', () => {
  const img = { width: 3000, height: 2000 };
  const grids = (n) => Poster.layouts({ img, sheets: n }).map((l) => `${l.cols}x${l.rows}`).sort();
  assert.deepEqual([...new Set(grids(2))], ['1x2', '2x1']);
  assert.deepEqual([...new Set(grids(4))], ['1x4', '2x2', '4x1']);
  assert.deepEqual([...new Set(grids(6))], ['1x6', '2x3', '3x2', '6x1']);
  assert.equal(Poster.layouts({ img, sheets: 6 }).length, 8);
});

test('la primera opción es la que deja la imagen más grande', () => {
  const all = Poster.layouts({ img: { width: 3000, height: 4000 }, paper: 'a4', sheets: 6 });
  const area = (l) => l.imageW * l.imageH;
  assert.ok(all.every((l) => area(all[0]) >= area(l) - 1e-6));
  // Foto vertical 3:4 en 6 A4: 2 × 3 hojas horizontales → 45 × 60 cm.
  assert.equal(`${all[0].cols}x${all[0].rows}-${all[0].orientation}`, '2x3-landscape');
  near(Math.round(all[0].imageW), 450, 'ancho del póster');
  near(Math.round(all[0].imageH), 600, 'alto del póster');
});

test('imagen completa: no se deforma y queda centrada dentro del póster', () => {
  for (const l of Poster.layouts({ img: { width: 1600, height: 900 }, sheets: 4 })) {
    near(l.imageW / l.imageH, 1600 / 900, 'proporción');
    assert.ok(l.imageW <= l.posterW + 1e-6 && l.imageH <= l.posterH + 1e-6);
    near(l.imageX, (l.posterW - l.imageW) / 2, 'centrado X');
    near(l.imageY, (l.posterH - l.imageH) / 2, 'centrado Y');
  }
});

test('llenar las hojas: la imagen cubre todo el póster', () => {
  for (const l of Poster.layouts({ img: { width: 1600, height: 900 }, sheets: 6, fit: 'cover' })) {
    assert.ok(l.imageW >= l.posterW - 1e-6 && l.imageH >= l.posterH - 1e-6);
  }
});

test('las hojas cubren el póster sin huecos ni superposición', () => {
  const [l] = Poster.layouts({ img: { width: 2000, height: 3000 }, sheets: 6 });
  const tiles = Poster.tiles(l);
  assert.equal(tiles.length, 6);
  assert.deepEqual(tiles.map((t) => t.index), [1, 2, 3, 4, 5, 6]);
  const total = tiles.reduce((s, t) => s + t.width * t.height, 0);
  near(total, l.posterW * l.posterH, 'suma de áreas');
  for (const t of tiles) {
    if (t.col < l.cols) near(tiles.find((u) => u.row === t.row && u.col === t.col + 1).x, t.x + t.width, 'vecina derecha');
    if (t.row < l.rows) near(tiles.find((u) => u.col === t.col && u.row === t.row + 1).y, t.y + t.height, 'vecina de abajo');
  }
});

test('superposición: cada hoja repite la franja pedida de la siguiente', () => {
  const [l] = Poster.layouts({ img: { width: 2000, height: 2000 }, sheets: 4, overlap: 10 });
  const tiles = Poster.tiles(l);
  near(tiles[1].x, tiles[0].x + tiles[0].width - 10, 'franja horizontal');
  near(tiles[2].y, tiles[0].y + tiles[0].height - 10, 'franja vertical');
  near(l.posterW, 2 * l.tileW - 10, 'ancho total');
});

test('cada hoja sabe dónde dibujar la imagen respecto de su área útil', () => {
  const [l] = Poster.layouts({ img: { width: 1000, height: 1000 }, sheets: 2 });
  for (const t of Poster.tiles(l)) {
    near(t.imageX, l.imageX - t.x, 'x relativa');
    near(t.imageY, l.imageY - t.y, 'y relativa');
  }
});
