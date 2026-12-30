import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFDict, degrees, rgb, decodePDFRawStream } from 'pdf-lib';
import {
  A4, MM_PER_PT, PRESETS, DEFAULT_SETTINGS, DEFAULT_PRINTERS, DEFAULT_ASSIGNMENT,
  normalizeSettings, applyPreset, choosePaper, presetFor, matchingPreset, parseRange, selectPages, sizeName,
  planSheets, sideItems, sideRotation, composeSheetFace, pickPrinter, incompatibility, duplexMode,
  printJobs, summarize, price, warnings
} from '../src/imprimir/core.js';
import { buildPrintPdf, A4_PT } from '../src/imprimir/pdf.js';

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.01, `${message || ''} ${actual} != ${expected}`);
const portrait = { w: 210, h: 297 };
const landscape = { w: 297, h: 210 };
const pagesOf = (count, size = portrait) => Array.from({ length: count }, () => ({ ...size }));
const preset = (id, extra = {}) => normalizeSettings({ ...applyPreset(DEFAULT_SETTINGS, id), ...extra });
const range = (count) => Array.from({ length: count }, (_, index) => index);

test('exactly six presets, in the plan order, all with at most 2 per side', () => {
  assert.deepEqual(PRESETS.map((item) => item.id), ['bns', 'bnd', 'lector', 'cs', 'cd', 'esp']);
  for (const item of PRESETS) {
    const settings = preset(item.id);
    assert.ok(settings.nup <= 2);
    assert.equal(matchingPreset(settings), item.id);
  }
  assert.equal(normalizeSettings({ nup: 4 }).nup, 2);
});

test('2 per side forces fit to A4; AutoFigu files are locked to real size, no margin, 1 per side', () => {
  assert.equal(normalizeSettings({ nup: 2, fit: 'real' }).fit, 'fit');
  const locked = normalizeSettings({ locked: true, nup: 2, fit: 'fit', margin: true });
  assert.deepEqual([locked.fit, locked.margin, locked.nup], ['real', false, 1]);
});

test('special paper: chambril switches to tray 1, the rest to bypass; adhesive is simplex only', () => {
  const special = preset('esp');
  assert.deepEqual([special.paper, special.tray], ['ilus', 'bypass']);
  const cham = choosePaper(special, 'cham');
  assert.equal(cham.tray, 'b1');
  assert.equal(normalizeSettings({ ...cham, tray: 'bypass' }).tray, 'bypass', 'the tray can still be changed by hand');
  assert.equal(choosePaper({ ...special, duplex: true }, 'adh').duplex, false);
  assert.equal(choosePaper(special, 'ilus').tray, 'bypass');
});

test('page range parsing and thumbnail removal', () => {
  assert.equal(parseRange('', 10), null);
  assert.deepEqual([...parseRange('1-3, 5, 8-', 10)].sort((a, b) => a - b), [0, 1, 2, 4, 7, 8, 9]);
  assert.deepEqual([...parseRange('4-2 99 x', 5)].sort(), [1, 2, 3]);
  assert.deepEqual(selectPages(6, '2-5', [3]), [1, 2, 4]);
  assert.deepEqual(selectPages(3), [0, 1, 2]);
});

test('size detection', () => {
  const mm = (w, h) => sizeName(w * MM_PER_PT, h * MM_PER_PT);
  assert.equal(mm(595.28, 841.89), 'A4');
  assert.equal(mm(841.89, 595.28), 'A4');
  assert.equal(mm(612, 792), 'Carta');
  assert.equal(mm(612, 1008), 'Oficio');
  assert.equal(sizeName(216, 340), 'Oficio');
  assert.equal(sizeName(148, 210), 'A5');
  assert.equal(sizeName(100, 100), '100 × 100 mm');
});

test('counts pages, sides and sheets; odd sides leave the last back blank', () => {
  const cases = [
    ['bns', 5, 1, [5, 5, 5]],
    ['bnd', 5, 1, [5, 5, 3]],
    ['lector', 5, 1, [5, 3, 2]],
    ['lector', 8, 3, [8, 12, 6]],
    ['cd', 4, 2, [4, 8, 4]]
  ];
  for (const [id, pages, copies, expected] of cases) {
    const settings = preset(id, { copies });
    const plan = planSheets(range(pages), settings);
    const counts = summarize(range(pages), plan, settings);
    assert.deepEqual([counts.pages, counts.sides, counts.sheets], expected, `${id} ${pages} pages × ${copies}`);
  }
  const { sheets } = planSheets(range(5), preset('bnd'));
  assert.equal(sheets[2].back, null);
});

test('each copy starts on a new sheet', () => {
  const settings = preset('bnd', { copies: 2 });
  const { sheets } = planSheets(range(3), settings);
  const { mode, jobs } = printJobs(sheets, settings, DEFAULT_PRINTERS.find((p) => p.id === 'ricoh-430'));
  assert.equal(mode, 'auto');
  assert.deepEqual(jobs[0].faces.map((face) => face.side), [[0], [1], [2], null, [0], [1], [2], null]);
});

test('back rotation: long edge turns landscape backs −90°, short edge (Plan lector) keeps +90°', () => {
  const portraitLayout = sideItems([portrait], [0], preset('bnd')).layout;
  const landscapeLayout = sideItems([landscape], [0], preset('bnd')).layout;
  assert.equal(sideRotation(portraitLayout, true, 'long'), 0);
  assert.equal(sideRotation(landscapeLayout, false, 'long'), 90);
  assert.equal(sideRotation(landscapeLayout, true, 'long'), -90);
  const pages = pagesOf(4);
  const lector = preset('lector');
  assert.equal(composeSheetFace(pages, [0, 1], lector, false).rotation, 90);
  assert.equal(composeSheetFace(pages, [2, 3], lector, true).rotation, 90);
  const bnd = preset('bnd');
  assert.equal(composeSheetFace([landscape, landscape], [1], bnd, true).rotation, -90);
});

test('landscape content is rotated inside a portrait A4 and fills it', () => {
  const face = composeSheetFace([landscape], [0], preset('bns', { margin: false }), false);
  const [item] = face.items;
  close(item.cx, A4.w / 2); close(item.cy, A4.h / 2);
  close(item.w, 297); close(item.h, 210);
  assert.deepEqual(item.clip, { x: 0, y: 0, w: 210, h: 297 });
});

test('2 per side: first page on top when the front turns +90°, and on the dorso too (short edge)', () => {
  const pages = pagesOf(4);
  const lector = preset('lector');
  for (const [side, back] of [[[0, 1], false], [[2, 3], true]]) {
    const [first, second] = composeSheetFace(pages, side, lector, back).items;
    assert.ok(first.cy < second.cy, 'first page in the upper half');
    close(first.cx, A4.w / 2);
    assert.ok(first.clip.y + first.clip.h <= second.clip.y + 0.01, 'cells do not overlap');
  }
  // Long edge with a landscape page: the back is turned the other way, so its top edge is on the left.
  const front = composeSheetFace([landscape], [0], preset('bnd'), false);
  const back = composeSheetFace([landscape], [0], preset('bnd'), true);
  assert.equal(front.rotation, -back.rotation);
});

test('sheet placement is the side placement rigidly rotated (preview and PDF agree)', () => {
  const pages = [portrait, landscape, { w: 215.9, h: 279.4 }, { w: 148, h: 210 }];
  for (const id of ['bns', 'bnd', 'lector', 'cs']) {
    for (const fit of ['fit', 'real']) {
      const settings = preset(id, { fit });
      const { sides } = planSheets(range(pages.length), settings);
      sides.forEach((side, index) => {
        const back = settings.duplex && index % 2 === 1;
        const { items } = sideItems(pages, side, settings);
        const composed = composeSheetFace(pages, side, settings, back).items;
        items.forEach((item, slot) => {
          close(composed[slot].w, item.rect.w);
          close(composed[slot].h, item.rect.h);
          close(composed[slot].clip.w * composed[slot].clip.h, item.clip.w * item.clip.h);
        });
      });
    }
  }
});

test('real size keeps 1:1 scale; fit scales to the cell with a 4 mm margin', () => {
  const letter = { w: 215.9, h: 279.4 };
  const [real] = sideItems([letter], [0], preset('bns', { fit: 'real' })).items;
  assert.equal(real.scale, 1);
  const [fit] = sideItems([letter], [0], preset('bns')).items;
  close(fit.rect.w, 202);
  assert.ok(fit.rect.h <= 289);
});

test('manual duplex: special paper always goes in 2 steps; backs keep or reverse order', () => {
  const special = normalizeSettings({ ...preset('esp'), duplex: true, copies: 1 });
  const c300 = DEFAULT_PRINTERS.find((p) => p.id === 'ricoh-c300');
  assert.equal(duplexMode(special, c300), 'manual');
  assert.equal(duplexMode(preset('cd'), c300), 'auto');
  const { sheets } = planSheets(range(5), special);
  const normal = printJobs(sheets, special, c300).jobs;
  assert.deepEqual(normal.map((job) => job.step), ['frentes', 'dorsos']);
  assert.deepEqual(normal[0].faces.map((face) => face.side), [[0], [2], [4]]);
  assert.deepEqual(normal[1].faces.map((face) => face.side), [[1], [3], null]);
  assert.ok(normal[1].faces.every((face) => face.back));
  const reversed = printJobs(sheets, special, { ...c300, reverse: true }).jobs;
  assert.deepEqual(reversed[1].faces.map((face) => face.side), [null, [3], [1]]);
  // A printer without automatic duplex also goes manual.
  const kyocera = DEFAULT_PRINTERS.find((p) => p.id === 'kyocera-3500-1');
  assert.equal(duplexMode(preset('bnd'), kyocera), 'manual');
  assert.equal(printJobs(sheets, preset('bns'), kyocera).jobs.length, 1);
});

test('printer is picked by preset and incompatible printers are never chosen', () => {
  const pick = (id, chosen) => pickPrinter(DEFAULT_PRINTERS, DEFAULT_ASSIGNMENT, preset(id), chosen)?.id;
  assert.equal(pick('bns'), 'kyocera-3500-1');
  assert.equal(pick('bnd'), 'ricoh-430');
  assert.equal(pick('lector'), 'ricoh-430');
  assert.equal(pick('cs'), 'ricoh-c300');
  assert.equal(pick('esp'), 'ricoh-c300');
  assert.equal(pick('bns', 'ricoh-c300'), 'kyocera-3500-1', 'the C300 is reserved for color and special paper');
  assert.equal(pick('cs', 'ricoh-430'), 'ricoh-c300', 'a B/N printer cannot take a color job');
  assert.equal(pick('bns', 'kyocera-3510'), 'kyocera-3500-1', 'inactive printers are skipped');
  assert.equal(pick('bnd', 'kyocera-3500-1'), 'kyocera-3500-1', 'a compatible manual choice is kept');
  assert.equal(incompatibility(DEFAULT_PRINTERS[0], normalizeSettings({ ...preset('esp'), color: 'bn' })), '');
  const noColor = DEFAULT_PRINTERS.map((p) => ({ ...p, active: p.id !== 'ricoh-c300' }));
  assert.equal(pickPrinter(noColor, DEFAULT_ASSIGNMENT, preset('cs')), null);
  assert.equal(presetFor(preset('lector')), 'lector');
});

test('price: B/N and color per side, special paper per sheet, hidden without prices', () => {
  const prices = { bnS: 100, bnD: 80, col: 500, esp: 1200 };
  const counts = { pages: 5, sides: 5, sheets: 3 };
  assert.equal(price(preset('bns'), counts, prices), 500);
  assert.equal(price(preset('bnd'), counts, prices), 400);
  assert.equal(price(preset('cd'), counts, prices), 2500);
  assert.equal(price(preset('esp'), counts, prices), 3600);
  assert.equal(price(preset('bns'), counts, {}), null);
});

test('warnings: size, color and blank pages', () => {
  const pages = [
    { w: 210, h: 297, color: false, blank: false },
    { w: 215.9, h: 279.4, color: true, blank: false },
    { w: 210, h: 297, color: false, blank: true }
  ];
  const texts = (settings) => warnings(pages, [0, 1, 2], settings).map((note) => note.text);
  assert.ok(texts(preset('bns')).includes('El archivo es Carta: se ajusta a A4'));
  assert.ok(texts(preset('bns', { fit: 'real' })).includes('El archivo es Carta: en tamaño real puede quedar cortado'));
  assert.ok(texts(preset('bns')).includes('1 página tiene color → sale en grises'));
  assert.ok(texts(preset('cs')).includes('Solo 1 de 3 páginas tienen color'));
  assert.ok(texts(preset('bns')).includes('Hay 1 página en blanco'));
  assert.ok(texts(choosePaper(preset('esp'), 'cham')).includes('Chambril 180 g · Bandeja 1 · Cuché Grueso 3'));
  const mono = pages.map((page) => ({ ...page, color: false }));
  assert.ok(warnings(mono, [0, 1, 2], preset('cs')).some((note) => note.text === 'El archivo no tiene color: conviene B/N'));
});

// ---------- PDF ----------

async function mixedPdf() {
  const document = await PDFDocument.create();
  const add = (size, color, rotation = 0) => {
    const page = document.addPage(size);
    page.drawRectangle({ x: 20, y: 20, width: 100, height: 60, color });
    if (rotation) page.setRotation(degrees(rotation));
  };
  add([595.28, 841.89], rgb(0, 0, 0));            // A4
  add([612, 792], rgb(0.9, 0.1, 0.1));            // Carta, color
  add([841.89, 595.28], rgb(0, 0, 0));            // A4 apaisada
  document.addPage([595.28, 841.89]);             // en blanco
  add([595.28, 841.89], rgb(0, 0, 0), 90);        // A4 con /Rotate 90 (se ve apaisada)
  const bytes = await document.save();
  const pages = document.getPages().map((page) => {
    const { width, height } = page.getSize();
    const sideways = page.getRotation().angle % 180 !== 0;
    return { w: (sideways ? height : width) * MM_PER_PT, h: (sideways ? width : height) * MM_PER_PT };
  });
  return { bytes, pages };
}

function drawnForms(document, page) {
  const contents = page.node.Contents();
  if (!contents) return 0;
  const streams = contents.size ? Array.from({ length: contents.size() }, (_, index) => contents.get(index)) : [contents];
  const text = streams.map((ref) => new TextDecoder().decode(decodePDFRawStream(document.context.lookup(ref)).decode())).join('\n');
  return (text.match(/\/\S+ Do/g) || []).length;
}

test('final PDF is vector, A4 portrait, and has one page per face in every preset', async () => {
  const { bytes, pages } = await mixedPdf();
  const selected = range(pages.length);
  for (const item of PRESETS) {
    for (const copies of [1, 2]) {
      const settings = preset(item.id, { copies });
      const printer = pickPrinter(DEFAULT_PRINTERS, DEFAULT_ASSIGNMENT, settings);
      const { sheets } = planSheets(selected, settings);
      const { jobs } = printJobs(sheets, settings, printer);
      for (const job of jobs) {
        const output = await PDFDocument.load(await buildPrintPdf(bytes, pages, job.faces, settings));
        assert.equal(output.getPageCount(), job.faces.length, `${item.id} ×${copies} ${job.step}`);
        output.getPages().forEach((page, index) => {
          const { width, height } = page.getSize();
          close(width, A4_PT[0]); close(height, A4_PT[1]);
          assert.equal(drawnForms(output, page), job.faces[index].side?.length || 0);
          const xObjects = page.node.Resources().lookupMaybe(PDFName.of('XObject'), PDFDict);
          xObjects?.entries().forEach(([, ref]) => {
            assert.equal(output.context.lookup(ref).dict.get(PDFName.of('Subtype')).toString(), '/Form', 'no images');
          });
        });
      }
    }
  }
});
