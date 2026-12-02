import {
  PDFDocument, degrees,
  pushGraphicsState, popGraphicsState, rectangle, clip, endPath
} from 'pdf-lib';
import { A4, composeSheetFace } from './core.js';
import { embedNormalizedPage } from '../shared/pdfPage.js';

const PT = 72 / 25.4;
export const A4_PT = [A4.w * PT, A4.h * PT];

// Arma el PDF final de forma vectorial: cada página original se embebe una sola vez
// (embedPage) y se dibuja girada y escalada en hojas A4 verticales (§9).
// faces: [{ side: [índices] | null, back }]; null es un dorso en blanco.
// El B/N no se aplica en el PDF: lo hace la cola de Windows (monochrome) o, sin agente,
// la ventana de impresión. Una capa de fusión "Saturation" no se ve igual en todos los
// visores (PDF.js la pinta gris entera), por eso no se usa.
export async function buildPrintPdf(sourceBytes, pages, faces, settings, { title = '' } = {}) {
  const source = await PDFDocument.load(sourceBytes);
  const output = await PDFDocument.create();
  output.setTitle(title || 'Trabajo de impresión');
  output.setCreator('Todo Copias - Imprimir');
  output.catalog.getOrCreateViewerPreferences().setPrintScaling('None');

  const embedded = new Map();
  const embed = async (pageIndex) => {
    if (!embedded.has(pageIndex)) embedded.set(pageIndex, await embedNormalizedPage(output, source.getPage(pageIndex)));
    return embedded.get(pageIndex);
  };

  for (const face of faces) {
    const page = output.addPage(A4_PT);
    if (!face.side) continue;
    const { items } = composeSheetFace(pages, face.side, settings, face.back);
    for (const item of items) {
      const form = await embed(item.pageIndex);
      const width = item.w * PT;
      const height = item.h * PT;
      const angle = -item.rotation * Math.PI / 180;
      const cx = item.cx * PT;
      const cy = (A4.h - item.cy) * PT;
      page.pushOperators(
        pushGraphicsState(),
        rectangle(item.clip.x * PT, (A4.h - item.clip.y - item.clip.h) * PT, item.clip.w * PT, item.clip.h * PT),
        clip(), endPath()
      );
      page.drawPage(form, {
        x: cx - (Math.cos(angle) * width - Math.sin(angle) * height) / 2,
        y: cy - (Math.sin(angle) * width + Math.cos(angle) * height) / 2,
        width, height, rotate: degrees(-item.rotation)
      });
      page.pushOperators(popGraphicsState());
    }
  }
  return output.save();
}
