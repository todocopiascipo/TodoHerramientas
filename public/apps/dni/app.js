// DNI: detecta frente y dorso en fotos o PDFs, los endereza y recorta, y los pone en una A4
// a tamaño real (85,6 × 54 mm). La detección y el enderezado están en detect.js.
{
  const $ = (id) => document.getElementById(id);
  const D = window.DniDetect;
  const STORE = 'todocopias-dni';
  const DPI = 300; // resolución de cada cara en el PDF
  const MAX_SIDE = 3200; // lado mayor con que se guarda cada imagen de origen
  const DETECT_SIDE = 700; // lado mayor de la copia reducida que se usa para buscar las tarjetas
  const PDF_DPI = 200;
  const MAX_PDF_PAGES = 8;
  const GOOD_SCORE = 0.78; // por debajo de esto se pide revisar el recorte
  const SIZES = {
    real: { w: D.CARD_W, h: D.CARD_H, label: '8,56 × 5,4 cm' },
    big: { w: 90, h: 90 / D.CARD_RATIO, label: '9 × 5,7 cm' }
  };
  const SLOT_NAMES = { front: 'Frente', back: 'Dorso' };

  const state = {
    sources: [], // { name, label, canvas, pixels (ImageData a resolución completa) }
    candidates: [], // { src, corners, score, label, auto }
    slots: { front: null, back: null }, // { cand, corners, flagged }
    size: 'real',
    arrangement: 'stack-top',
    enhance: true,
    gray: false,
    rounded: true,
    border: false,
    busy: false
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) Object.assign(state, {
      size: saved.size === 'big' ? 'big' : 'real',
      arrangement: ['stack-top', 'stack-center', 'side'].includes(saved.arrangement) ? saved.arrangement : 'stack-top',
      enhance: saved.enhance !== false,
      gray: saved.gray === true,
      rounded: saved.rounded !== false,
      border: saved.border === true
    });
  } catch (error) {
    // Sin almacenamiento: valores por defecto.
  }
  const save = () => {
    try {
      const { size, arrangement, enhance, gray, rounded, border } = state;
      localStorage.setItem(STORE, JSON.stringify({ size, arrangement, enhance, gray, rounded, border }));
    } catch (error) {
      // Se ignora.
    }
  };

  const setStatus = (text) => { $('status').textContent = text; };
  const pause = () => new Promise((r) => setTimeout(r, 0));

  // ===================== Controles =====================
  const setRadio = (name, value) => {
    document.querySelectorAll(`input[name=${name}]`).forEach((r) => { r.checked = r.value === String(value); });
  };
  setRadio('size', state.size);
  setRadio('arr', state.arrangement);
  ['enhance', 'gray', 'rounded', 'border'].forEach((id) => {
    $(id).checked = state[id];
    $(id).addEventListener('change', () => { state[id] = $(id).checked; save(); renderAll(); });
  });
  document.querySelectorAll('input[name=size]').forEach((r) => r.addEventListener('change', () => { state.size = r.value; save(); renderAll(); }));
  document.querySelectorAll('input[name=arr]').forEach((r) => r.addEventListener('change', () => { state.arrangement = r.value; save(); drawPage(); }));

  // ===================== Carga de archivos =====================
  const drop = $('drop');
  drop.addEventListener('click', () => $('file').click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
  $('file').addEventListener('change', (e) => { loadFiles([...e.target.files]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); if (t === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
  document.addEventListener('drop', (e) => { const files = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (files.length) loadFiles(files); });
  document.addEventListener('paste', (e) => { const files = [...((e.clipboardData && e.clipboardData.files) || [])]; if (files.length) loadFiles(files); });

  $('reset').addEventListener('click', () => {
    state.sources = [];
    state.candidates = [];
    state.slots = { front: null, back: null };
    setStatus('');
    renderAll();
  });

  const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const isHeic = (f) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`No se pudo leer ${file.name}.`)); };
      img.src = url;
    });
  }

  // Copia a un canvas limitando el lado mayor (las imágenes respetan la orientación EXIF del celular).
  function toCanvas(drawable, width, height, maxSide) {
    const k = Math.min(1, maxSide / Math.max(width, height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width * k));
    c.height = Math.max(1, Math.round(height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(drawable, 0, 0, c.width, c.height);
    return c;
  }

  async function pdfPages(file) {
    if (!window.pdfjsLib) throw new Error('No se pudo cargar el lector de PDF (hace falta internet la primera vez). Recargá la página.');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = [];
    const count = Math.min(pdf.numPages, MAX_PDF_PAGES);
    for (let p = 1; p <= count; p++) {
      setStatus(`Leyendo ${file.name}: página ${p} de ${count}…`);
      const page = await pdf.getPage(p);
      let viewport = page.getViewport({ scale: PDF_DPI / 72 });
      const k = Math.min(1, MAX_SIDE / Math.max(viewport.width, viewport.height));
      viewport = page.getViewport({ scale: (PDF_DPI / 72) * k });
      const c = document.createElement('canvas');
      c.width = Math.round(viewport.width);
      c.height = Math.round(viewport.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport }).promise;
      pages.push({ canvas: c, label: pdf.numPages > 1 ? `${file.name} · pág. ${p}` : file.name });
    }
    if (pdf.numPages > MAX_PDF_PAGES) setStatus(`El PDF tiene ${pdf.numPages} páginas: se usan las primeras ${MAX_PDF_PAGES}.`);
    return pages;
  }

  async function loadFiles(files) {
    if (state.busy || !files.length) return;
    state.busy = true;
    drop.classList.remove('over');
    const errors = [];
    const firstNew = state.candidates.length;
    try {
      for (const file of files) {
        try {
          let pages;
          if (isPdf(file)) {
            pages = await pdfPages(file);
          } else if (isHeic(file)) {
            throw new Error(`${file.name}: el formato HEIC del iPhone no se puede abrir en el navegador. Mandalo como JPG (en el iPhone: Ajustes › Cámara › Formatos › Más compatible).`);
          } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)) {
            const { img, url } = await loadImage(file);
            pages = [{ canvas: toCanvas(img, img.naturalWidth, img.naturalHeight, MAX_SIDE), label: file.name }];
            URL.revokeObjectURL(url);
          } else {
            throw new Error(`${file.name}: no es una imagen ni un PDF.`);
          }
          for (const page of pages) {
            setStatus(`Buscando el DNI en ${page.label}…`);
            await pause();
            addSource(file.name, page.label, page.canvas);
          }
        } catch (error) {
          errors.push(error.message);
        }
      }
    } finally {
      state.busy = false;
    }
    autoAssign(firstNew);
    renderAll();
    const found = state.candidates.length - firstNew;
    if (errors.length) setStatus(errors.join(' '));
    else if (found) setStatus(summary());
  }

  function summary() {
    const flagged = ['front', 'back'].filter((k) => state.slots[k] && state.slots[k].flagged).map((k) => SLOT_NAMES[k].toLowerCase());
    if (!state.slots.back) return 'Se encontró una sola cara. Subí la otra foto o elegila en “Tomar de”.';
    if (flagged.length) return `Listo, pero revisá el recorte del ${flagged.join(' y del ')}: no se detectó con seguridad.`;
    return 'Listo: frente y dorso detectados y recortados.';
  }

  // Busca tarjetas en una página o foto y agrega cada una como candidata.
  function addSource(name, label, canvas) {
    const pixels = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
    const small = toCanvas(canvas, canvas.width, canvas.height, DETECT_SIDE);
    const k = canvas.width / small.width;
    const smallPixels = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height);
    let cards = [];
    try {
      cards = D.findCards(smallPixels);
    } catch (error) {
      cards = [];
    }
    const src = state.sources.length;
    state.sources.push({ name, label, canvas, pixels });
    if (!cards.length) {
      state.candidates.push({ src, corners: fullCorners(canvas), score: 0, auto: false, label: `${label} (no se detectó la tarjeta)` });
      return;
    }
    cards.forEach((c, i) => {
      state.candidates.push({
        src,
        corners: c.corners.map((p) => ({ x: p.x * k, y: p.y * k })),
        score: c.score,
        auto: true,
        label: cards.length > 1 ? `${label} · tarjeta ${i + 1}` : label
      });
    });
  }

  const fullCorners = (c) => D.orderCorners([{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }]);

  function slotFrom(cand) {
    const c = state.candidates[cand];
    return { cand, corners: c.corners.map((p) => ({ ...p })), flagged: c.score < GOOD_SCORE, out: null };
  }

  // Completa los lugares vacíos con las caras nuevas, en orden.
  function autoAssign(firstNew) {
    let next = firstNew;
    const used = new Set(['front', 'back'].map((k) => state.slots[k] && state.slots[k].cand));
    for (const key of ['front', 'back']) {
      if (state.slots[key]) continue;
      while (next < state.candidates.length && used.has(next)) next++;
      if (next >= state.candidates.length) break;
      state.slots[key] = slotFrom(next);
      used.add(next);
      next++;
    }
  }

  // ===================== Recorte de cada cara =====================
  function cardPx() {
    const s = SIZES[state.size];
    return { w: Math.round((s.w / 25.4) * DPI), h: Math.round((s.h / 25.4) * DPI) };
  }

  // Endereza la cara del lugar `key` y aplica los retoques. Se guarda el resultado en slot.out.
  function renderSlot(key) {
    const slot = state.slots[key];
    if (!slot) return null;
    const source = state.sources[state.candidates[slot.cand].src];
    const { w, h } = cardPx();
    const cacheKey = `${w}x${h}|${slot.corners.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(';')}`;
    if (!slot.raw || slot.rawKey !== cacheKey) {
      const q = slot.corners;
      const across = (Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) + Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y)) / 2;
      const ss = Math.max(1, Math.min(3, Math.round(across / w)));
      slot.raw = D.warp(source.pixels, q, w, h, ss);
      slot.rawKey = cacheKey;
    }
    const img = { data: new Uint8ClampedArray(slot.raw.data), width: w, height: h };
    if (state.enhance) D.autoLevels(img);
    if (state.gray) D.grayscale(img);
    if (state.rounded) D.roundCorners(img, (D.CORNER_R / SIZES[state.size].w) * w);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(new ImageData(img.data, w, h), 0, 0);
    slot.out = c;
    return c;
  }

  // ===================== Interfaz =====================
  function renderFiles() {
    const list = $('files');
    list.innerHTML = '';
    state.sources.forEach((s, i) => {
      const n = state.candidates.filter((c) => c.src === i && c.auto).length;
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = s.label;
      const span = document.createElement('span');
      span.textContent = n === 0 ? 'sin detectar' : n === 1 ? '1 cara' : `${n} caras`;
      li.append(b, span);
      list.appendChild(li);
    });
    $('fileInfo').hidden = state.sources.length > 0;
    $('reset').hidden = state.sources.length === 0;
  }

  function renderSlotUI(key) {
    const el = $(`slot-${key === 'front' ? 'front' : 'back'}`);
    const slot = state.slots[key];
    const canvas = el.querySelector('canvas');
    const empty = el.querySelector('.thumb-empty');
    const flag = el.querySelector('.flag');
    const pick = el.querySelector('.pick');
    pick.innerHTML = '';
    const none = document.createElement('option');
    none.value = '';
    none.textContent = state.candidates.length ? '— Ninguna —' : '— Subí un archivo —';
    pick.appendChild(none);
    state.candidates.forEach((c, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = c.label;
      pick.appendChild(o);
    });
    pick.value = slot ? String(slot.cand) : '';
    pick.disabled = !state.candidates.length;
    el.querySelector('.edit').disabled = !slot;
    el.querySelector('.flip').disabled = !slot;
    if (!slot) {
      canvas.hidden = true;
      empty.hidden = false;
      empty.textContent = 'Sin imagen';
      flag.hidden = true;
      return;
    }
    const out = renderSlot(key);
    canvas.width = 342;
    canvas.height = 216;
    const g = canvas.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(out, 0, 0, canvas.width, canvas.height);
    canvas.hidden = false;
    empty.hidden = true;
    flag.hidden = !slot.flagged;
    flag.textContent = 'Revisá el recorte';
  }

  function drawPage() {
    const v = $('view');
    const k = 3.2; // px por mm en pantalla
    const layout = D.pageLayout({ size: SIZES[state.size], arrangement: state.arrangement });
    v.width = Math.round(layout.page.w * k);
    v.height = Math.round(layout.page.h * k);
    const g = v.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, v.width, v.height);
    g.imageSmoothingQuality = 'high';
    ['front', 'back'].forEach((key, i) => {
      const { x, y } = layout.slots[i];
      const { w, h } = layout.size;
      const slot = state.slots[key];
      if (slot && slot.out) {
        g.drawImage(slot.out, x * k, y * k, w * k, h * k);
        if (state.border) {
          g.strokeStyle = '#9ca3af';
          g.lineWidth = 1;
          roundRect(g, x * k, y * k, w * k, h * k, D.CORNER_R * k);
          g.stroke();
        }
      } else {
        g.setLineDash([6, 4]);
        g.strokeStyle = '#94a3b8';
        g.lineWidth = 1.5;
        roundRect(g, x * k, y * k, w * k, h * k, D.CORNER_R * k);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#64748b';
        g.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(slot ? '' : `${SLOT_NAMES[key]}`, (x + w / 2) * k, (y + h / 2) * k);
      }
    });
    const ready = Boolean(state.slots.front || state.slots.back);
    $('generate').disabled = !ready;
    $('print').disabled = !ready;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function renderAll() {
    renderFiles();
    renderSlotUI('front');
    renderSlotUI('back');
    drawPage();
  }

  // Botones de cada lugar
  ['front', 'back'].forEach((key) => {
    const el = $(`slot-${key}`);
    el.querySelector('.pick').addEventListener('change', (e) => {
      const v = e.target.value;
      state.slots[key] = v === '' ? null : slotFrom(Number(v));
      renderAll();
    });
    el.querySelector('.flip').addEventListener('click', () => {
      const slot = state.slots[key];
      if (!slot) return;
      slot.corners = [2, 3, 0, 1].map((i) => slot.corners[i]);
      renderAll();
    });
    el.querySelector('.edit').addEventListener('click', () => openEditor(key));
  });

  $('swap').addEventListener('click', () => {
    const { front, back } = state.slots;
    state.slots = { front: back, back: front };
    renderAll();
  });

  // ===================== Editor manual =====================
  const ed = {
    key: null,
    corners: null,
    view: null, // { k, ox, oy } escala y desplazamiento de la imagen en el canvas
    drag: -1,
    pointer: null
  };

  function openEditor(key) {
    const slot = state.slots[key];
    if (!slot) return;
    ed.key = key;
    ed.corners = slot.corners.map((p) => ({ ...p }));
    $('edTitle').textContent = SLOT_NAMES[key];
    const dialog = $('editor');
    dialog.showModal();
    sizeEditor();
    drawEditor();
  }

  function editorSource() {
    return state.sources[state.candidates[state.slots[ed.key].cand].src];
  }

  function sizeEditor() {
    const src = editorSource().canvas;
    const stage = document.querySelector('.editor-stage');
    const maxW = Math.max(280, stage.clientWidth - 20);
    const maxH = Math.max(240, Math.min(window.innerHeight * 0.62, 640));
    const k = Math.min(maxW / src.width, maxH / src.height);
    const c = $('edCanvas');
    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.round(src.width * k), cssH = Math.round(src.height * k);
    c.style.width = `${cssW}px`;
    c.style.height = `${cssH}px`;
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    ed.view = { k: k * dpr, css: k, dpr };
  }

  function drawEditor() {
    const c = $('edCanvas');
    const g = c.getContext('2d');
    const src = editorSource().canvas;
    const { k, dpr } = ed.view;
    g.clearRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    const q = ed.corners.map((p) => ({ x: p.x * k, y: p.y * k }));
    // Oscurece lo que queda afuera del recorte.
    g.save();
    g.fillStyle = 'rgba(15, 23, 42, 0.45)';
    g.beginPath();
    g.rect(0, 0, c.width, c.height);
    g.moveTo(q[0].x, q[0].y);
    for (let i = 3; i >= 0; i--) g.lineTo(q[i].x, q[i].y);
    g.closePath();
    g.fill('evenodd');
    g.restore();
    g.lineWidth = 2 * dpr;
    g.strokeStyle = '#e6007e';
    g.beginPath();
    g.moveTo(q[1].x, q[1].y);
    g.lineTo(q[2].x, q[2].y);
    g.lineTo(q[3].x, q[3].y);
    g.lineTo(q[0].x, q[0].y);
    g.stroke();
    // Lado de arriba en verde.
    g.lineWidth = 4 * dpr;
    g.strokeStyle = '#16a34a';
    g.beginPath();
    g.moveTo(q[0].x, q[0].y);
    g.lineTo(q[1].x, q[1].y);
    g.stroke();
    q.forEach((p, i) => {
      g.beginPath();
      g.arc(p.x, p.y, 9 * dpr, 0, Math.PI * 2);
      g.fillStyle = i === ed.drag ? '#e6007e' : 'rgba(255, 255, 255, 0.9)';
      g.fill();
      g.lineWidth = 2.5 * dpr;
      g.strokeStyle = '#e6007e';
      g.stroke();
    });
    // Lupa mientras se arrastra una esquina.
    if (ed.drag >= 0) {
      const p = ed.corners[ed.drag];
      const R = 70 * dpr, zoom = 3;
      const cx = p.x * k < c.width / 2 ? c.width - R - 10 * dpr : R + 10 * dpr;
      const cy = R + 10 * dpr;
      g.save();
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.clip();
      g.fillStyle = '#fff';
      g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      const sw = (2 * R) / (k * zoom); // ancho del pedazo de la imagen original
      g.drawImage(src, p.x - sw / 2, p.y - sw / 2, sw, sw, cx - R, cy - R, 2 * R, 2 * R);
      g.strokeStyle = '#e6007e';
      g.lineWidth = 1.5 * dpr;
      g.beginPath();
      g.moveTo(cx - 12 * dpr, cy); g.lineTo(cx + 12 * dpr, cy);
      g.moveTo(cx, cy - 12 * dpr); g.lineTo(cx, cy + 12 * dpr);
      g.stroke();
      g.restore();
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.lineWidth = 3 * dpr;
      g.strokeStyle = '#fff';
      g.stroke();
    }
    drawEditorPreview();
  }

  let previewTimer = 0;
  function drawEditorPreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const pv = $('edPreview');
      const w = 428, h = Math.round(428 / D.CARD_RATIO);
      pv.width = w;
      pv.height = h;
      try {
        const out = D.warp(editorSource().pixels, ed.corners, w, h, 1);
        pv.getContext('2d').putImageData(new ImageData(out.data, w, h), 0, 0);
      } catch (error) {
        pv.getContext('2d').clearRect(0, 0, w, h);
      }
    }, ed.drag >= 0 ? 60 : 0);
  }

  function eventPoint(e) {
    const r = $('edCanvas').getBoundingClientRect();
    return { x: (e.clientX - r.left) / ed.view.css, y: (e.clientY - r.top) / ed.view.css };
  }

  const edCanvas = $('edCanvas');
  edCanvas.addEventListener('pointerdown', (e) => {
    const p = eventPoint(e);
    let best = -1, bestD = 28 / ed.view.css; // 28 px de pantalla
    ed.corners.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best < 0) return;
    ed.drag = best;
    ed.grab = { dx: ed.corners[best].x - p.x, dy: ed.corners[best].y - p.y };
    edCanvas.setPointerCapture(e.pointerId);
    drawEditor();
  });
  edCanvas.addEventListener('pointermove', (e) => {
    if (ed.drag < 0) return;
    const p = eventPoint(e);
    const src = editorSource().canvas;
    ed.corners[ed.drag] = {
      x: Math.max(0, Math.min(src.width, p.x + ed.grab.dx)),
      y: Math.max(0, Math.min(src.height, p.y + ed.grab.dy))
    };
    drawEditor();
  });
  const endDrag = () => { if (ed.drag >= 0) { ed.drag = -1; drawEditor(); } };
  edCanvas.addEventListener('pointerup', endDrag);
  edCanvas.addEventListener('pointercancel', endDrag);

  $('edRotate').addEventListener('click', () => {
    ed.corners = [1, 2, 3, 0].map((i) => ed.corners[i]);
    drawEditor();
  });
  $('edAuto').addEventListener('click', () => {
    const cand = state.candidates[state.slots[ed.key].cand];
    ed.corners = cand.corners.map((p) => ({ ...p }));
    drawEditor();
  });
  $('edFull').addEventListener('click', () => {
    ed.corners = fullCorners(editorSource().canvas);
    drawEditor();
  });
  $('editor').addEventListener('close', () => {
    if ($('editor').returnValue === 'ok' && ed.key && state.slots[ed.key]) {
      const slot = state.slots[ed.key];
      slot.corners = ed.corners.map((p) => ({ ...p }));
      slot.flagged = false;
      renderAll();
      setStatus(summary());
    }
    ed.key = null;
  });
  window.addEventListener('resize', () => { if ($('editor').open) { sizeEditor(); drawEditor(); } });

  // ===================== PDF =====================
  function buildPdf() {
    if (!window.jspdf) throw new Error('No se pudo cargar el generador de PDF. Recargá la página.');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'p', compress: true });
    doc.setProperties({ title: 'DNI frente y dorso', creator: 'Todo Copias' });
    const layout = D.pageLayout({ size: SIZES[state.size], arrangement: state.arrangement });
    ['front', 'back'].forEach((key, i) => {
      const slot = state.slots[key];
      if (!slot) return;
      const out = slot.out || renderSlot(key);
      const { x, y } = layout.slots[i];
      const { w, h } = layout.size;
      doc.addImage(out.toDataURL('image/jpeg', 0.92), 'JPEG', x, y, w, h, undefined, 'FAST');
      if (state.border) {
        doc.setDrawColor(150);
        doc.setLineWidth(0.15);
        doc.roundedRect(x, y, w, h, D.CORNER_R, D.CORNER_R, 'S');
      }
    });
    return doc;
  }

  $('generate').addEventListener('click', () => {
    try {
      const doc = buildPdf();
      const file = `DNI-frente-y-dorso-${state.size === 'big' ? '9x5.7' : 'real'}.pdf`;
      doc.save(file);
      setStatus(`Listo: ${file}. Imprimilo al 100% (tamaño real).`);
    } catch (error) {
      setStatus(`No se pudo generar el PDF: ${error.message}`);
    }
  });

  $('print').addEventListener('click', () => {
    try {
      const doc = buildPdf();
      doc.autoPrint();
      const url = doc.output('bloburl');
      const win = window.open(url, '_blank');
      if (!win) setStatus('El navegador bloqueó la ventana para imprimir. Usá “Descargar PDF”.');
      else setStatus('Se abrió el PDF para imprimir. Elegí escala 100% / Tamaño real.');
    } catch (error) {
      setStatus(`No se pudo preparar la impresión: ${error.message}`);
    }
  });

  renderAll();
}
