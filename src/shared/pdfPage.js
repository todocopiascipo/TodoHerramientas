import { PDFName, rgb } from 'pdf-lib';

// Embebe una página de un PDF ya cargado normalizando /Rotate, el origen del CropBox
// y /UserUnit, para que coincida con lo que muestra PDF.js. Lo usan Tarjetas e Imprimir.
export async function embedNormalizedPage(document, sourcePage) {
  const crop = sourcePage.getCropBox();
  if (!sourcePage.node.Contents()) {
    sourcePage.drawRectangle({ ...crop, color: rgb(1, 1, 1) });
  }
  const angle = ((sourcePage.getRotation().angle % 360) + 360) % 360;
  const unit = Number(sourcePage.node.get(PDFName.of('UserUnit'))?.asNumber?.() || 1);
  const { x, y, width: w, height: h } = crop;
  const matrices = {
    0: [unit, 0, 0, unit, -x * unit, -y * unit],
    90: [0, -unit, unit, 0, -y * unit, (x + w) * unit],
    180: [-unit, 0, 0, -unit, (x + w) * unit, (y + h) * unit],
    270: [0, unit, -unit, 0, (y + h) * unit, -x * unit]
  };
  const embedded = await document.embedPage(sourcePage, {
    left: x, bottom: y, right: x + w, top: y + h
  }, matrices[angle]);
  // drawPage escala con estas medidas; la matriz del form ya normaliza el origen.
  embedded.width = (angle % 180 ? h : w) * unit;
  embedded.height = (angle % 180 ? w : h) * unit;
  return embedded;
}
