import type { BoundingBox, StrokeElement } from './whiteboard';

export type RecognitionProviderId = 'local-geometric' | 'external-proxy';

export interface RecognitionCandidate {
  expression: string;
  latex: string;
  confidence: number;
  kind: 'matrix' | 'vector' | 'equation' | 'expression' | 'symbol';
  notes?: string;
}

export interface RecognitionResult {
  ok: boolean;
  providerId: RecognitionProviderId;
  providerName: string;
  strokeIds: string[];
  boundingBox: BoundingBox;
  candidates: RecognitionCandidate[];
  requiresManualReview: boolean;
  error?: string;
  isExternalConfigured: boolean;
}

export interface RecognitionRequest {
  strokes: StrokeElement[];
  boundingBox: BoundingBox;
  contextVariables: string[];
  endpointUrl?: string;
}

export interface HandwritingRecognitionProvider {
  readonly id: RecognitionProviderId;
  readonly name: string;
  isConfigured(endpointUrl?: string): boolean;
  recognize(request: RecognitionRequest): Promise<RecognitionResult>;
}
