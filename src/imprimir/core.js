// Imprimir: reglas de negocio puras (sin DOM ni PDF). Ver PLAN-MOSTRADOR-IMPRESION.md §4 y §5.
// Medidas en mm, origen arriba a la izquierda; las rotaciones son en grados horarios.

export const A4 = { w: 210, h: 297 };
export const MM_PER_PT = 25.4 / 72;
export const MARGIN_MM = 4;
export const GAP_MM = 4;
export const MAX_NUP = 2;
export const MAX_COPIES = 999;

export const PRESETS = [
  { id: 'bns', title: 'B/N simple faz', detail: 'Contratos, facturas, copias',
    settings: { color: 'bn', duplex: false, nup: 1, special: false }, icon: ['p'] },
  { id: 'bnd', title: 'B/N doble faz', detail: 'Apuntes y documentos',
    settings: { color: 'bn', duplex: true, nup: 1, special: false }, icon: ['p', 'p ghost'] },
  { id: 'lector', title: 'Plan lector', detail: '2 por carilla, doble faz borde corto',
    settings: { color: 'bn', duplex: true, nup: 2, special: false }, icon: ['l', 'l ghost'] },
  { id: 'cs', title: 'Color simple faz', detail: 'Fotos, flyers, carátulas',
    settings: { color: 'color', duplex: false, nup: 1, special: false }, icon: ['p c'] },
  { id: 'cd', title: 'Color doble faz', detail: 'Trípticos, folletos',
    settings: { color: 'color', duplex: true, nup: 1, special: false }, icon: ['p c', 'p c ghost'] },
  { id: 'esp', title: 'Ilustración y adhesivos', detail: 'Papel especial · Ricoh C300',
    settings: { color: 'color', duplex: false, nup: 1, special: true, paper: 'ilus', tray: 'bypass' }, icon: ['p c sp'] }
];

export const PAPERS = { ilus: 'Ilustración 170 g', adh: 'Adhesivo', cham: 'Chambril 180 g' };
export const ADHESIVE_FINISHES = { mate: 'Mate', brillante: 'Brillante', craft: 'Craft' };
export const TRAYS = { bypass: 'Bypass', b1: 'Bandeja 1' };

export const DEFAULT_SETTINGS = {
  color: 'bn', duplex: false, nup: 1, copies: 1, special: false,
  paper: 'ilus', finish: 'mate', tray: 'bypass',
  fit: 'fit', margin: true, range: '', off: []
};

// ---------- Ajustes ----------

// Aplica las reglas que no dependen del empleado: máximo 2 por carilla, 2 por carilla
// siempre ajusta a A4, el adhesivo sale solo simple faz (decisión abierta §13) y los
// archivos de AutoFigu van a tamaño real, sin margen y 1 por carilla (§5.5).
export function normalizeSettings(settings) {
  const next = { ...DEFAULT_SETTINGS, ...settings };
  next.nup = Number(next.nup) >= 2 ? MAX_NUP : 1;
  next.copies = Math.max(1, Math.min(MAX_COPIES, Math.round(Number(next.copies)) || 1));
  if (next.locked) Object.assign(next, { fit: 'real', margin: false, nup: 1 });
  if (next.nup > 1) next.fit = 'fit';
  if (!next.special) Object.assign(next, { paper: DEFAULT_SETTINGS.paper, tray: DEFAULT_SETTINGS.tray });
  if (next.special && next.paper === 'adh') next.duplex = false;
  return next;
}

export function applyPreset(settings, presetId) {
  const preset = PRESETS.find((item) => item.id === presetId);
  if (!preset) return normalizeSettings(settings);
  return normalizeSettings({ ...settings, paper: 'ilus', tray: 'bypass', ...preset.settings });
}

// Elegir papel: el chambril va por la bandeja 1 y el resto por la bypass (se puede cambiar después).
export function choosePaper(settings, paper) {
  return normalizeSettings({ ...settings, paper, tray: paper === 'cham' ? 'b1' : 'bypass' });
}

// El preset que corresponde a los ajustes actuales (sirve para resaltar el botón y elegir impresora).
export function presetFor(settings) {
  if (settings.special) return 'esp';
  if (settings.color === 'color') return settings.duplex ? 'cd' : 'cs';
  if (settings.duplex) return settings.nup > 1 ? 'lector' : 'bnd';
  return 'bns';
}

// El preset resaltado solo si los ajustes coinciden exactamente con él.
export function matchingPreset(settings) {
  const id = presetFor(settings);
  const preset = PRESETS.find((item) => item.id === id);
  if (preset.settings.special) return id;
  const { color, duplex, nup } = preset.settings;
  return settings.color === color && settings.duplex === duplex && settings.nup === nup ? id : null;
}

// Plan lector (2 por carilla) se da vuelta por el borde corto; lo demás, por el largo.
export function duplexEdge(settings) {
  return settings.nup > 1 ? 'short' : 'long';
}

// ---------- Páginas ----------

export function parseRange(text, count) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const result = new Set();
  for (const part of clean.split(/[,;\s]+/)) {
    const match = part.match(/^(\d+)(?:-(\d*))?$/);
    if (!match) continue;
    let start = Number(match[1]);
    let end = match[2] === undefined ? start : (match[2] === '' ? count : Number(match[2]));
    if (start > end) [start, end] = [end, start];
    for (let page = Math.max(1, start); page <= Math.min(count, end); page += 1) result.add(page - 1);
  }
  return result;
}

export function selectPages(count, range = '', off = []) {
  const inRange = parseRange(range, count);
  const removed = new Set(off);
  const pages = [];
  for (let index = 0; index < count; index += 1) {
    if ((!inRange || inRange.has(index)) && !removed.has(index)) pages.push(index);
  }
  return pages;
}

const SIZES = [
  ['A4', 210, 297], ['Carta', 215.9, 279.4], ['Oficio', 215.9, 355.6], ['Oficio', 216, 340],
  ['A5', 148, 210], ['A3', 297, 420], ['A6', 105, 148]
];

export function sizeName(width, height) {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  const found = SIZES.find(([, a, b]) => Math.abs(short - a) < 3 && Math.abs(long - b) < 3);
  return found ? found[0] : `${Math.round(short)} × ${Math.round(long)} mm`;
}

export const isA4 = (page) => sizeName(page.w, page.h) === 'A4';

// Clasifica los píxeles RGBA de una miniatura renderizada sobre blanco.
export function classifyPixels(data) {
  let ink = 0;
  let colored = 0;
  const total = data.length / 4;
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index]; const g = data[index + 1]; const b = data[index + 2];
    if (r < 235 || g < 235 || b < 235) ink += 1;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 45) colored += 1;
  }
  return { blank: ink / total < 0.0015, color: colored / total > 0.002 };
}

// ---------- Armado de carillas y hojas ----------

// Agrupa las páginas elegidas en carillas y las carillas en hojas (frente/dorso).
export function planSheets(selected, settings) {
  const sides = [];
  for (let index = 0; index < selected.length; index += settings.nup) sides.push(selected.slice(index, index + settings.nup));
  const sheets = [];
  if (settings.duplex) {
    for (let index = 0; index < sides.length; index += 2) sheets.push({ front: sides[index], back: sides[index + 1] || null });
  } else {
    sides.forEach((side) => sheets.push({ front: side, back: null }));
  }
  return { sides, sheets };
}

// Geometría de una carilla en su propio marco: 1 por carilla sigue la orientación de la
// página; 2 por carilla es siempre apaisada, con las dos páginas una al lado de la otra.
export function sideLayout(firstPage, settings) {
  const margin = settings.margin ? MARGIN_MM : 0;
  if (settings.nup > 1) {
    const W = A4.h; const H = A4.w;
    const cellW = (W - 2 * margin - GAP_MM) / 2;
    return {
      W, H, landscape: true,
      cells: [0, 1].map((column) => ({ x: margin + column * (cellW + GAP_MM), y: margin, w: cellW, h: H - 2 * margin }))
    };
  }
  const landscape = firstPage.w > firstPage.h;
  const W = landscape ? A4.h : A4.w; const H = landscape ? A4.w : A4.h;
  return { W, H, landscape, cells: [{ x: margin, y: margin, w: W - 2 * margin, h: H - 2 * margin }] };
}

// Dónde va cada página dentro de su carilla (marco de la carilla, sin girar).
export function sideItems(pages, side, settings) {
  const layout = sideLayout(pages[side[0]], settings);
  const items = side.map((pageIndex, slot) => {
    const page = pages[pageIndex];
    const cell = layout.cells[slot];
    const scale = settings.fit === 'real' && settings.nup === 1 ? 1 : Math.min(cell.w / page.w, cell.h / page.h);
    const w = page.w * scale; const h = page.h * scale;
    return { pageIndex, scale, clip: cell, rect: { x: cell.x + (cell.w - w) / 2, y: cell.y + (cell.h - h) / 2, w, h } };
  });
  return { layout, items };
}

// Giro de la carilla dentro de la hoja A4 vertical. Lo apaisado se gira +90°; en doble faz por
// borde largo el dorso va a −90° para que se lea al dar vuelta como un libro (§5.2).
export function sideRotation(layout, isBack, edge) {
  if (!layout.landscape) return 0;
  return isBack && edge === 'long' ? -90 : 90;
}

function mapPoint(x, y, layout, rotation) {
  if (rotation === 90) return [layout.H - y, x];
  if (rotation === -90) return [y, layout.W - x];
  return [x, y];
}

function mapRect(rect, layout, rotation) {
  const [x1, y1] = mapPoint(rect.x, rect.y, layout, rotation);
  const [x2, y2] = mapPoint(rect.x + rect.w, rect.y + rect.h, layout, rotation);
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

// Posición final de cada página en la hoja A4 vertical: centro, tamaño sin girar, giro y recorte.
export function composeSheetFace(pages, side, settings, isBack) {
  const { layout, items } = sideItems(pages, side, settings);
  const rotation = sideRotation(layout, isBack, duplexEdge(settings));
  return {
    rotation,
    items: items.map(({ pageIndex, rect, clip }) => {
      const [cx, cy] = mapPoint(rect.x + rect.w / 2, rect.y + rect.h / 2, layout, rotation);
      return { pageIndex, cx, cy, w: rect.w, h: rect.h, rotation, clip: mapRect(clip, layout, rotation) };
    })
  };
}

// ---------- Impresoras ----------

export const DEFAULT_PRINTERS = [
  { id: 'ricoh-c300', name: 'Ricoh IM C300F', active: true, color: true, duplex: true, special: true, colorOnly: true, reverse: false },
  { id: 'kyocera-3500-1', name: 'Kyocera TASKalfa 3500i KX (unidad 1)', active: true, color: false, duplex: false, special: false, colorOnly: false, reverse: false },
  { id: 'kyocera-3500-2', name: 'Kyocera TASKalfa 3500i KX (unidad 2)', active: false, color: false, duplex: false, special: false, colorOnly: false, reverse: false },
  { id: 'kyocera-3510', name: 'Kyocera TASKalfa 3510i KX', active: false, color: false, duplex: false, special: false, colorOnly: false, reverse: false },
  { id: 'ricoh-430', name: 'Ricoh IM 430F', active: true, color: false, duplex: true, special: false, colorOnly: false, reverse: false }
];

export const DEFAULT_ASSIGNMENT = {
  bns: 'kyocera-3500-1', bnd: 'ricoh-430', lector: 'ricoh-430', cs: 'ricoh-c300', cd: 'ricoh-c300', esp: 'ricoh-c300'
};

// Motivo por el que una impresora no sirve para el trabajo ('' si sirve).
export function incompatibility(printer, settings) {
  if (!printer.active) return 'Inactiva';
  if (settings.special && !printer.special) return 'No se usa para papel especial';
  if (settings.color === 'color' && !printer.color) return 'Solo blanco y negro';
  if (settings.color === 'bn' && !settings.special && printer.colorOnly) return 'Se reserva para color y papel especial';
  return '';
}

export function pickPrinter(printers, assignment, settings, chosenId = null) {
  const usable = (printer) => printer && !incompatibility(printer, settings);
  const chosen = printers.find((printer) => printer.id === chosenId);
  if (usable(chosen)) return chosen;
  const assigned = printers.find((printer) => printer.id === assignment?.[presetFor(settings)]);
  if (usable(assigned)) return assigned;
  return printers.find(usable) || null;
}

// simplex | auto (la impresora da vuelta la hoja) | manual (en 2 pasos).
// El papel especial nunca va con doble faz automática en la Ricoh C300 (§5.3).
export function duplexMode(settings, printer) {
  if (!settings.duplex) return 'simplex';
  if (settings.special || !printer?.duplex) return 'manual';
  return 'auto';
}

// ---------- Trabajos de impresión ----------

// Lista de caras (carillas) a mandar, por paso. Cada copia empieza en una hoja nueva.
// face.side === null es un dorso en blanco.
export function printJobs(sheets, settings, printer) {
  const mode = duplexMode(settings, printer);
  const fronts = []; const backs = []; const all = [];
  for (let copy = 0; copy < settings.copies; copy += 1) {
    sheets.forEach(({ front, back }) => {
      fronts.push({ side: front, back: false });
      backs.push({ side: back, back: true });
      all.push({ side: front, back: false });
      if (mode === 'auto') all.push({ side: back, back: true });
    });
  }
  if (mode !== 'manual') return { mode, jobs: [{ step: 'unico', title: 'Imprimir', faces: all }] };
  if (printer?.reverse) backs.reverse();
  return {
    mode,
    jobs: [
      { step: 'frentes', title: 'Paso 1 de 2 · Frentes', faces: fronts },
      { step: 'dorsos', title: 'Paso 2 de 2 · Dorsos', faces: backs }
    ]
  };
}

export function summarize(selected, plan, settings) {
  return {
    pages: selected.length,
    sides: plan.sides.length * settings.copies,
    sheets: plan.sheets.length * settings.copies
  };
}

// B/N y color se cobran por carilla; el papel especial, por hoja. null si no hay precio cargado.
export function price(settings, counts, prices = {}) {
  let unit; let amount;
  if (settings.special) { unit = prices.esp; amount = counts.sheets; }
  else if (settings.color === 'color') { unit = prices.col; amount = counts.sides; }
  else { unit = settings.duplex ? prices.bnD : prices.bnS; amount = counts.sides; }
  return Number(unit) > 0 ? Number(unit) * amount : null;
}

// ---------- Avisos ----------

export function warnings(pages, selected, settings, analyzed = true) {
  const notes = [];
  const notA4 = selected.filter((index) => !isA4(pages[index]));
  if (notA4.length) {
    const name = sizeName(pages[notA4[0]].w, pages[notA4[0]].h);
    const real = settings.fit === 'real' && settings.nup === 1;
    notes.push({ kind: 'warn', text: real ? `El archivo es ${name}: en tamaño real puede quedar cortado` : `El archivo es ${name}: se ajusta a A4` });
  }
  if (analyzed) {
    const colored = selected.filter((index) => pages[index].color).length;
    if (settings.color === 'color' && !settings.special && colored < selected.length) {
      notes.push({ kind: 'warn', text: colored === 0 ? 'El archivo no tiene color: conviene B/N' : `Solo ${colored} de ${selected.length} páginas tienen color` });
    }
    if (settings.color === 'bn' && colored) {
      notes.push({ kind: 'info', text: `${colored} página${colored > 1 ? 's tienen' : ' tiene'} color → sale${colored > 1 ? 'n' : ''} en grises` });
    }
    const blank = selected.filter((index) => pages[index].blank).length;
    if (blank) notes.push({ kind: 'warn', text: blank === 1 ? 'Hay 1 página en blanco' : `Hay ${blank} páginas en blanco` });
  }
  if (settings.special) {
    const paper = settings.paper === 'adh' ? `Adhesivo ${ADHESIVE_FINISHES[settings.finish]?.toLowerCase() || ''}`.trim() : PAPERS[settings.paper];
    notes.push({ kind: 'info', text: `${paper} · ${TRAYS[settings.tray]} · Cuché Grueso 3` });
  }
  if (settings.locked) notes.push({ kind: 'info', text: 'Viene de AutoFigu: tamaño real, sin margen' });
  return notes;
}
