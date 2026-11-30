// PDF en Presupuestos: lee sólo la cantidad de páginas. El tipo de impresión,
// la faz y las páginas a imprimir los elige la persona.
// Script clásico: expone window.PresupuestoPdf (los tests lo cargan con node:vm).
(function (global) {
  const PDFJS_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  const PDFJS_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  // Interpreta "1-5, 8, 10-12" para un PDF de pageCount páginas.
  // Devuelve { pages: [números ordenados sin repetir], error }.
  function parsePageSelection(text, pageCount) {
    const clean = String(text || "").trim();
    if (!clean) return { pages: [], error: "Escribí las páginas, por ejemplo 1-5, 8." };
    const pages = new Set();
    for (const rawPart of clean.split(/[,;]+/)) {
      const part = rawPart.trim();
      if (!part) continue;
      const match = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
      if (!match) return { pages: [], error: `"${part}" no es una página ni un rango válido.` };
      let from = Number(match[1]);
      let to = match[2] === undefined ? from : Number(match[2]);
      if (from > to) [from, to] = [to, from];
      if (from < 1 || to > pageCount) {
        return { pages: [], error: `El PDF tiene ${pageCount} ${pageCount === 1 ? "página" : "páginas"}: "${part}" queda afuera.` };
      }
      for (let page = from; page <= to; page += 1) pages.add(page);
    }
    if (!pages.size) return { pages: [], error: "Escribí las páginas, por ejemplo 1-5, 8." };
    return { pages: [...pages].sort((a, b) => a - b), error: null };
  }

  // Modos de faz: "simple" (una página por hoja), "duplex" (una página por faz)
  // y "booklet" (plan lector: dos páginas por carilla, doble faz, A4 apaisado).
  // También acepta true/false por compatibilidad (true = doble faz).
  function normalizeMode(mode) {
    if (mode === true) return "duplex";
    if (mode === "duplex" || mode === "booklet") return mode;
    return "simple";
  }

  // Impresiones que se cobran: cada faz impresa cuenta una.
  // Plan lector pone dos páginas en cada faz, así que son la mitad.
  function printsFor(pageCount, mode) {
    const count = Math.max(0, Number(pageCount) || 0);
    return normalizeMode(mode) === "booklet" ? Math.ceil(count / 2) : count;
  }

  // Hojas físicas (definen el anillado). Simple: una por página. Doble faz: dos páginas
  // por hoja. Plan lector: cuatro páginas por hoja (dos por carilla).
  function sheetsFor(pageCount, mode) {
    const count = Math.max(0, Number(pageCount) || 0);
    const perSheet = { simple: 1, duplex: 2, booklet: 4 }[normalizeMode(mode)];
    return Math.ceil(count / perSheet);
  }

  // Elige el anillado más chico donde entran las hojas. options: [{ id, maxSheets }].
  function suggestBinding(sheetCount, options) {
    if (!sheetCount) return null;
    const sorted = [...options].sort((a, b) => a.maxSheets - b.maxSheets);
    const fit = sorted.find((option) => option.maxSheets >= sheetCount);
    if (fit) return { option: fit, quantity: 1 };
    const largest = sorted[sorted.length - 1];
    return { option: largest, quantity: Math.ceil(sheetCount / largest.maxSheets), tooMany: true };
  }

  let pdfjsPromise = null;

  function loadPdfJs() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    if (!pdfjsPromise) {
      pdfjsPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = PDFJS_URL;
        script.onload = () => {
          global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
          resolve(global.pdfjsLib);
        };
        script.onerror = () => {
          pdfjsPromise = null;
          reject(new Error("No se pudo cargar el lector de PDF. Revisá la conexión a internet."));
        };
        document.head.appendChild(script);
      });
    }
    return pdfjsPromise;
  }

  async function countPages(file) {
    const pdfjs = await loadPdfJs();
    try {
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const count = pdf.numPages;
      await pdf.destroy();
      return count;
    } catch (error) {
      if (error && error.name === "PasswordException") throw new Error(`${file.name}: el PDF tiene contraseña.`);
      throw new Error(`${file.name}: no se pudo leer el PDF.`);
    }
  }

  global.PresupuestoPdf = { parsePageSelection, normalizeMode, printsFor, sheetsFor, suggestBinding, countPages };
})(typeof window !== "undefined" ? window : globalThis);
