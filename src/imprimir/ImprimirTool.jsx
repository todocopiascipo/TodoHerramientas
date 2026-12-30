import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { ToolHeader } from '../shell/Shell.jsx';
import { putHandoff } from '../shared/handoff.js';
import {
  PRESETS, PAPERS, ADHESIVE_FINISHES, TRAYS, DEFAULT_SETTINGS, DEFAULT_PRINTERS, DEFAULT_ASSIGNMENT,
  normalizeSettings, applyPreset, choosePaper, matchingPreset, duplexEdge, selectPages, sizeName,
  planSheets, sideLayout, pickPrinter, incompatibility, duplexMode, printJobs, summarize, price, warnings
} from './core.js';
import { readPageSizes, analyzePage, renderSide } from './preview.js';
import { buildPrintPdf } from './pdf.js';
import './imprimir.css';

const CONFIG_KEY = 'todocopias-imprimir-config';
const PDF_TYPES = /pdf$/i;
const IMAGE_TYPES = /^image\//i;
const money = (value) => `$ ${Math.round(value).toLocaleString('es-AR')}`;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(CONFIG_KEY)) || {}; } catch {}
  const printers = DEFAULT_PRINTERS.map((printer) => ({ ...printer, ...(saved.printers || []).find((item) => item.id === printer.id) }));
  return {
    printers,
    assignment: { ...DEFAULT_ASSIGNMENT, ...saved.assignment },
    prices: { bnS: 0, bnD: 0, col: 0, esp: 0, ...saved.prices }
  };
}

function isPdf(file) { return PDF_TYPES.test(file.type) || /\.pdf$/i.test(file.name); }
function isImage(file) { return IMAGE_TYPES.test(file.type) || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(file.name); }

function Segmented({ label, value, options, onChange, disabled = {} }) {
  return (
    <div className="im-row">
      <span className="im-row-label">{label}</span>
      <div className="im-seg" role="radiogroup" aria-label={label}>
        {options.map(([optionValue, text]) => (
          <button key={String(optionValue)} type="button" role="radio" aria-checked={value === optionValue}
            disabled={!!disabled[optionValue]} title={disabled[optionValue] || undefined}
            onClick={() => onChange(optionValue)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

function PresetIcon({ icon }) {
  return <span className="im-mini" aria-hidden="true">{icon.map((kind, index) => <i key={index} className={kind} />)}</span>;
}

function DropZone({ onFiles, message, images, onOpenAutofigu }) {
  const [dragging, setDragging] = useState(false);
  return (
    <section className="im-drop-wrap">
      <label className={`im-drop ${dragging ? 'im-dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); onFiles(Array.from(event.dataTransfer.files)); }}>
        <span className="im-stack" aria-hidden="true"><i /><i /><i /></span>
        <strong className="im-drop-title">Subí el PDF del cliente</strong>
        <span className="im-drop-text">Arrastralo acá o tocá el botón. Antes de imprimir vas a ver cómo sale cada hoja.</span>
        <span className="im-big-button">Elegir archivo</span>
        <input type="file" accept="application/pdf,.pdf,image/*" multiple onChange={(event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }} />
      </label>
      {images.length > 0 && (
        <div className="im-alert im-images" role="alert">
          <span><b>Las imágenes se arman en AutoFigu.</b> {plural(images.length, 'imagen cargada', 'imágenes cargadas')}.</span>
          <button type="button" onClick={onOpenAutofigu}>Abrir en AutoFigu</button>
        </div>
      )}
      {message && <p className="im-hint im-load-message">{message}</p>}
    </section>
  );
}

export default function ImprimirTool({ tool, onNavigate }) {
  const [config, setConfig] = useState(loadConfig);
  const [file, setFile] = useState(null);
  const [pages, setPages] = useState([]);
  const [settings, setSettingsState] = useState(() => applyPreset(DEFAULT_SETTINGS, 'bns'));
  const [chosenPrinter, setChosenPrinter] = useState(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [showBack, setShowBack] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [modal, setModal] = useState(null);
  const [images, setImages] = useState([]);
  const [loadMessage, setLoadMessage] = useState('');
  const [deskSize, setDeskSize] = useState({ w: 600, h: 700 });
  const [preview, setPreview] = useState({ front: null, back: null, layout: null });
  const deskRef = useRef(null);
  const frontRef = useRef(null);
  const backRef = useRef(null);
  const loadToken = useRef(0);

  const setSettings = useCallback((update) => {
    setSettingsState((current) => normalizeSettings(typeof update === 'function' ? update(current) : { ...current, ...update }));
  }, []);

  const saveConfig = useCallback((next) => {
    setConfig(next);
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(next)); } catch {}
  }, []);

  // ---------- carga ----------
  const loadPdf = useCallback(async (pdfFile) => {
    const token = ++loadToken.current;
    setLoadMessage(`Abriendo ${pdfFile.name}…`);
    try {
      const bytes = new Uint8Array(await pdfFile.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      const sizes = await readPageSizes(pdf);
      if (token !== loadToken.current) return;
      setFile((previous) => { previous?.pdf.destroy(); return { name: pdfFile.name, bytes, pdf }; });
      setPages(sizes);
      setSettings((current) => ({ ...current, range: '', off: [], copies: 1, locked: false }));
      setSheetIndex(0);
      setShowBack(false);
      setImages([]);
      setLoadMessage('');
      for (let index = 0; index < sizes.length; index += 1) {
        const result = await analyzePage(pdf, index);
        if (token !== loadToken.current) return;
        setPages((current) => current.map((page, pageIndex) => pageIndex === index ? { ...page, ...result } : page));
      }
    } catch (error) {
      console.error(error);
      if (token === loadToken.current) setLoadMessage('No se pudo abrir el PDF (¿está dañado o tiene contraseña?).');
    }
  }, [setSettings]);

  const onFiles = useCallback((files) => {
    const pdfFile = files.find(isPdf);
    if (pdfFile) { loadPdf(pdfFile); return; }
    const imageFiles = files.filter(isImage);
    if (imageFiles.length) { setImages(imageFiles); setLoadMessage(''); return; }
    setLoadMessage('Ese archivo no es un PDF.');
  }, [loadPdf]);

  const openInAutofigu = useCallback(async () => {
    try {
      await putHandoff('autofigu', images, 'imprimir');
      onNavigate?.('/autofigu');
    } catch (error) {
      console.error(error);
      setLoadMessage('No se pudieron pasar las imágenes. Abrí AutoFigu y cargalas ahí.');
    }
  }, [images, onNavigate]);

  const newJob = () => {
    loadToken.current += 1;
    file?.pdf.destroy();
    setFile(null);
    setPages([]);
    setPresenting(false);
    setModal(null);
    setChosenPrinter(null);
    setSettingsState(applyPreset(DEFAULT_SETTINGS, 'bns'));
  };

  // ---------- derivados ----------
  const selected = useMemo(() => selectPages(pages.length, settings.range, settings.off), [pages.length, settings.range, settings.off]);
  const plan = useMemo(() => planSheets(selected, { nup: settings.nup, duplex: settings.duplex }), [selected, settings.nup, settings.duplex]);
  // Solo la geometría: la vista previa no se vuelve a dibujar cada vez que se analiza una miniatura.
  const geometry = useMemo(() => pages.map(({ w, h }) => ({ w, h })), [file, pages.length]);
  const counts = summarize(selected, plan, settings);
  const printer = pickPrinter(config.printers, config.assignment, settings, chosenPrinter);
  const total = price(settings, counts, config.prices);
  const analyzed = pages.length > 0 && pages.every((page) => page.analyzed);
  const notes = pages.length ? warnings(pages, selected, settings, analyzed) : [];
  const activePreset = matchingPreset(settings);
  const blankPages = pages.map((page, index) => page.blank && selected.includes(index) ? index : -1).filter((index) => index >= 0);
  const sheet = plan.sheets[Math.min(sheetIndex, plan.sheets.length - 1)];
  const mode = duplexMode(settings, printer);
  const sizes = [...new Set(pages.map((page) => sizeName(page.w, page.h)))];

  useEffect(() => { if (sheetIndex > 0 && sheetIndex >= plan.sheets.length) setSheetIndex(Math.max(0, plan.sheets.length - 1)); }, [plan.sheets.length, sheetIndex]);

  // ---------- vista previa ----------
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return undefined;
    const observer = new ResizeObserver(([entry]) => setDeskSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(desk);
    return () => observer.disconnect();
  }, [file, presenting]);

  const sheetLayout = useMemo(() => (sheet && geometry.length ? sideLayout(geometry[sheet.front[0]], settings) : { W: 210, H: 297 }),
    [sheet, geometry, settings.nup, settings.margin]);
  const scale = Math.max(0.5, Math.min((deskSize.w - 32) / sheetLayout.W, (deskSize.h - 48) / sheetLayout.H));

  useEffect(() => {
    if (!file || !sheet) { setPreview({ front: null, back: null, layout: null }); return undefined; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const pxPerMm = scale * Math.min(2, window.devicePixelRatio || 1);
      try {
        const front = await renderSide(file.pdf, geometry, sheet.front, settings, pxPerMm, () => cancelled);
        const back = settings.duplex && sheet.back ? await renderSide(file.pdf, geometry, sheet.back, settings, pxPerMm, () => cancelled) : null;
        if (!cancelled && front) setPreview({ front: front.canvas, back: back?.canvas || null, layout: front.layout });
      } catch (error) {
        if (!cancelled) console.error(error);
      }
    }, 100);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [file, sheet, geometry, settings.color, settings.nup, settings.fit, settings.margin, settings.duplex, scale]);

  useEffect(() => {
    for (const [ref, source] of [[frontRef, preview.front], [backRef, preview.back]]) {
      const canvas = ref.current;
      if (!canvas || !source) continue;
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
    }
  }, [preview]);

  // ---------- teclado ----------
  useEffect(() => {
    if (!file) return undefined;
    const onKey = (event) => {
      if (modal || event.target.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowRight') { setSheetIndex((index) => Math.min(index + 1, plan.sheets.length - 1)); setShowBack(false); }
      else if (event.key === 'ArrowLeft') { setSheetIndex((index) => Math.max(index - 1, 0)); setShowBack(false); }
      else if (event.key === ' ' && !event.target.closest?.('button')) { event.preventDefault(); setShowBack((value) => !value); }
      else if (event.key === 'Escape') setPresenting(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, modal, plan.sheets.length]);

  const toggleOff = (index) => setSettings((current) => {
    const off = new Set(current.off);
    off.has(index) ? off.delete(index) : off.add(index);
    return { ...current, off: [...off] };
  });

  const headerActions = (
    <>
      {file && <button type="button" className="ghost" onClick={newJob}>＋ Nuevo trabajo</button>}
      <button type="button" className="ghost" onClick={() => setModal({ type: 'settings' })}>⚙ Configuración</button>
    </>
  );

  if (!file) {
    return (
      <>
        <ToolHeader tool={tool}>{headerActions}</ToolHeader>
        <DropZone onFiles={onFiles} message={loadMessage} images={images} onOpenAutofigu={openInAutofigu} />
        {modal?.type === 'settings' && <SettingsModal config={config} onChange={saveConfig} onClose={() => setModal(null)} />}
      </>
    );
  }

  const layoutW = sheetLayout.W;
  const layoutH = sheetLayout.H;
  const backLabel = settings.duplex
    ? (sheet?.back ? 'Dorso' : 'Dorso en blanco (última hoja)')
    : 'Simple faz: el dorso queda en blanco';

  return (
    <>
      <ToolHeader tool={tool}>{headerActions}</ToolHeader>
      <div className="im-app"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); onFiles(Array.from(event.dataTransfer.files)); }}>
        <aside className="im-panel">
          <div className="im-scroll">
            <div className="im-file">
              <span className="im-file-icon" aria-hidden="true">PDF</span>
              <div><b title={file.name}>{file.name}</b><span>{plural(pages.length, 'página', 'páginas')} · {sizes.slice(0, 2).join(', ')}{sizes.length > 2 ? '…' : ''}</span></div>
            </div>
            {images.length > 0 && (
              <div className="im-alert" role="alert">
                <span><b>Las imágenes se arman en AutoFigu.</b></span>
                <button type="button" onClick={openInAutofigu}>Abrir en AutoFigu</button>
              </div>
            )}

            <section className="im-sec">
              <h2>¿Cómo lo imprimimos?</h2>
              <div className="im-presets">
                {PRESETS.map((item) => (
                  <button key={item.id} type="button" className="im-tile" aria-pressed={activePreset === item.id}
                    onClick={() => { setSettings((current) => applyPreset(current, item.id)); setSheetIndex(0); setShowBack(false); }}>
                    <PresetIcon icon={item.icon} />
                    <b>{item.title}</b>
                    <span>{item.detail}</span>
                  </button>
                ))}
              </div>
            </section>

            {settings.special && (
              <section className="im-sec im-special">
                <h2>Papel especial</h2>
                <Segmented label="Papel" value={settings.paper}
                  options={Object.entries({ ilus: 'Ilustración 170 g', adh: 'Adhesivo', cham: 'Chambril 180 g' })}
                  onChange={(paper) => setSettings((current) => choosePaper(current, paper))} />
                {settings.paper === 'adh' && (
                  <Segmented label="Adhesivo" value={settings.finish} options={Object.entries(ADHESIVE_FINISHES)}
                    onChange={(finish) => setSettings({ finish })} />
                )}
                <Segmented label="Bandeja" value={settings.tray} options={Object.entries(TRAYS)} onChange={(tray) => setSettings({ tray })} />
                <p className="im-hint">Todos van con tipo de papel <b>Cuché</b> y grosor <b>Grueso 3</b>. El chambril va por la Bandeja 1; el resto, por la bypass.
                  {settings.paper === 'adh' ? ' El adhesivo sale solo simple faz.' : ' La doble faz en papel especial se hace a mano, en 2 pasos.'}</p>
              </section>
            )}

            <section className="im-sec">
              <h2>Ajustes</h2>
              <Segmented label="Tinta" value={settings.color} options={[['bn', 'Blanco y negro'], ['color', 'Color']]}
                onChange={(color) => setSettings({ color })} />
              <Segmented label="Caras" value={settings.duplex} options={[[false, 'Simple faz'], [true, 'Doble faz']]}
                disabled={{ true: settings.special && settings.paper === 'adh' ? 'El adhesivo es solo simple faz' : '' }}
                onChange={(duplex) => { setSettings({ duplex }); setSheetIndex(0); setShowBack(false); }} />
              <Segmented label="Páginas por carilla" value={settings.nup} options={[[1, '1'], [2, '2']]}
                disabled={{ 2: settings.locked ? 'Los archivos de AutoFigu van 1 por carilla' : '' }}
                onChange={(nup) => { setSettings({ nup }); setSheetIndex(0); }} />
              <div className="im-row">
                <span className="im-row-label">Copias</span>
                <div className="im-step">
                  <button type="button" aria-label="Menos copias" onClick={() => setSettings((current) => ({ ...current, copies: current.copies - 1 }))}>−</button>
                  <input type="number" min="1" max="999" inputMode="numeric" value={settings.copies} aria-label="Copias"
                    onChange={(event) => setSettings({ copies: event.target.value })} />
                  <button type="button" aria-label="Más copias" onClick={() => setSettings((current) => ({ ...current, copies: current.copies + 1 }))}>+</button>
                </div>
              </div>
            </section>

            <section className="im-sec">
              <h2>Páginas a imprimir</h2>
              <input className="im-text" value={settings.range} placeholder="Todas  (ej: 1-5, 8, 10-12)" inputMode="numeric"
                aria-label="Páginas a imprimir" onChange={(event) => { setSettings({ range: event.target.value }); setSheetIndex(0); }} />
              <p className="im-hint">Tocá una miniatura para sacarla o volver a ponerla.</p>
              {blankPages.length > 0 && (
                <div className="im-alert">
                  <span>{blankPages.length === 1 ? `La página ${blankPages[0] + 1} está en blanco` : `Hay ${blankPages.length} páginas en blanco`}</span>
                  <button type="button" onClick={() => setSettings((current) => ({ ...current, off: [...new Set([...current.off, ...blankPages])] }))}>Sacarlas</button>
                </div>
              )}
              <div className="im-grid">
                {pages.map((page, index) => (
                  <button key={index} type="button" className={`im-thumb ${selected.includes(index) ? '' : 'im-off'}`}
                    aria-pressed={selected.includes(index)} aria-label={`Página ${index + 1}`} onClick={() => toggleOff(index)}>
                    {page.thumb && <img alt="" src={page.thumb} />}
                    <em>{index + 1}</em>
                    {page.color && <span className="im-dot" title="Tiene color" />}
                    {page.blank && <span className="im-blank">EN BLANCO</span>}
                  </button>
                ))}
              </div>
            </section>

            <section className="im-sec">
              <h2>Impresora</h2>
              {printer ? (
                <div className="im-printer">
                  <b>{printer.name}</b>
                  <span>{mode === 'manual' ? (settings.special ? 'Papel especial: doble faz a mano, en 2 pasos' : 'Doble faz a mano: te guío paso a paso') : 'Lista para este trabajo'}</span>
                </div>
              ) : (
                <div className="im-alert"><span>No hay ninguna impresora habilitada para este trabajo. Revisá la Configuración.</span></div>
              )}
              <details className="im-details">
                <summary>Cambiar impresora</summary>
                <div className="im-printers">
                  {config.printers.filter((item) => item.active).map((item) => {
                    const reason = incompatibility(item, settings);
                    return (
                      <button key={item.id} type="button" className="im-pc" disabled={!!reason} aria-pressed={printer?.id === item.id}
                        onClick={() => setChosenPrinter(item.id)}>
                        <b>{item.name}</b><span>{reason || (settings.duplex && !item.duplex ? 'Doble faz a mano' : 'Sirve para este trabajo')}</span>
                      </button>
                    );
                  })}
                </div>
              </details>
            </section>

            <section className="im-sec">
              <details className="im-details">
                <summary>Más opciones</summary>
                <Segmented label="Tamaño" value={settings.fit} options={[['fit', 'Ajustar a A4'], ['real', 'Tamaño real']]}
                  disabled={{ real: settings.nup > 1 ? 'Con 2 por carilla siempre se ajusta' : '', fit: settings.locked ? 'Los archivos de AutoFigu van a tamaño real' : '' }}
                  onChange={(fit) => setSettings({ fit })} />
                <Segmented label="Margen" value={settings.margin} options={[[true, 'Con margen'], [false, 'Sin margen']]}
                  disabled={{ true: settings.locked ? 'Los archivos de AutoFigu van sin margen' : '' }}
                  onChange={(margin) => setSettings({ margin })} />
                <p className="im-hint">“Con margen” deja 4 mm libres para que la impresora no corte los bordes.</p>
              </details>
            </section>
          </div>

          <div className="im-foot">
            <div className="im-sum">
              <div><b>{counts.pages}</b> pág. → <b>{counts.sides}</b> carilla{counts.sides !== 1 ? 's' : ''} → <b>{counts.sheets}</b> hoja{counts.sheets !== 1 ? 's' : ''}{settings.copies > 1 && <> ({settings.copies} copias)</>}</div>
              {total !== null && <div className="im-total">{money(total)}</div>}
            </div>
            <button type="button" className="im-go" disabled={!selected.length || !printer} onClick={() => setModal({ type: 'print', step: 0 })}>
              ⬇ Descargar PDF listo
            </button>
          </div>
        </aside>

        <section className={`im-stage ${presenting ? 'im-present' : ''}`}>
          <div className="im-bar">
            <div className="im-nav">
              <button type="button" aria-label="Hoja anterior" disabled={sheetIndex <= 0} onClick={() => { setSheetIndex(sheetIndex - 1); setShowBack(false); }}>‹</button>
              <span>{plan.sheets.length ? `Hoja ${Math.min(sheetIndex, plan.sheets.length - 1) + 1} de ${plan.sheets.length}` : 'Sin páginas'}</span>
              <button type="button" aria-label="Hoja siguiente" disabled={sheetIndex >= plan.sheets.length - 1} onClick={() => { setSheetIndex(sheetIndex + 1); setShowBack(false); }}>›</button>
            </div>
            <div className="im-spacer" />
            <button type="button" className="ghost" onClick={() => setShowBack(!showBack)}>↻ {showBack ? 'Ver frente' : 'Dar vuelta la hoja'}</button>
            <button type="button" className="ghost" onClick={() => setPresenting(!presenting)}>{presenting ? '✕ Cerrar' : '⛶ Mostrar al cliente'}</button>
          </div>
          <div className="im-desk" ref={deskRef}>
            {sheet && (
              <button type="button" className={`im-card ${showBack ? 'im-flip' : ''}`} aria-label={showBack ? 'Ver el frente' : 'Ver el dorso'}
                style={{ width: layoutW * scale, height: layoutH * scale }} onClick={() => setShowBack(!showBack)}>
                <span className="im-face im-front"><span className="im-face-label">Frente</span><canvas ref={frontRef} /></span>
                <span className="im-face im-back">
                  <span className="im-face-label">Dorso</span>
                  {settings.duplex && sheet.back ? <canvas ref={backRef} /> : <span className="im-blankface">{backLabel}</span>}
                </span>
              </button>
            )}
          </div>
          <div className="im-notes">
            {notes.map((note) => <span key={note.text} className={`im-note ${note.kind === 'warn' ? 'im-warn' : ''}`}>{note.text}</span>)}
            {settings.duplex && <span className="im-note">{duplexEdge(settings) === 'short' ? 'Plan lector: se da vuelta por el borde corto, como un libro apaisado' : 'Doble faz: tocá la hoja para ver el dorso'}</span>}
          </div>
        </section>
      </div>

      {modal?.type === 'print' && printer && (
        <PrintModal file={file} pages={pages} settings={settings} sheets={plan.sheets} printer={printer}
          step={modal.step} onStep={(step) => setModal({ type: 'print', step })} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'settings' && <SettingsModal config={config} onChange={saveConfig} onClose={() => setModal(null)} />}
    </>
  );
}

function downloadBlob(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function PrintModal({ file, pages, settings, sheets, printer, step, onStep, onClose }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { mode, jobs } = printJobs(sheets, settings, printer);
  const job = jobs[step];
  const manual = jobs.length > 1;
  const faces = job.faces.length;
  const edge = duplexEdge(settings) === 'short' ? 'borde corto' : 'borde largo';
  const paper = settings.paper === 'adh' ? `Adhesivo ${ADHESIVE_FINISHES[settings.finish].toLowerCase()}` : PAPERS[settings.paper];
  const checklist = [
    ['Impresora', printer.name],
    ['Tamaño de papel', 'A4'],
    ['Escala', '100 % / Tamaño real (no “Ajustar”)'],
    ['Márgenes', 'Ninguno'],
    ['Doble cara', mode === 'auto' ? `Sí, ${edge}` : 'No'],
    ['Color', settings.color === 'bn' ? 'Blanco y negro' : 'Color'],
    ['Copias', '1 (ya están incluidas en el PDF)']
  ];
  if (settings.special) checklist.push(['Bandeja', TRAYS[settings.tray]], ['Tipo de papel', 'Cuché'], ['Grosor', 'Grueso 3']);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const download = async () => {
    setBusy(true);
    setMessage('Preparando el PDF…');
    try {
      const base = file.name.replace(/\.pdf$/i, '');
      const suffix = manual ? (job.step === 'frentes' ? ' - frentes' : ' - dorsos') : '';
      const bytes = await buildPrintPdf(file.bytes, pages, job.faces, settings, { title: base });
      downloadBlob(bytes, `${base}${suffix} - listo.pdf`);
      setMessage('PDF descargado. Abrilo e imprimilo con las opciones de arriba.');
    } catch (error) {
      console.error(error);
      setMessage(/encrypt/i.test(String(error?.message)) ? 'El PDF tiene contraseña o está protegido: no se puede rearmar.' : 'Algo falló al preparar el PDF.');
    }
    setBusy(false);
  };

  return (
    <div className="im-modal" role="dialog" aria-modal="true" aria-label={job.title} onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="im-box">
        <h3>{job.title}</h3>
        <p className="im-sub">{plural(faces, 'carilla', 'carillas')} en A4 · {settings.color === 'bn' ? 'blanco y negro' : 'color'}{settings.special ? ` · ${paper}` : ''}
          {manual && step === 0 ? '. Después te pido que vuelvas a cargar la pila.' : ''}</p>
        {manual && step === 1 && (
          <div className="im-flipdraw">
            <svg viewBox="0 0 160 90" aria-hidden="true"><rect x="8" y="22" width="44" height="58" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" /><path d="M16 34h28M16 42h28M16 50h20" stroke="currentColor" strokeWidth="2" /><path d="M62 50 q18 -30 36 0" fill="none" stroke="#d4006f" strokeWidth="3" /><path d="M93 44l5 6 5-7" fill="none" stroke="#d4006f" strokeWidth="3" /><rect x="108" y="22" width="44" height="58" rx="3" fill="#fff" stroke="currentColor" strokeWidth="2" /><text x="130" y="56" fontSize="12" textAnchor="middle" fill="#333">blanco</text></svg>
            <p><b>Sacá la pila impresa y volvé a cargarla en la {settings.special ? TRAYS[settings.tray] : 'bandeja'}</b>, con el lado en blanco para imprimir, {printer.reverse ? 'dada vuelta de arriba hacia abajo' : 'sin cambiar el orden'}. La primera vez, probá con 2 hojas.</p>
          </div>
        )}
        {settings.special && (
          <div className="im-check">
            <b>Antes, en la Ricoh C300:</b>
            <ul>
              <li>Poné el papel <b>{paper}</b> en la <b>{TRAYS[settings.tray]}</b>.</li>
              <li>En el panel de esa bandeja: grosor <b>Grueso 3</b> y tipo <b>Satinado</b> (es el mismo cuché).</li>
            </ul>
          </div>
        )}
        <div className="im-check">
          <b>Sin el agente de impresión, en la ventana de impresión elegí:</b>
          <ul>{checklist.map(([label, value]) => <li key={label}>{label}: <b>{value}</b></li>)}</ul>
          {settings.special && <p className="im-hint">Bandeja, tipo y grosor están en las preferencias del driver: en Chrome, “Imprimir con el diálogo del sistema” (Ctrl+Shift+P) → Preferencias.</p>}
        </div>
        <div className="im-acts">
          <button type="button" className="im-go" disabled={busy} onClick={download}>⬇ Descargar PDF listo{manual ? (step === 0 ? ' (frentes)' : ' (dorsos)') : ''}</button>
        </div>
        <p className="im-msg" aria-live="polite">{message}</p>
        <div className="im-acts">
          {manual && step === 0 && <button type="button" className="secondary" disabled={busy} onClick={() => { setMessage(''); onStep(1); }}>Ya salieron los frentes → Paso 2</button>}
          {manual && step === 1 && <button type="button" className="ghost" disabled={busy} onClick={() => { setMessage(''); onStep(0); }}>← Volver al paso 1</button>}
          <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ config, onChange, onClose }) {
  const updatePrinter = (id, changes) => onChange({ ...config, printers: config.printers.map((printer) => printer.id === id ? { ...printer, ...changes } : printer) });
  const flags = [
    ['active', 'Habilitada'], ['color', 'Imprime a color'], ['duplex', 'Doble faz automática'],
    ['special', 'Papeles especiales'], ['colorOnly', 'Solo color y especiales (no B/N)'], ['reverse', 'Doble faz a mano: dorsos en orden inverso']
  ];
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="im-modal" role="dialog" aria-modal="true" aria-label="Configuración" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="im-box im-settings">
        <h3>Configuración del local</h3>
        <p className="im-sub">Se guarda en esta computadora. Cuando esté el agente de impresión, la asignación de impresoras va a vivir ahí.</p>

        <h4>Precios (opcional)</h4>
        <div className="im-prices">
          {[['bnS', 'B/N simple faz, por carilla'], ['bnD', 'B/N doble faz, por carilla'], ['col', 'Color, por carilla'], ['esp', 'Papel especial, por hoja']].map(([key, label]) => (
            <label key={key}>{label}
              <input className="im-text" type="number" min="0" value={config.prices[key] || ''}
                onChange={(event) => onChange({ ...config, prices: { ...config.prices, [key]: Number(event.target.value) || 0 } })} />
            </label>
          ))}
        </div>
        <p className="im-hint">Si los dejás vacíos, no se muestra el total.</p>

        <h4>Impresora de cada preset</h4>
        <div className="im-assign">
          {PRESETS.map((item) => {
            const settings = applyPreset(DEFAULT_SETTINGS, item.id);
            const options = config.printers.filter((printer) => !incompatibility(printer, settings));
            return (
              <label key={item.id}>{item.title}
                <select value={config.assignment[item.id] || ''} onChange={(event) => onChange({ ...config, assignment: { ...config.assignment, [item.id]: event.target.value } })}>
                  {!options.some((printer) => printer.id === config.assignment[item.id]) && <option value={config.assignment[item.id] || ''}>— elegí —</option>}
                  {options.map((printer) => <option key={printer.id} value={printer.id}>{printer.name}</option>)}
                </select>
              </label>
            );
          })}
        </div>

        <h4>Impresoras</h4>
        {config.printers.map((printer) => (
          <div key={printer.id} className={`im-pe ${printer.active ? '' : 'im-inactive'}`}>
            <input className="im-text" value={printer.name} aria-label="Nombre de la impresora" onChange={(event) => updatePrinter(printer.id, { name: event.target.value })} />
            <div className="im-flags">
              {flags.map(([key, label]) => (
                <label key={key}><input type="checkbox" checked={!!printer[key]} onChange={(event) => updatePrinter(printer.id, { [key]: event.target.checked })} /> {label}</label>
              ))}
            </div>
          </div>
        ))}
        <div className="im-acts">
          <button type="button" className="ghost" onClick={() => onChange({ printers: DEFAULT_PRINTERS, assignment: DEFAULT_ASSIGNMENT, prices: config.prices })}>Volver a las impresoras de fábrica</button>
          <button type="button" className="primary" onClick={onClose}>Listo</button>
        </div>
      </div>
    </div>
  );
}
