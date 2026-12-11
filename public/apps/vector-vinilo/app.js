// Vectorizar para vinilo: imagen -> SVG (colores planos o imagen incrustada) + línea de corte cian.
{
// ===================== Worker =====================
let worker = null;
try { worker = new Worker('worker.js'); } catch (e) { worker = null; }
let jobSeq = 0; const pending = new Map();
if (worker) {
  worker.onmessage = e => {
    const p = pending.get(e.data.id); if (!p) return;
    if (e.data.progress !== undefined && !e.data.result) { if (p.onProgress) p.onProgress(e.data.progress, e.data.label); return; }
    pending.delete(e.data.id);
    if (e.data.error) p.reject(new Error(e.data.error)); else p.resolve(e.data.result);
  };
  worker.onerror = () => { worker = null; for (const [id, p] of pending) { pending.delete(id); p.reject(new Error('reintentá')); } };
}
function runTracer(payload, onProgress) {
  if (!worker) return new Promise((res, rej) => setTimeout(() => { try { res(window.Tracer.run(payload.work, payload.ww, payload.wh, payload.opts, onProgress)); } catch (err) { rej(err); } }, 30));
  const id = ++jobSeq; return new Promise((resolve, reject) => { pending.set(id, { resolve, reject, onProgress }); worker.postMessage({ id, ...payload }); });
}

// ===================== Estado y ajustes =====================
const $ = id => document.getElementById(id);
const DEF = { width: 10, removeBg: true, art: 'vector', colors: 10, smooth: 0.5, cut: 'figure', offset: 2, cutSimple: 0.6, stroke: 0.25, detail: '1400', whiteBase: true, single: true, tol: 40, join: 3, speckle: 0.4 };
const STORE = 'todocopias-vector-vinilo';
let S = { ...DEF };
try { const saved = JSON.parse(localStorage.getItem(STORE) || 'null'); if (saved) S = { ...DEF, ...saved }; } catch (e) {}
const fmt = { width: v => v + ' cm', colors: v => v, smooth: v => Math.round(v * 100) + '%', offset: v => (v > 0 ? '+' : '') + String(v).replace('.', ',') + ' mm' + (v < 0 ? ' (interior)' : v > 0 ? ' (exterior)' : ''), cutSimple: v => Math.round(v * 100) + '%', tol: v => v, join: v => String(v).replace('.', ',') + ' mm', speckle: v => String(v).replace('.', ',') + ' mm' };
const ZERO_OK = new Set(['join', 'smooth', 'cutSimple']);
const SIGNED = new Set(['offset']);
function syncUI() {
  for (const k of Object.keys(DEF)) { const el = $(k); if (!el) continue; if (el.type === 'checkbox') el.checked = S[k]; else el.value = S[k]; const o = $(k + 'O'); if (o) o.textContent = fmt[k](S[k]); }
  toggles();
}
function readUI() {
  for (const k of Object.keys(DEF)) {
    const el = $(k); if (!el) continue;
    if (el.type === 'checkbox') S[k] = el.checked;
    else if (el.tagName === 'SELECT') S[k] = el.value;
    else { const v = parseFloat(el.value); if (isFinite(v) && (v > 0 || ZERO_OK.has(k) && v === 0 || SIGNED.has(k))) S[k] = v; }
    const o = $(k + 'O'); if (o) o.textContent = fmt[k](S[k]);
  }
  try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {}
  toggles();
}
function toggles() {
  document.querySelectorAll('.vec-only').forEach(el => { el.hidden = S.art !== 'vector'; });
  document.querySelectorAll('.cut-only').forEach(el => { el.hidden = S.cut === 'none'; });
  document.querySelectorAll('.fig-only').forEach(el => { el.hidden = S.cut !== 'figure'; });
}
syncUI();

let item = null; // { img, url, name, result, key, imageHref }
let running = false;

// ===================== Progreso =====================
const PROC_BTNS = [...document.querySelectorAll('.proc-btn')];
function setProgress(state, frac, label) {
  const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
  $('prog').dataset.state = state; $('progBar').style.width = pct + '%';
  $('progTrack').setAttribute('aria-valuenow', pct); $('progLabel').textContent = label;
  $('progPct').textContent = state === 'busy' || state === 'done' ? pct + '%' : '';
}
const computeKey = () => JSON.stringify([S.width, S.removeBg, S.art, S.colors, S.smooth, S.cut, S.offset, S.cutSimple, S.single, S.tol, S.join, S.speckle, S.detail]);
const fresh = () => !!(item && item.result && item.key === computeKey());
function refreshState() {
  PROC_BTNS.forEach(b => { b.disabled = !item || running; b.textContent = running ? 'Procesando…' : 'Procesar'; });
  const ok = fresh() && !running;
  $('dlSvg').disabled = !ok; $('dlPdf').disabled = !ok || !window.PDFLib;
  if (running) return;
  if (!item) setProgress('idle', 0, 'Subí una imagen para empezar');
  else if (fresh()) setProgress('done', 1, 'Terminado' + (item.secs ? ' en ' + item.secs.toFixed(1).replace('.', ',') + ' s' : ''));
  else if (item.result) setProgress('stale', 1, 'Cambiaste ajustes: tocá Procesar para actualizar');
  else setProgress('ready', 0, 'Listo para procesar: tocá Procesar');
}

// ===================== Carga =====================
function addFile(list) {
  const f = [...list].find(x => x.type.startsWith('image/'));
  if (!f) { $('msg').textContent = 'Ese archivo no es una imagen.'; return; }
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => {
    if (item) URL.revokeObjectURL(item.url);
    item = { img, url, name: f.name.replace(/\.[^.]+$/, '').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '_') || 'vector', result: null, key: '' };
    showRaw(); refreshState();
  };
  img.onerror = () => { $('msg').textContent = 'No se pudo leer ' + f.name + '.'; };
  img.src = url;
}
const drop = $('drop');
drop.onclick = () => $('file').click();
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
$('file').onchange = e => { addFile(e.target.files); e.target.value = ''; };
['dragenter', 'dragover'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
document.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) addFile(e.dataTransfer.files); });
document.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) addFile(f); });

let viewUrl = null;
function setView(src) { const v = $('view'); if (viewUrl) URL.revokeObjectURL(viewUrl); viewUrl = src.startsWith('blob:') ? src : null; v.src = src; v.hidden = false; $('empty').hidden = true; }
function showRaw() {
  setView(item.url);
  ['sSize', 'sColors', 'sNodes'].forEach(id => { $(id).textContent = '–'; });
  $('warn').classList.remove('on'); $('msg').textContent = '';
}

// ===================== Cálculo =====================
async function compute(onProgress) {
  const key = computeKey();
  onProgress(0.01, 'Leyendo la imagen');
  await new Promise(r => setTimeout(r, 20));
  const W = item.img.naturalWidth, H = item.img.naturalHeight, wMm = S.width * 10;
  const s = Math.min(1, parseInt(S.detail, 10) / Math.max(W, H));
  const iw = Math.max(1, Math.round(W * s)), ih = Math.max(1, Math.round(H * s));
  const mmPerPx = wMm / iw;
  const margin = Math.ceil((Math.max(0, S.offset) + S.join + Tracer.cutParams(S.cutSimple).closeMm + 2) / mmPerPx) + 4;
  const ww = iw + 2 * margin, wh = ih + 2 * margin;
  const c = document.createElement('canvas'); c.width = ww; c.height = wh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, ww, wh);
  g.imageSmoothingQuality = 'high'; g.drawImage(item.img, margin, margin, iw, ih);
  const work = g.getImageData(0, 0, ww, wh).data;
  const opts = { mmPerPx, margin, iw, ih, removeBg: S.removeBg, tol: S.tol, art: S.art, colors: S.colors, smooth: S.smooth, speckleMm: S.speckle, cut: S.cut, offsetMm: S.offset, cutSimple: S.cutSimple, single: S.single, joinMm: S.join };
  const R = await runTracer({ work, ww, wh, opts }, (p, l) => onProgress(0.03 + p * 0.85, l));
  item.imageHref = S.art === 'image' ? await embedImage(R, W, H, ww, margin, s, onProgress) : null;
  item.result = R; item.key = key; item.wMm = wMm; item.hMm = wMm * H / W; item.dpi = 25.4 * W / wMm;
}
// PNG incrustado (hasta 4000 px); con fondo quitado según la máscara de trabajo.
async function embedImage(R, W, H, ww, margin, s, onProgress) {
  onProgress(0.92, 'Preparando la imagen incrustada');
  const f = Math.min(1, 4000 / Math.max(W, H)), cw = Math.round(W * f), ch = Math.round(H * f);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(item.img, 0, 0, cw, ch);
  if (R.bg) {
    const d = g.getImageData(0, 0, cw, ch), px = d.data, kx = (s * W) / cw;
    const iw = Math.round(W * s), ih = Math.round(H * s);
    for (let y = 0; y < ch; y++) { const wy = Math.min(ih - 1, Math.floor(y * kx)) + margin;
      for (let x = 0; x < cw; x++) { const wx = Math.min(iw - 1, Math.floor(x * kx)) + margin; if (R.bg[wy * ww + wx]) px[(y * cw + x) * 4 + 3] = 0; } }
    g.putImageData(d, 0, 0);
  }
  return c.toDataURL('image/png');
}
function outOpts(extra = {}) {
  return { name: item.name, art: S.art, removeBg: S.removeBg, whiteBase: S.whiteBase, strokePt: S.stroke, wMm: item.wMm, hMm: item.hMm, imageHref: item.imageHref, ...extra };
}
function render() {
  if (!fresh()) return;
  const R = item.result;
  const onlyCut = $('onlyCut').checked;
  const view = onlyCut ? { ...R, layers: [] } : R;
  const { svg, box } = Tracer.buildSVG(view, outOpts(onlyCut ? { art: 'vector', whiteBase: false, strokePt: Math.max(S.stroke, 0.75) } : {}));
  setView(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
  $('sSize').textContent = box.w.toFixed(1).replace('.', ',') + ' × ' + box.h.toFixed(1).replace('.', ',') + ' mm';
  $('sColors').textContent = S.art === 'vector' ? R.layers.length : 'imagen';
  $('sNodes').textContent = R.curves.length ? Tracer.cutNodes(R).toLocaleString('es-AR') : '–';
  const w = $('warn'), notes = [];
  if (S.art === 'image' && item.dpi < 150) notes.push(`Resolución baja para ${S.width} cm de ancho (${Math.round(item.dpi)} dpi): la imagen incrustada puede verse pixelada.`);
  if (S.art === 'vector' && item.dpi < 100) notes.push(`La imagen es chica para ${S.width} cm (${Math.round(item.dpi)} dpi): el vector puede salir con bordes ondulados. Probá con más suavizado o una imagen más grande.`);
  if (S.cut !== 'none' && S.offset < 0 && S.whiteBase) notes.push('Con desplazamiento interior la línea corta dentro del dibujo: la base blanca queda tapada por el arte.');
  if (S.cut === 'figure' && !R.cut.length) notes.push('No encontré la figura para el corte: probá subir la tolerancia del fondo, achicar el desplazamiento interior o usar "Rectángulo redondeado".');
  if (S.cut === 'figure' && R.cut.length > 1) notes.push(`Salieron ${R.cut.length} líneas de corte separadas. Activá "Un solo contorno" o subí "Unir partes cercanas" si querés una sola.`);
  w.textContent = notes.join(' '); w.classList.toggle('on', notes.length > 0);
}
$('onlyCut').addEventListener('change', render);

async function processNow() {
  if (!item || running) return;
  running = true; refreshState();
  const t0 = performance.now();
  try {
    await compute((p, l) => setProgress('busy', p, l));
    item.secs = (performance.now() - t0) / 1000;
    running = false; render();
  } catch (e) {
    running = false; refreshState(); setProgress('error', 1, 'Error al procesar: ' + e.message); return;
  }
  refreshState();
}
PROC_BTNS.forEach(b => b.addEventListener('click', () => {
  processNow();
  if (b.classList.contains('panel-proc')) $('prog').scrollIntoView({ behavior: 'smooth', block: 'center' });
}));

// ===================== Exportar =====================
function fileBase(box) { return `${item.name}_${Math.round(box.w)}x${Math.round(box.h)}mm`; }
function saveBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('msg').textContent = 'Descargado: ' + name;
}
$('dlSvg').onclick = () => {
  if (!fresh()) return;
  const { svg, box } = Tracer.buildSVG(item.result, outOpts());
  saveBlob(fileBase(box) + '.svg', new Blob([svg], { type: 'image/svg+xml' }));
};
$('dlPdf').onclick = async () => {
  if (!fresh() || !window.PDFLib) return;
  try {
    const { PDFDocument, cmyk } = PDFLib, R = item.result, o = outOpts(), PT = Tracer.PT;
    const B = Tracer.docBox(R, o), W = B.w * PT, H = B.h * PT;
    const doc = await PDFDocument.create();
    doc.setTitle(item.name); doc.setCreator('Todo Copias · Vectorizar para vinilo');
    const page = doc.addPage([W, H]);
    const at = { x: 0, y: H };
    if (o.whiteBase && R.cut.length) page.drawSvgPath(Tracer.curvesD(R.curves, PT, B.x0, B.y0), { ...at, color: cmyk(0, 0, 0, 0) });
    if (o.art === 'vector') {
      for (const ly of R.layers) { const [c, m, y, k] = Tracer.rgb2cmyk(ly.color); page.drawSvgPath(Tracer.pathD(ly.loops, PT, B.x0, B.y0), { ...at, color: cmyk(c, m, y, k) }); }
    } else if (item.imageHref) {
      const png = await doc.embedPng(item.imageHref);
      page.drawImage(png, { x: -B.x0 * PT, y: H + B.y0 * PT - o.hMm * PT, width: o.wMm * PT, height: o.hMm * PT });
    }
    if (R.cut.length) page.drawSvgPath(Tracer.curvesD(R.curves, PT, B.x0, B.y0), { ...at, borderColor: cmyk(1, 0, 0, 0), borderWidth: S.stroke });
    const bytes = await doc.save();
    saveBlob(fileBase(B) + '_CMYK.pdf', new Blob([bytes], { type: 'application/pdf' }));
  } catch (e) { setProgress('error', 1, 'Error al armar el PDF: ' + e.message); }
};

// ===================== Eventos de ajustes =====================
const OUTPUT_ONLY = new Set(['stroke', 'whiteBase']);
document.querySelectorAll('.panel input:not([type=file]), .panel select').forEach(el => el.addEventListener('input', () => {
  readUI();
  if (OUTPUT_ONLY.has(el.id)) render();
  refreshState();
}));
$('reset').onclick = () => { S = { ...DEF }; syncUI(); readUI(); refreshState(); };
refreshState();
}
