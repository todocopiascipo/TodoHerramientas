import { MM_PER_PT, sideItems, classifyPixels } from './core.js';

// Vista previa con PDF.js: dibuja una carilla en su propio marco (apaisada si corresponde),
// con la misma geometría que el PDF final (core.sideItems).

export async function readPageSizes(pdf) {
  const pages = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    pages.push({ w: viewport.width * MM_PER_PT, h: viewport.height * MM_PER_PT, thumb: null, blank: false, color: false, analyzed: false });
  }
  return pages;
}

export async function analyzePage(pdf, index) {
  const page = await pdf.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 120 / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  const result = classifyPixels(context.getImageData(0, 0, canvas.width, canvas.height).data);
  return { ...result, thumb: canvas.toDataURL('image/jpeg', 0.7), analyzed: true };
}

export async function renderSide(pdf, pages, side, settings, pxPerMm, isCancelled = () => false) {
  const { layout, items } = sideItems(pages, side, settings);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(layout.W * pxPerMm);
  canvas.height = Math.round(layout.H * pxPerMm);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const item of items) {
    if (isCancelled()) return null;
    const page = await pdf.getPage(item.pageIndex + 1);
    const viewport = page.getViewport({ scale: item.scale * pxPerMm * MM_PER_PT });
    const temp = document.createElement('canvas');
    temp.width = Math.max(1, Math.ceil(viewport.width));
    temp.height = Math.max(1, Math.ceil(viewport.height));
    const tempContext = temp.getContext('2d');
    tempContext.fillStyle = '#fff';
    tempContext.fillRect(0, 0, temp.width, temp.height);
    await page.render({ canvasContext: tempContext, viewport, canvas: temp }).promise;
    context.save();
    context.beginPath();
    context.rect(item.clip.x * pxPerMm, item.clip.y * pxPerMm, item.clip.w * pxPerMm, item.clip.h * pxPerMm);
    context.clip();
    if (settings.color === 'bn') context.filter = 'grayscale(1)';
    context.drawImage(temp, item.rect.x * pxPerMm, item.rect.y * pxPerMm, item.rect.w * pxPerMm, item.rect.h * pxPerMm);
    context.restore();
  }
  return { canvas, layout };
}
