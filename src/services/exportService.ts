import { jsPDF } from 'jspdf';
import type { BoardDocument, MathElement, ThemeMode } from '../types/whiteboard';
import { drawElement } from '../canvas/renderer';
import { getElementBoundingBox, mergeBoundingBoxes } from '../utils/geometry';

function drawMathCardToCanvas(
  ctx: CanvasRenderingContext2D,
  el: MathElement,
  theme: ThemeMode
): void {
  const isDark = theme === 'dark';
  const padding = 14;
  const line1 = el.expression;
  const line2 = el.resultLatex ? `= ${el.resultLatex.replace(/\\begin\{bmatrix\}|\\end\{bmatrix\}/g, '').replace(/\\\\/g, ' ; ').replace(/&/g, ' ')}` : '';

  ctx.save();
  ctx.font = '600 15px "JetBrains Mono", monospace';
  const w1 = ctx.measureText(line1).width;
  ctx.font = '500 14px "JetBrains Mono", monospace';
  const w2 = line2 ? ctx.measureText(line2).width : 0;

  const boxW = Math.max(180, Math.max(w1, w2) + padding * 2);
  const boxH = line2 ? 72 : 46;

  ctx.fillStyle = isDark ? '#1e293b' : '#ffffff';
  ctx.strokeStyle = isDark ? '#3b82f6' : '#2563eb';
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.roundRect(el.x, el.y, boxW, boxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isDark ? '#93c5fd' : '#1d4ed8';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText(line1, el.x + padding, el.y + 26);

  if (line2) {
    ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText(line2, el.x + padding, el.y + 52);
  }
  ctx.restore();
}

export function renderBoardToOffscreenCanvas(
  board: BoardDocument,
  theme: ThemeMode = 'light'
): HTMLCanvasElement {
  const boxes = board.elements.map((el) => getElementBoundingBox(el));
  const bounds =
    boxes.length > 0
      ? mergeBoundingBoxes(boxes)
      : { x: 0, y: 0, width: 1200, height: 800 };

  const margin = 60;
  const width = Math.max(960, Math.ceil(bounds.width + margin * 2));
  const height = Math.max(640, Math.ceil(bounds.height + margin * 2));

  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(2, 2);
  ctx.fillStyle = theme === 'dark' ? '#0f172a' : theme === 'slate' ? '#f1f5f9' : '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header watermark inside exported image
  ctx.fillStyle = theme === 'dark' ? '#64748b' : '#94a3b8';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(`USTOZ BILMASIN — ${board.title}`, 20, 26);

  ctx.save();
  const offsetX = boxes.length > 0 ? -bounds.x + margin : 0;
  const offsetY = boxes.length > 0 ? -bounds.y + margin : 0;
  ctx.translate(offsetX, offsetY);

  for (const el of board.elements) {
    if (el.kind === 'math') {
      drawMathCardToCanvas(ctx, el, theme);
    } else {
      drawElement(ctx, el);
    }
  }
  ctx.restore();

  return canvas;
}

export function exportBoardAsPng(board: BoardDocument, theme: ThemeMode = 'light'): void {
  const canvas = renderBoardToOffscreenCanvas(board, theme);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeTitle = board.title.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'board';
  link.download = `${safeTitle}.png`;
  link.href = dataUrl;
  link.click();
}

export function exportBoardAsPdf(board: BoardDocument, theme: ThemeMode = 'light'): void {
  const canvas = renderBoardToOffscreenCanvas(board, theme);
  const imgData = canvas.toDataURL('image/png');
  const imgW = canvas.width / 2;
  const imgH = canvas.height / 2;

  const orientation = imgW >= imgH ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'pt',
    format: [imgW, imgH],
  });

  pdf.addImage(imgData, 'PNG', 0, 0, imgW, imgH);
  const safeTitle = board.title.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'board';
  pdf.save(`${safeTitle}.pdf`);
}
