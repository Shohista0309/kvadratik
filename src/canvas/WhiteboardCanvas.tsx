import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BoundingBox,
  CanvasBackground,
  CanvasElement,
  Point,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  ThemeMode,
  ToolType,
  ViewportTransform,
} from '../types/whiteboard';
import {
  drawBackground,
  drawElement,
  drawSelectionBox,
  drawShape,
  drawStroke,
  screenToWorld,
  worldToScreen,
} from './renderer';
import {
  boxesIntersect,
  doesEraserHitElement,
  getStrokeBoundingBox,
} from '../utils/geometry';
import { createId } from '../utils/id';

export interface WhiteboardCanvasProps {
  elements: CanvasElement[];
  tool: ToolType;
  shapeKind: ShapeKind;
  penColor: string;
  penWidth: number;
  viewport: ViewportTransform;
  background: CanvasBackground;
  theme: ThemeMode;
  onViewportChange: (next: ViewportTransform) => void;
  onCommitElements: (next: CanvasElement[]) => void;
  onDrawingStateChange?: (isDrawing: boolean) => void;
  onSelectStrokesForRecognition?: (strokes: StrokeElement[], box: BoundingBox) => void;
}

interface ActiveTextDraft {
  worldX: number;
  worldY: number;
  screenX: number;
  screenY: number;
  value: string;
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  elements,
  tool,
  shapeKind,
  penColor,
  penWidth,
  viewport,
  background,
  theme,
  onViewportChange,
  onCommitElements,
  onDrawingStateChange,
  onSelectStrokesForRecognition,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });

  // Active interaction refs for 60fps drawing without excessive React re-renders
  const activePointerIdRef = useRef<number | null>(null);
  const draftStrokeRef = useRef<StrokeElement | null>(null);
  const draftShapeRef = useRef<ShapeElement | null>(null);
  const draftSelectionRef = useRef<BoundingBox | null>(null);
  const selectStartRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{
    screenX: number;
    screenY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const erasedIdsRef = useRef<Set<string>>(new Set());
  const isErasingRef = useRef<boolean>(false);

  const [textDraft, setTextDraft] = useState<ActiveTextDraft | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Observe container resize so canvas never blurs or loses strokes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateSize);
      obs.observe(container);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Main render pass
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(canvasSize.width * dpr);
    const targetH = Math.floor(canvasSize.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawBackground(ctx, canvasSize.width, canvasSize.height, viewport, background, theme);

    ctx.save();
    ctx.translate(viewport.offsetX, viewport.offsetY);
    ctx.scale(viewport.scale, viewport.scale);

    for (const el of elements) {
      if (isErasingRef.current && erasedIdsRef.current.has(el.id)) {
        continue;
      }
      drawElement(ctx, el);
    }

    if (draftStrokeRef.current) {
      drawStroke(ctx, draftStrokeRef.current);
    }
    if (draftShapeRef.current) {
      drawShape(ctx, draftShapeRef.current);
    }
    if (draftSelectionRef.current) {
      drawSelectionBox(ctx, draftSelectionRef.current);
    }

    ctx.restore();
    ctx.restore();
  }, [background, canvasSize.height, canvasSize.width, elements, theme, viewport]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => {
    if (textDraft && textInputRef.current) {
      textInputRef.current.focus();
    }
  }, [textDraft]);

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const getNormalizedPressure = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    if (e.pointerType === 'pen' && e.pressure > 0) {
      return Math.max(0.15, Math.min(1, e.pressure));
    }
    if (e.pointerType === 'touch' && e.pressure > 0 && e.pressure !== 0.5) {
      return Math.max(0.2, Math.min(1, e.pressure));
    }
    return 0.5;
  };

  const commitTextDraft = useCallback(() => {
    if (!textDraft) return;
    const trimmed = textDraft.value.trim();
    if (trimmed) {
      onCommitElements([
        ...elements,
        {
          id: createId('txt'),
          kind: 'text',
          x: textDraft.worldX,
          y: textDraft.worldY,
          text: trimmed,
          color: penColor,
          fontSize: 18,
          createdAt: Date.now(),
        },
      ]);
    }
    setTextDraft(null);
  }, [elements, onCommitElements, penColor, textDraft]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;
    e.preventDefault();

    if (textDraft && tool !== 'text') {
      commitTextDraft();
    }

    const screenPt = getLocalCoords(e);
    const worldPt = screenToWorld(screenPt.x, screenPt.y, viewport);

    // Middle mouse button or pan tool -> pan
    if (tool === 'pan' || (e.pointerType === 'mouse' && e.button === 1)) {
      activePointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      panStartRef.current = {
        screenX: screenPt.x,
        screenY: screenPt.y,
        offsetX: viewport.offsetX,
        offsetY: viewport.offsetY,
      };
      return;
    }

    if (tool === 'text') {
      if (textDraft) {
        commitTextDraft();
        return;
      }
      setTextDraft({
        worldX: worldPt.x,
        worldY: worldPt.y,
        screenX: screenPt.x,
        screenY: screenPt.y,
        value: '',
      });
      return;
    }

    activePointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    onDrawingStateChange?.(true);

    if (tool === 'pen') {
      const pt: Point = {
        x: worldPt.x,
        y: worldPt.y,
        pressure: getNormalizedPressure(e),
        timestamp: Date.now(),
      };
      draftStrokeRef.current = {
        id: createId('stk'),
        kind: 'stroke',
        points: [pt],
        color: penColor,
        width: penWidth,
        createdAt: Date.now(),
      };
      renderCanvas();
      return;
    }

    if (tool === 'shape') {
      draftShapeRef.current = {
        id: createId('shp'),
        kind: 'shape',
        shape: shapeKind,
        x1: worldPt.x,
        y1: worldPt.y,
        x2: worldPt.x,
        y2: worldPt.y,
        color: penColor,
        width: penWidth,
        createdAt: Date.now(),
      };
      renderCanvas();
      return;
    }

    if (tool === 'eraser') {
      isErasingRef.current = true;
      erasedIdsRef.current = new Set();
      const eraserRadius = Math.max(10, penWidth * 3) / viewport.scale;
      for (const el of elements) {
        if (doesEraserHitElement(worldPt, eraserRadius, el)) {
          erasedIdsRef.current.add(el.id);
        }
      }
      renderCanvas();
      return;
    }

    if (tool === 'select') {
      selectStartRef.current = worldPt;
      draftSelectionRef.current = { x: worldPt.x, y: worldPt.y, width: 0, height: 0 };
      renderCanvas();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const screenPt = getLocalCoords(e);

    if (panStartRef.current) {
      const dx = screenPt.x - panStartRef.current.screenX;
      const dy = screenPt.y - panStartRef.current.screenY;
      onViewportChange({
        ...viewport,
        offsetX: panStartRef.current.offsetX + dx,
        offsetY: panStartRef.current.offsetY + dy,
      });
      return;
    }

    const worldPt = screenToWorld(screenPt.x, screenPt.y, viewport);

    if (tool === 'pen' && draftStrokeRef.current) {
      const pts = draftStrokeRef.current.points;
      const last = pts[pts.length - 1];
      const dist = Math.hypot(worldPt.x - last.x, worldPt.y - last.y);
      if (dist >= 1.2) {
        pts.push({
          x: worldPt.x,
          y: worldPt.y,
          pressure: getNormalizedPressure(e),
          timestamp: Date.now(),
        });
        renderCanvas();
      }
      return;
    }

    if (tool === 'shape' && draftShapeRef.current) {
      draftShapeRef.current = {
        ...draftShapeRef.current,
        x2: worldPt.x,
        y2: worldPt.y,
      };
      renderCanvas();
      return;
    }

    if (tool === 'eraser' && isErasingRef.current) {
      const eraserRadius = Math.max(10, penWidth * 3) / viewport.scale;
      let changed = false;
      for (const el of elements) {
        if (!erasedIdsRef.current.has(el.id) && doesEraserHitElement(worldPt, eraserRadius, el)) {
          erasedIdsRef.current.add(el.id);
          changed = true;
        }
      }
      if (changed) renderCanvas();
      return;
    }

    if (tool === 'select' && selectStartRef.current) {
      const sx = selectStartRef.current.x;
      const sy = selectStartRef.current.y;
      draftSelectionRef.current = {
        x: Math.min(sx, worldPt.x),
        y: Math.min(sy, worldPt.y),
        width: Math.abs(worldPt.x - sx),
        height: Math.abs(worldPt.y - sy),
      };
      renderCanvas();
    }
  };

  const finishInteraction = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore if already released
    }

    onDrawingStateChange?.(false);

    if (panStartRef.current) {
      panStartRef.current = null;
      return;
    }

    if (tool === 'pen' && draftStrokeRef.current) {
      const completed = draftStrokeRef.current;
      draftStrokeRef.current = null;
      onCommitElements([...elements, completed]);
      return;
    }

    if (tool === 'shape' && draftShapeRef.current) {
      const completed = draftShapeRef.current;
      draftShapeRef.current = null;
      const diag = Math.hypot(completed.x2 - completed.x1, completed.y2 - completed.y1);
      if (diag >= 4) {
        onCommitElements([...elements, completed]);
      } else {
        renderCanvas();
      }
      return;
    }

    if (tool === 'eraser' && isErasingRef.current) {
      isErasingRef.current = false;
      const erased = erasedIdsRef.current;
      erasedIdsRef.current = new Set();
      if (erased.size > 0) {
        onCommitElements(elements.filter((el) => !erased.has(el.id)));
      } else {
        renderCanvas();
      }
      return;
    }

    if (tool === 'select' && draftSelectionRef.current) {
      const box = draftSelectionRef.current;
      draftSelectionRef.current = null;
      selectStartRef.current = null;
      renderCanvas();

      if (box.width >= 8 && box.height >= 8) {
        const selectedStrokes = elements.filter(
          (el): el is StrokeElement =>
            el.kind === 'stroke' && boxesIntersect(getStrokeBoundingBox(el), box)
        );
        onSelectStrokesForRecognition?.(selectedStrokes, box);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const screenPt = getLocalCoords(e);
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextScale = Math.max(0.35, Math.min(3.5, viewport.scale * zoomFactor));
      const worldBefore = screenToWorld(screenPt.x, screenPt.y, viewport);
      const nextOffsetX = screenPt.x - worldBefore.x * nextScale;
      const nextOffsetY = screenPt.y - worldBefore.y * nextScale;
      onViewportChange({
        scale: nextScale,
        offsetX: nextOffsetX,
        offsetY: nextOffsetY,
      });
    }
  };

  const cursorStyle =
    tool === 'pan'
      ? 'grab'
      : tool === 'text'
      ? 'text'
      : tool === 'eraser'
      ? 'cell'
      : 'crosshair';

  const draftPos = textDraft
    ? worldToScreen(textDraft.worldX, textDraft.worldY, viewport)
    : null;

  return (
    <div
      ref={containerRef}
      className="wb-canvas-container"
      data-testid="whiteboard-container"
    >
      <canvas
        ref={canvasRef}
        data-testid="whiteboard-canvas"
        className="wb-canvas"
        style={{
          width: `${canvasSize.width}px`,
          height: `${canvasSize.height}px`,
          touchAction: 'none',
          cursor: cursorStyle,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishInteraction}
        onPointerCancel={finishInteraction}
        onWheel={handleWheel}
      />

      {textDraft && draftPos && (
        <div
          className="wb-text-draft"
          style={{
            left: `${Math.max(12, Math.min(canvasSize.width - 230, draftPos.x))}px`,
            top: `${Math.max(12, Math.min(canvasSize.height - 96, draftPos.y))}px`,
          }}
        >
          <textarea
            ref={textInputRef}
            value={textDraft.value}
            rows={2}
            placeholder="Type text or note..."
            onChange={(e) =>
              setTextDraft((prev) => (prev ? { ...prev, value: e.target.value } : null))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commitTextDraft();
              } else if (e.key === 'Escape') {
                setTextDraft(null);
              }
            }}
          />
          <div className="wb-text-draft-actions">
            <button type="button" className="btn-xs btn-primary" onClick={commitTextDraft}>
              Add
            </button>
            <button
              type="button"
              className="btn-xs btn-ghost"
              onClick={() => setTextDraft(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
