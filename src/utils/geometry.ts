import type { BoundingBox, CanvasElement, Point, ShapeElement, StrokeElement } from '../types/whiteboard';

export function distanceBetween(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function getStrokeBoundingBox(stroke: StrokeElement): BoundingBox {
  if (stroke.points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(2, stroke.width);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(1, maxX - minX + pad * 2),
    height: Math.max(1, maxY - minY + pad * 2),
  };
}

export function getShapeBoundingBox(shape: ShapeElement): BoundingBox {
  const minX = Math.min(shape.x1, shape.x2);
  const minY = Math.min(shape.y1, shape.y2);
  const maxX = Math.max(shape.x1, shape.x2);
  const maxY = Math.max(shape.y1, shape.y2);
  const pad = Math.max(4, shape.width);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(2, maxX - minX + pad * 2),
    height: Math.max(2, maxY - minY + pad * 2),
  };
}

export function getElementBoundingBox(el: CanvasElement): BoundingBox {
  if (el.kind === 'stroke') return getStrokeBoundingBox(el);
  if (el.kind === 'shape') return getShapeBoundingBox(el);
  if (el.kind === 'text') {
    const lines = el.text.split('\n');
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    return {
      x: el.x,
      y: el.y,
      width: maxLen * el.fontSize * 0.62 + 12,
      height: lines.length * el.fontSize * 1.35 + 8,
    };
  }
  // math element approximate bounding box
  return {
    x: el.x,
    y: el.y,
    width: Math.max(180, el.expression.length * 10 + 48),
    height: el.resultLatex ? 96 : 64,
  };
}

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function mergeBoundingBoxes(boxes: BoundingBox[]): BoundingBox {
  if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function pointNearSegment(p: { x: number; y: number }, a: Point, b: Point, threshold: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return distanceBetween(p, a) <= threshold;
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY) <= threshold;
}

export function doesEraserHitElement(
  point: { x: number; y: number },
  radius: number,
  el: CanvasElement
): boolean {
  if (el.kind === 'stroke') {
    const threshold = radius + el.width / 2;
    for (let i = 0; i < el.points.length; i++) {
      if (i === 0) {
        if (distanceBetween(point, el.points[0]) <= threshold) return true;
      } else if (pointNearSegment(point, el.points[i - 1], el.points[i], threshold)) {
        return true;
      }
    }
    return false;
  }
  const box = getElementBoundingBox(el);
  return (
    point.x >= box.x - radius &&
    point.x <= box.x + box.width + radius &&
    point.y >= box.y - radius &&
    point.y <= box.y + box.height + radius
  );
}
