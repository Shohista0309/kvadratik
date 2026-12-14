import type {
  BoundingBox,
  CanvasBackground,
  CanvasElement,
  ShapeElement,
  StrokeElement,
  TextElement,
  ThemeMode,
  ViewportTransform,
} from '../types/whiteboard';

export function screenToWorld(
  screenX: number,
  screenY: number,
  viewport: ViewportTransform
): { x: number; y: number } {
  return {
    x: (screenX - viewport.offsetX) / viewport.scale,
    y: (screenY - viewport.offsetY) / viewport.scale,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  viewport: ViewportTransform
): { x: number; y: number } {
  return {
    x: worldX * viewport.scale + viewport.offsetX,
    y: worldY * viewport.scale + viewport.offsetY,
  };
}

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  viewport: ViewportTransform,
  bg: CanvasBackground,
  theme: ThemeMode
): void {
  const fill =
    theme === 'dark' ? '#0b1120' : theme === 'slate' ? '#f1f5f9' : '#ffffff';
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);

  if (bg === 'plain') return;

  const spacing = 28 * viewport.scale;
  if (spacing < 8) return;

  const startX = ((viewport.offsetX % spacing) + spacing) % spacing;
  const startY = ((viewport.offsetY % spacing) + spacing) % spacing;

  if (bg === 'dots') {
    ctx.fillStyle =
      theme === 'dark'
        ? 'rgba(148, 163, 184, 0.22)'
        : 'rgba(100, 116, 139, 0.22)';
    const radius = Math.max(1, Math.min(1.8, viewport.scale * 1.15));
    for (let x = startX; x < width; x += spacing) {
      for (let y = startY; y < height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (bg === 'grid') {
    ctx.strokeStyle =
      theme === 'dark'
        ? 'rgba(148, 163, 184, 0.1)'
        : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x < width; x += spacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = startY; y < height; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: StrokeElement): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  if (pts.length === 1) {
    const r = Math.max(1, (stroke.width * (0.6 + pts[0].pressure * 0.7)) / 2);
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Check if pressure varies meaningfully (stylus/touch pressure)
  const hasPressureVariation = pts.some((p) => Math.abs(p.pressure - pts[0].pressure) > 0.04);

  if (!hasPressureVariation) {
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  } else {
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const avgP = (p0.pressure + p1.pressure) / 2;
      ctx.lineWidth = Math.max(0.8, stroke.width * (0.55 + avgP * 0.9));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeElement): void {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = shape.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const { x1, y1, x2, y2 } = shape;

  if (shape.shape === 'line') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (shape.shape === 'rectangle') {
    ctx.strokeRect(
      Math.min(x1, x2),
      Math.min(y1, y2),
      Math.abs(x2 - x1),
      Math.abs(y2 - y1)
    );
  } else if (shape.shape === 'circle') {
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (shape.shape === 'arrow') {
    drawArrowHead(ctx, x1, y1, x2, y2, Math.max(10, shape.width * 3.5));
  } else if (shape.shape === 'axes') {
    // Draw 2D Cartesian coordinate axes inside the dragged box
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    drawArrowHead(ctx, left, cy, right, cy, 10);
    drawArrowHead(ctx, cx, bottom, cx, top, 10);
  }

  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen: number
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
}

export function drawTextElement(ctx: CanvasRenderingContext2D, el: TextElement): void {
  ctx.save();
  ctx.fillStyle = el.color;
  ctx.font = `500 ${el.fontSize}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  const lines = el.text.split('\n');
  lines.forEach((line, idx) => {
    ctx.fillText(line, el.x, el.y + idx * el.fontSize * 1.35);
  });
  ctx.restore();
}

export function drawElement(ctx: CanvasRenderingContext2D, el: CanvasElement): void {
  if (el.kind === 'stroke') {
    drawStroke(ctx, el);
  } else if (el.kind === 'shape') {
    drawShape(ctx, el);
  } else if (el.kind === 'text') {
    drawTextElement(ctx, el);
  }
  // 'math' elements are rendered as rich interactive KaTeX overlays in MathObjectsLayer,
  // and drawn via exportService during PNG/PDF export.
}

export function drawSelectionBox(ctx: CanvasRenderingContext2D, box: BoundingBox): void {
  ctx.save();
  ctx.strokeStyle = '#2563eb';
  ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(box.x, box.y, box.width, box.height);
  ctx.strokeRect(box.x, box.y, box.width, box.height);
  ctx.restore();
}
