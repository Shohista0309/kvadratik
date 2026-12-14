import type { AppMode, CanvasBackground, ThemeMode } from './whiteboard';
import type { RecognitionProviderId } from './recognition';

export interface AppSettings {
  defaultMode: AppMode;
  suggestionsEnabled: boolean;
  suggestionDelaySeconds: number;
  defaultPenColor: string;
  defaultPenWidth: number;
  theme: ThemeMode;
  canvasBackground: CanvasBackground;
  recognitionProvider: RecognitionProviderId;
  externalRecognitionEndpoint: string;
  externalAiEndpoint: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: 'smart',
  suggestionsEnabled: true,
  suggestionDelaySeconds: 10,
  defaultPenColor: '#1e293b',
  defaultPenWidth: 3,
  theme: 'light',
  canvasBackground: 'dots',
  recognitionProvider: 'local-geometric',
  externalRecognitionEndpoint: '',
  externalAiEndpoint: '',
};
