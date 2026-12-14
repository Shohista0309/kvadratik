import type {
  HandwritingRecognitionProvider,
  RecognitionCandidate,
  RecognitionRequest,
  RecognitionResult,
} from '../types/recognition';
import type { BoundingBox, Point, StrokeElement } from '../types/whiteboard';
import { expressionToLatex } from '../mathematics/latexFormatter';
import { getStrokeBoundingBox } from '../utils/geometry';

interface TokenCluster {
  strokes: StrokeElement[];
  box: BoundingBox;
  centerX: number;
  centerY: number;
  guess: string;
  confidence: number;
}

function strokeAspectRatio(box: BoundingBox): number {
  return box.width / Math.max(1, box.height);
}

function pathLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

function isClosedLoop(pts: Point[], box: BoundingBox): boolean {
  if (pts.length < 6) return false;
  const start = pts[0];
  const end = pts[pts.length - 1];
  const diag = Math.hypot(box.width, box.height);
  return Math.hypot(end.x - start.x, end.y - start.y) < Math.max(12, diag * 0.35);
}

function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const ccw = (p1: Point, p2: Point, p3: Point) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2);
}

function strokesCross(s1: StrokeElement, s2: StrokeElement): boolean {
  const p1 = s1.points;
  const p2 = s2.points;
  const step1 = Math.max(1, Math.floor(p1.length / 12));
  const step2 = Math.max(1, Math.floor(p2.length / 12));
  for (let i = 0; i < p1.length - step1; i += step1) {
    for (let j = 0; j < p2.length - step2; j += step2) {
      if (segmentsIntersect(p1[i], p1[i + step1], p2[j], p2[j + step2])) {
        return true;
      }
    }
  }
  return false;
}

function isHorizontalBar(stroke: StrokeElement, box: BoundingBox): boolean {
  return box.width > Math.max(12, box.height * 2.2) && pathLength(stroke.points) < box.width * 1.45;
}

function isVerticalBar(stroke: StrokeElement, box: BoundingBox): boolean {
  return box.height > Math.max(14, box.width * 2.2) && pathLength(stroke.points) < box.height * 1.45;
}

function classifySingleStroke(stroke: StrokeElement, box: BoundingBox): { guess: string; confidence: number } {
  const pts = stroke.points;
  if (pts.length < 2) return { guess: '·', confidence: 0.45 };

  const ar = strokeAspectRatio(box);
  const len = pathLength(pts);
  const diag = Math.hypot(box.width, box.height);

  if (isHorizontalBar(stroke, box)) {
    return { guess: '-', confidence: 0.78 };
  }
  if (isVerticalBar(stroke, box)) {
    return { guess: '1', confidence: 0.68 };
  }
  if (isClosedLoop(pts, box) && ar >= 0.45 && ar <= 1.55 && len > diag * 1.6) {
    return { guess: '0', confidence: 0.72 };
  }

  // Tall bracket-like stroke: check horizontal excursion at top/bottom vs middle
  if (box.height > box.width * 1.8 && pts.length >= 4) {
    const topX = pts[0].x;
    const botX = pts[pts.length - 1].x;
    const midX = pts[Math.floor(pts.length / 2)].x;
    if (topX > midX + box.width * 0.25 && botX > midX + box.width * 0.25) {
      return { guess: '[', confidence: 0.66 };
    }
    if (topX < midX - box.width * 0.25 && botX < midX - box.width * 0.25) {
      return { guess: ']', confidence: 0.66 };
    }
  }

  // Check if stroke goes diagonally up-right and then down-right or vice versa
  const start = pts[0];
  const end = pts[pts.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  if (len > diag * 1.9 && Math.abs(dy) < box.height * 0.5) {
    return { guess: '2', confidence: 0.48 };
  }
  if (dx > 0 && dy > 0 && len < diag * 1.35) {
    return { guess: 'x', confidence: 0.4 };
  }

  return { guess: '?', confidence: 0.35 };
}

function classifyCluster(strokes: StrokeElement[], box: BoundingBox): { guess: string; confidence: number } {
  if (strokes.length === 1) {
    return classifySingleStroke(strokes[0], box);
  }

  if (strokes.length === 2) {
    const b0 = getStrokeBoundingBox(strokes[0]);
    const b1 = getStrokeBoundingBox(strokes[1]);
    // Equals sign: two stacked horizontal bars
    if (isHorizontalBar(strokes[0], b0) && isHorizontalBar(strokes[1], b1)) {
      return { guess: '=', confidence: 0.84 };
    }
    // Plus or multiplication X: two crossing strokes
    if (strokesCross(strokes[0], strokes[1])) {
      const oneHoriz = isHorizontalBar(strokes[0], b0) || isHorizontalBar(strokes[1], b1);
      const oneVert = isVerticalBar(strokes[0], b0) || isVerticalBar(strokes[1], b1);
      if (oneHoriz && oneVert) {
        return { guess: '+', confidence: 0.82 };
      }
      return { guess: 'x', confidence: 0.72 };
    }
    // Fraction: horizontal bar with something above/below (handled at higher level, fallback here)
    if (isHorizontalBar(strokes[0], b0) || isHorizontalBar(strokes[1], b1)) {
      return { guess: '÷', confidence: 0.45 };
    }
  }

  if (strokes.length === 3) {
    // Could be 'A' (two angled sides + crossbar) or '3' or 'det'
    const hasHoriz = strokes.some((s) => isHorizontalBar(s, getStrokeBoundingBox(s)));
    if (hasHoriz) {
      return { guess: 'A', confidence: 0.56 };
    }
  }

  return { guess: '?', confidence: 0.32 };
}

function clusterStrokes(strokes: StrokeElement[]): TokenCluster[] {
  const boxes = strokes.map((s) => ({ stroke: s, box: getStrokeBoundingBox(s) }));
  // Sort left-to-right
  boxes.sort((a, b) => a.box.x - b.box.x);

  const clusters: Array<{ strokes: StrokeElement[]; box: BoundingBox }> = [];

  for (const item of boxes) {
    let merged = false;
    for (const c of clusters) {
      // Merge if horizontal/vertical overlap is significant (same glyph / symbol)
      const xOverlap =
        Math.min(c.box.x + c.box.width, item.box.x + item.box.width) -
        Math.max(c.box.x, item.box.x);
      const yOverlap =
        Math.min(c.box.y + c.box.height, item.box.y + item.box.height) -
        Math.max(c.box.y, item.box.y);
      const minW = Math.min(c.box.width, item.box.width);
      const minH = Math.min(c.box.height, item.box.height);

      // Equals sign: stacked horizontally aligned bars
      const horizAligned =
        Math.abs((c.box.x + c.box.width / 2) - (item.box.x + item.box.width / 2)) <
          Math.max(c.box.width, item.box.width) * 0.6 &&
        Math.abs((c.box.y + c.box.height / 2) - (item.box.y + item.box.height / 2)) <
          Math.max(24, Math.max(c.box.height, item.box.height) * 2.5);

      if ((xOverlap > -4 && yOverlap > -4 && (xOverlap > minW * 0.25 || yOverlap > minH * 0.25)) || (horizAligned && isHorizontalBar(item.stroke, item.box))) {
        c.strokes.push(item.stroke);
        const minX = Math.min(c.box.x, item.box.x);
        const minY = Math.min(c.box.y, item.box.y);
        const maxX = Math.max(c.box.x + c.box.width, item.box.x + item.box.width);
        const maxY = Math.max(c.box.y + c.box.height, item.box.y + item.box.height);
        c.box = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
        merged = true;
        break;
      }
    }
    if (!merged) {
      clusters.push({ strokes: [item.stroke], box: { ...item.box } });
    }
  }

  return clusters.map((c) => {
    const classified = classifyCluster(c.strokes, c.box);
    return {
      strokes: c.strokes,
      box: c.box,
      centerX: c.box.x + c.box.width / 2,
      centerY: c.box.y + c.box.height / 2,
      guess: classified.guess,
      confidence: classified.confidence,
    };
  });
}

function tryBuildMatrixCandidate(clusters: TokenCluster[]): RecognitionCandidate | null {
  if (clusters.length < 3) return null;
  const sorted = [...clusters].sort((a, b) => a.centerX - b.centerX);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const looksLikeLeftBracket =
    first.guess === '[' || (first.box.height > first.box.width * 2.2 && first.box.height > 55);
  const looksLikeRightBracket =
    last.guess === ']' || (last.box.height > last.box.width * 2.2 && last.box.height > 55);

  if (!looksLikeLeftBracket || !looksLikeRightBracket) return null;

  const inner = sorted.slice(1, -1);
  if (inner.length === 0) return null;

  // Group inner tokens into rows by centerY
  const avgHeight =
    inner.reduce((acc, t) => acc + t.box.height, 0) / Math.max(1, inner.length);
  const rowThreshold = Math.max(18, avgHeight * 0.75);

  const byY = [...inner].sort((a, b) => a.centerY - b.centerY);
  const rows: TokenCluster[][] = [];
  for (const tok of byY) {
    const existingRow = rows.find(
      (r) => Math.abs(r[0].centerY - tok.centerY) <= rowThreshold
    );
    if (existingRow) existingRow.push(tok);
    else rows.push([tok]);
  }

  for (const r of rows) {
    r.sort((a, b) => a.centerX - b.centerX);
  }

  const colCount = Math.max(...rows.map((r) => r.length));
  const avgConf =
    inner.reduce((acc, t) => acc + t.confidence, 0) / Math.max(1, inner.length);

  if (rows.length > 1 && colCount === 1) {
    // Column vector
    const entries = rows.map((r) => (r[0].guess === '?' ? '0' : r[0].guess));
    const expr = `[${entries.join(', ')}]`;
    return {
      expression: expr,
      latex: expressionToLatex(expr),
      confidence: Number((avgConf * 0.85).toFixed(2)),
      kind: 'vector',
      notes: `Detected ${rows.length}D column vector structure; verify numeric entries before evaluating.`,
    };
  }

  if (rows.length >= 2 && colCount >= 2) {
    const normalizedRows = rows.map((r) => {
      const cells = r.map((c) => (c.guess === '?' ? '0' : c.guess));
      while (cells.length < colCount) cells.push('0');
      return `[${cells.join(', ')}]`;
    });
    const expr = `[${normalizedRows.join(', ')}]`;
    return {
      expression: expr,
      latex: expressionToLatex(expr),
      confidence: Number((avgConf * 0.82).toFixed(2)),
      kind: 'matrix',
      notes: `Detected ${rows.length}×${colCount} matrix brackets and row/column layout; verify entries.`,
    };
  }

  return null;
}

export class LocalGeometricStrokeProvider implements HandwritingRecognitionProvider {
  readonly id = 'local-geometric' as const;
  readonly name = 'Local Geometric Stroke Analyzer';

  isConfigured(): boolean {
    return true;
  }

  async recognize(request: RecognitionRequest): Promise<RecognitionResult> {
    if (request.strokes.length === 0) {
      return {
        ok: false,
        providerId: this.id,
        providerName: this.name,
        strokeIds: [],
        boundingBox: request.boundingBox,
        candidates: [],
        requiresManualReview: true,
        error: 'No strokes selected for handwriting recognition.',
        isExternalConfigured: false,
      };
    }

    const clusters = clusterStrokes(request.strokes);
    const candidates: RecognitionCandidate[] = [];

    const matrixCand = tryBuildMatrixCandidate(clusters);
    if (matrixCand) {
      candidates.push(matrixCand);
    }

    // Linear left-to-right token sequence
    const ordered = [...clusters].sort((a, b) => a.centerX - b.centerX);
    const rawTokens = ordered.map((c) => c.guess);
    const seqExpr = rawTokens.join(' ').replace(/\s+/g, ' ').trim();
    const avgConf =
      ordered.reduce((acc, c) => acc + c.confidence, 0) / Math.max(1, ordered.length);

    if (seqExpr) {
      const hasUnknown = seqExpr.includes('?');
      const kind = seqExpr.includes('=')
        ? 'equation'
        : seqExpr.includes('[')
        ? 'matrix'
        : 'expression';
      candidates.push({
        expression: hasUnknown ? seqExpr.replace(/\?/g, 'x') : seqExpr,
        latex: expressionToLatex(hasUnknown ? seqExpr.replace(/\?/g, 'x') : seqExpr),
        confidence: Number((hasUnknown ? avgConf * 0.7 : avgConf).toFixed(2)),
        kind,
        notes: hasUnknown
          ? 'Some strokes were ambiguous locally; edit the expression below or configure a server-side OCR endpoint for full mathematical handwriting recognition.'
          : 'Estimated from local stroke geometry. Please review before accepting.',
      });
    }

    return {
      ok: candidates.length > 0,
      providerId: this.id,
      providerName: this.name,
      strokeIds: request.strokes.map((s) => s.id),
      boundingBox: request.boundingBox,
      candidates,
      requiresManualReview: true,
      isExternalConfigured: false,
    };
  }
}
