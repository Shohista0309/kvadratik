export type Matrix = number[][];
export type Vector = number[];

export interface MathStep {
  title: string;
  latex: string;
  note?: string;
}

export type MathValue =
  | { type: 'scalar'; value: number }
  | { type: 'vector'; value: Vector }
  | { type: 'matrix'; value: Matrix }
  | { type: 'eigen'; values: Array<{ eigenvalue: string; eigenvector?: string }>; characteristicPoly?: string }
  | { type: 'system'; status: 'unique' | 'infinite' | 'inconsistent'; solution?: Vector; parametricLatex?: string }
  | { type: 'basis'; basisVectors: Vector[]; dimension: number; spaceName: string }
  | { type: 'boolean'; value: boolean; explanation: string };

export interface MathEvaluationResult {
  ok: boolean;
  inputExpression: string;
  normalizedExpression: string;
  inputLatex: string;
  resultLatex: string;
  resultText: string;
  value?: MathValue;
  steps: MathStep[];
  error?: string;
  assignedVariable?: {
    name: string;
    value: Matrix | Vector | number;
  };
}

export type MathContextMap = Record<string, Matrix | Vector | number>;
