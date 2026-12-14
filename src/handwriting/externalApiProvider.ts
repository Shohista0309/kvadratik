import type {
  HandwritingRecognitionProvider,
  RecognitionRequest,
  RecognitionResult,
} from '../types/recognition';
import { expressionToLatex } from '../mathematics/latexFormatter';

/**
 * Replaceable external handwriting recognition provider.
 * Calls a user-configured server-side proxy endpoint so API keys never live in frontend code.
 * Expected POST JSON response shape from server proxy:
 * {
 *   "candidates": [{ "expression": "det(A)", "latex": "\\det(A)", "confidence": 0.96, "kind": "expression" }]
 * }
 */
export class ExternalProxyRecognitionProvider implements HandwritingRecognitionProvider {
  readonly id = 'external-proxy' as const;
  readonly name = 'External Recognition API (Server Proxy)';

  isConfigured(endpointUrl?: string): boolean {
    const url = (endpointUrl ?? '').trim();
    return url.length > 0 && /^https?:\/\/|^\/api\//i.test(url);
  }

  async recognize(request: RecognitionRequest): Promise<RecognitionResult> {
    const endpoint = (request.endpointUrl ?? '').trim();
    if (!this.isConfigured(endpoint)) {
      return {
        ok: false,
        providerId: this.id,
        providerName: this.name,
        strokeIds: request.strokes.map((s) => s.id),
        boundingBox: request.boundingBox,
        candidates: [],
        requiresManualReview: true,
        isExternalConfigured: false,
        error:
          'External recognition endpoint is not configured. Add your server-side proxy URL (e.g. /api/recognize) in Settings, or use the manual math editor.',
      };
    }

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boundingBox: request.boundingBox,
          contextVariables: request.contextVariables,
          strokes: request.strokes.map((s) => ({
            id: s.id,
            points: s.points.map((p) => ({
              x: Math.round(p.x * 100) / 100,
              y: Math.round(p.y * 100) / 100,
              t: p.timestamp,
            })),
          })),
        }),
      });

      if (!response.ok) {
        throw new Error(`Recognition server returned HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          expression?: string;
          latex?: string;
          confidence?: number;
          kind?: 'matrix' | 'vector' | 'equation' | 'expression' | 'symbol';
        }>;
      };

      const candidates = (data.candidates ?? [])
        .filter((c) => typeof c.expression === 'string' && c.expression.trim().length > 0)
        .map((c) => ({
          expression: c.expression!.trim(),
          latex: c.latex?.trim() || expressionToLatex(c.expression!.trim()),
          confidence: typeof c.confidence === 'number' ? c.confidence : 0.85,
          kind: c.kind ?? 'expression',
        }));

      if (candidates.length === 0) {
        return {
          ok: false,
          providerId: this.id,
          providerName: this.name,
          strokeIds: request.strokes.map((s) => s.id),
          boundingBox: request.boundingBox,
          candidates: [],
          requiresManualReview: true,
          isExternalConfigured: true,
          error: 'Recognition server returned no expression candidates. Enter or correct the expression manually.',
        };
      }

      return {
        ok: true,
        providerId: this.id,
        providerName: this.name,
        strokeIds: request.strokes.map((s) => s.id),
        boundingBox: request.boundingBox,
        candidates,
        requiresManualReview: true,
        isExternalConfigured: true,
      };
    } catch (err) {
      return {
        ok: false,
        providerId: this.id,
        providerName: this.name,
        strokeIds: request.strokes.map((s) => s.id),
        boundingBox: request.boundingBox,
        candidates: [],
        requiresManualReview: true,
        isExternalConfigured: true,
        error: `External recognition request failed: ${err instanceof Error ? err.message : 'Network error'}. Falling back to manual correction.`,
      };
    }
  }
}
