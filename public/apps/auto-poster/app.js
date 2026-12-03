// Auto Póster: divide una imagen en 2, 4 o 6 hojas A4/A3 (margen de 5 mm por lado) y arma un PDF
// para imprimir al 100% y pegar. La matemática de la división está en poster.js.
{
  const $ = (id) => document.getElementById(id);
  const STORE = 'todocopias-auto-poster';
  const MAX_DPI = 300; // resolución máxima con la que se recorta cada hoja

  const state = {
    img: null,
    name: 'poster',
    paper: 'a4',
    sheets: 4,
    fit: 'contain',
    overlap: 0,
    labels: true,
    choice: null, // "colsxrows-orientación" elegido a mano; null = el mejor
    current: null,
    options: []
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) Object.assign(state, {
      paper: saved.paper === 'a3' ? 'a3' : 'a4',
      sheets: [2, 4, 6].includes(saved.sheets) ? saved.sheets : 4,
      fit: saved.fit === 'cover' ? 'cover' : 'contain',
      overlap: [0, 5, 10, 15].includes(saved.overlap) ? saved.overlap : 0,
      labels: saved.labels !== false
    });
  } catch (error) {
    // Sin almacenamiento: valores por defecto.
  }

  const save = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        paper: state.paper, sheets: state.sheets, fit: state.fit, overlap: state.overlap, labels: state.labels
      }));
    } catch (error) {
      // Se ignora.
    }
  };

  const keyOf = (l) => `${l.cols}x${l.rows}-${l.orientation}`;
  const cm = (mm) => (mm / 10).toFixed(1).replace('.', ',');
  const orientLabel = (o) => (o === 'portrait' ? 'verticales' : 'horizontales');

  // ===================== Controles =====================
  const setRadio = (name, value) => {
    document.querySelectorAll(`input[name=${name}]`).forEach((r) => { r.checked = r.value === String(value); });
  };
  setRadio('paper', state.paper);
  setRadio('sheets', state.sheets);
  setRadio('fit', state.fit);
  $('overlap').value = String(state.overlap);
  $('labels').checked = state.labels;

  document.querySelectorAll('input[name=paper]').forEach((r) => r.addEventListener('change', () => { state.paper = r.value; state.choice = null; update(); }));
  document.querySelectorAll('input[name=sheets]').forEach((r) => r.addEventListener('change', () => { state.sheets = Number(r.value); state.choice = null; update(); }));
  document.querySelectorAll('input[name=fit]').forEach((r) => r.addEventListener('change', () => { state.fit = r.value; state.choice = null; update(); }));
  $('overlap').addEventListener('change', () => { state.overlap = Number($('overlap').value); update(); });
  $('labels').addEventListener('change', () => { state.labels = $('labels').checked; save(); });

  // ===================== Carga de la imagen =====================
  const drop = $('drop');
  drop.addEventListener('click', () => $('file').click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
  $('file').addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); if (t === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
  document.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
  document.addEventListener('paste', (e) => { const f = [...((e.clipboardData && e.clipboardData.files) || [])][0]; if (f) loadFile(f); });

  function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { $('status').textContent = 'Ese archivo no es una imagen.'; return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (state.img && state.img.src.startsWith('blob:')) URL.revokeObjectURL(state.img.src);
      state.img = img;
      state.name = file.name.replace(/\.[^.]+$/, '').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '_').trim() || 'poster';
      state.choice = null;
      $('fileInfo').textContent = `${file.name} · ${img.naturalWidth} × ${img.naturalHeight} px`;
      $('status').textContent = '';
      update();
    };
    img.onerror = () => { $('status').textContent = `No se pudo leer ${file.name}.`; };
    img.src = url;
  }

  // ===================== Disposición =====================
  function update() {
    save();
    if (!state.img) { $('generate').disabled = true; return; }
    const img = { width: state.img.naturalWidth, height: state.img.naturalHeight };
    const all = window.Poster.layouts({ img, paper: state.paper, sheets: state.sheets, fit: state.fit, overlap: state.overlap });
    // Se muestran las 4 mejores (las tiras de 6 × 1 casi nunca sirven) más la elegida si quedó afuera.
    let options = all.slice(0, 4);
    const chosen = state.choice && all.find((l) => keyOf(l) === state.choice);
    if (chosen && !options.includes(chosen)) options = [...options, chosen];
    state.options = options;
    state.current = chosen || all[0];
    renderOptions(all[0]);
    draw();
    renderStats();
    $('generate').disabled = false;
  }

  function gridIcon(l) {
    const cell = 12, gap = 2;
    const w = l.orientation === 'portrait' ? cell : cell * 1.41, h = l.orientation === 'portrait' ? cell * 1.41 : cell;
    const W = l.cols * w + (l.cols - 1) * gap, H = l.rows * h + (l.rows - 1) * gap;
    let rects = '';
    for (let r = 0; r < l.rows; r++) for (let c = 0; c < l.cols; c++) {
      rects += `<rect x="${c * (w + gap)}" y="${r * (h + gap)}" width="${w}" height="${h}" rx="1.5" fill="#fff" stroke="#1e61a8" stroke-width="1.2"/>`;
    }
    const s = Math.min(1, 52 / Math.max(W, H));
    return `<svg width="${Math.round(W * s) + 2}" height="${Math.round(H * s) + 2}" viewBox="-1 -1 ${W + 2} ${H + 2}" aria-hidden="true">${rects}</svg>`;
  }

  function renderOptions(best) {
    const box = $('layouts');
    box.innerHTML = '';
    state.options.forEach((l) => {
      const label = document.createElement('label');
      label.className = 'layout-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'layout';
      input.value = keyOf(l);
      input.checked = keyOf(l) === keyOf(state.current);
      input.addEventListener('change', () => { state.choice = keyOf(l); update(); });
      const text = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = `${l.cols} × ${l.rows} ${orientLabel(l.orientation)}`;
      if (l === best) {
        const tag = document.createElement('span');
        tag.className = 'best';
        tag.textContent = 'Más grande';
        title.appendChild(tag);
      }
      text.appendChild(title);
      text.appendChild(document.createTextNode(`Imagen de ${cm(l.imageW)} × ${cm(l.imageH)} cm`));
      label.appendChild(input);
      label.insertAdjacentHTML('beforeend', gridIcon(l));
      label.appendChild(text);
      box.appendChild(label);
    });
  }

  function renderStats() {
    const l = state.current;
    $('sSize').textContent = `${cm(l.imageW)} × ${cm(l.imageH)} cm`;
    $('sSheets').textContent = `${l.sheets} ${l.paperLabel} ${orientLabel(l.orientation)} (${l.cols} × ${l.rows})`;
    $('sDpi').textContent = `${Math.round(l.dpi)} dpi`;
    const warn = $('warn');
    if (l.dpi < 150) {
      warn.textContent = `La imagen tiene poca resolución para este tamaño (${Math.round(l.dpi)} dpi): impresa puede verse pixelada. Usá una imagen más grande o menos hojas.`;
      warn.hidden = false;
    } else {
      warn.hidden = true;
    }
  }

  // ===================== Vista previa =====================
  function draw() {
    const l = state.current, v = $('view');
    $('empty').hidden = true;
    v.hidden = false;
    const k = Math.min(900 / l.posterW, 900 / l.posterH); // px de pantalla por mm
    v.width = Math.round(l.posterW * k);
    v.height = Math.round(l.posterH * k);
    const g = v.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, v.width, v.height);
    g.imageSmoothingQuality = 'high';
    g.save();
    g.beginPath();
    g.rect(0, 0, v.width, v.height);
    g.clip();
    g.drawImage(state.img, l.imageX * k, l.imageY * k, l.imageW * k, l.imageH * k);
    g.restore();
    const tiles = window.Poster.tiles(l);
    // Franjas de superposición
    if (l.overlap > 0) {
      g.fillStyle = 'rgba(30, 97, 168, 0.16)';
      tiles.forEach((t) => {
        if (t.col < l.cols) g.fillRect((t.x + t.width - l.overlap) * k, t.y * k, l.overlap * k, t.height * k);
        if (t.row < l.rows) g.fillRect(t.x * k, (t.y + t.height - l.overlap) * k, t.width * k, l.overlap * k);
      });
    }
    // Bordes de cada hoja y número
    g.setLineDash([8, 5]);
    g.lineWidth = 2;
    g.strokeStyle = '#e6007e';
    tiles.forEach((t) => g.strokeRect(t.x * k + 1, t.y * k + 1, t.width * k - 2, t.height * k - 2));
    g.setLineDash([]);
    const r = Math.max(16, Math.min(34, Math.min(l.tileW, l.tileH) * k * 0.09));
    tiles.forEach((t) => {
      const cx = (t.x + t.width / 2) * k, cy = (t.y + t.height / 2) * k;
      g.fillStyle = 'rgba(255, 255, 255, 0.88)';
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#e6007e';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = '#172033';
      g.font = `800 ${Math.round(r * 1.05)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(t.index), cx, cy + 1);
    });
  }

  // ===================== PDF =====================
  const pause = () => new Promise((r) => setTimeout(r, 0));

  $('generate').addEventListener('click', async () => {
    const l = state.current;
    if (!l || !window.jspdf) { $('status').textContent = 'No se pudo cargar el generador de PDF. Recargá la página.'; return; }
    const button = $('generate');
    button.disabled = true;
    try {
      const { jsPDF } = window.jspdf;
      const orientation = l.orientation === 'portrait' ? 'p' : 'l';
      const doc = new jsPDF({ unit: 'mm', format: l.paper, orientation, compress: true });
      const M = window.Poster.MARGIN;
      // Píxeles por mm para recortar: los de la imagen original, sin pasar de 300 dpi.
      const pxPerMm = Math.min(1 / l.scale, MAX_DPI / 25.4);
      const tiles = window.Poster.tiles(l);
      for (const t of tiles) {
        $('status').textContent = `Preparando hoja ${t.index} de ${tiles.length}…`;
        await pause();
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(t.width * pxPerMm));
        c.height = Math.max(1, Math.round(t.height * pxPerMm));
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(state.img, t.imageX * pxPerMm, t.imageY * pxPerMm, t.imageW * pxPerMm, t.imageH * pxPerMm);
        if (t.index > 1) doc.addPage(l.paper, orientation);
        doc.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', M, M, t.width, t.height, undefined, 'FAST');
        // Marquitas en el margen donde empieza la franja para pegar.
        if (l.overlap > 0) {
          doc.setDrawColor(150);
          doc.setLineWidth(0.2);
          if (t.col < l.cols) {
            const x = M + t.width - l.overlap;
            doc.line(x, M - 3, x, M - 0.8);
            doc.line(x, l.pageH - M + 0.8, x, l.pageH - M + 3);
          }
          if (t.row < l.rows) {
            const y = M + t.height - l.overlap;
            doc.line(M - 3, y, M - 0.8, y);
            doc.line(l.pageW - M + 0.8, y, l.pageW - M + 3, y);
          }
        }
        if (state.labels) {
          doc.setFontSize(6.5);
          doc.setTextColor(140);
          doc.text(`Hoja ${t.index} de ${tiles.length} · fila ${t.row}, columna ${t.col}`, l.pageW / 2, l.pageH - 1.8, { align: 'center' });
        }
      }
      const file = `${state.name}-poster-${l.cols}x${l.rows}-${l.paperLabel}.pdf`;
      doc.save(file);
      $('status').textContent = `Listo: ${file} (${tiles.length} hojas ${l.paperLabel}). Imprimilo al 100%.`;
    } catch (error) {
      $('status').textContent = `No se pudo generar el PDF: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  });

  update();
}
