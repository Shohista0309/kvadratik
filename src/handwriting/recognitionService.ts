import type {
  HandwritingRecognitionProvider,
  RecognitionProviderId,
  RecognitionRequest,
  RecognitionResult,
} from '../types/recognition';
import type { BoundingBox, StrokeElement } from '../types/whiteboard';
import { getStrokeBoundingBox, mergeBoundingBoxes } from '../utils/geometry';
import { LocalGeometricStrokeProvider } from './localStrokeRecognizer';
import { ExternalProxyRecognitionProvider } from './externalApiProvider';

export class RecognitionService {
  private providers: Map<RecognitionProviderId, HandwritingRecognitionProvider>;

  constructor() {
    this.providers = new Map<RecognitionProviderId, HandwritingRecognitionProvider>([
      ['local-geometric', new LocalGeometricStrokeProvider()],
      ['external-proxy', new ExternalProxyRecognitionProvider()],
    ]);
  }

  registerProvider(provider: HandwritingRecognitionProvider): void {
    this.providers.set(provider.id, provider);
  }

  getProvider(id: RecognitionProviderId): HandwritingRecognitionProvider {
    return this.providers.get(id) ?? this.providers.get('local-geometric')!;
  }

  async recognizeStrokes(
    strokes: StrokeElement[],
    options: {
      providerId: RecognitionProviderId;
      endpointUrl?: string;
      contextVariables?: string[];
    }
  ): Promise<RecognitionResult> {
    const boundingBox: BoundingBox =
      strokes.length > 0
        ? mergeBoundingBoxes(strokes.map((s) => getStrokeBoundingBox(s)))
        : { x: 0, y: 0, width: 0, height: 0 };

    const req: RecognitionRequest = {
      strokes,
      boundingBox,
      contextVariables: options.contextVariables ?? [],
      endpointUrl: options.endpointUrl,
    };

    const provider = this.getProvider(options.providerId);
    const result = await provider.recognize(req);

    // If external proxy failed or isn't configured, also attempt local stroke analysis so user gets a helpful starting draft
    if (!result.ok && options.providerId === 'external-proxy' && strokes.length > 0) {
      const localFallback = await this.getProvider('local-geometric').recognize(req);
      return {
        ...localFallback,
        error: result.error,
        isExternalConfigured: result.isExternalConfigured,
      };
    }

    return result;
  }
}

export const recognitionService = new RecognitionService();
