export type AppMode = 'classic' | 'smart';

export type ToolType =
  | 'pen'
  | 'eraser'
  | 'select'
  | 'text'
  | 'shape'
  | 'pan';

export type ShapeKind = 'line' | 'rectangle' | 'circle' | 'arrow' | 'axes';

export type CanvasBackground = 'dots' | 'grid' | 'plain';

export type ThemeMode = 'light' | 'dark' | 'slate';

export interface Point {
  x: number;
  y: number;
  pressure: number;
  timestamp: number;
}

export interface StrokeElement {
  id: string;
  kind: 'stroke';
  points: Point[];
  color: string;
  width: number;
  createdAt: number;
}

export interface ShapeElement {
  id: string;
  kind: 'shape';
  shape: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  createdAt: number;
}

export interface TextElement {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  createdAt: number;
}

export interface MathElement {
  id: string;
  kind: 'math';
  x: number;
  y: number;
  expression: string;
  latex: string;
  label?: string;
  sourceStrokeIds?: string[];
  resultLatex?: string;
  steps?: string[];
  createdAt: number;
}

export type CanvasElement =
  | StrokeElement
  | ShapeElement
  | TextElement
  | MathElement;

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export interface BoardDocument {
  id: string;
  title: string;
  mode: AppMode;
  elements: CanvasElement[];
  viewport: ViewportTransform;
  createdAt: number;
  updatedAt: number;
}
