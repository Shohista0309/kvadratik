export type SuggestionKind =
  | 'next-step'
  | 'evaluate'
  | 'clarification';

export interface SmartSuggestion {
  id: string;
  fingerprint: string;
  kind: SuggestionKind;
  sourceExpression: string;
  suggestedExpression: string;
  suggestedLatex: string;
  explanation: string;
  steps?: string[];
  verifiedByEngine: boolean;
  clarificationPrompt?: string;
  clarificationOptions?: Array<{ label: string; expression: string }>;
  createdAt: number;
}

export interface SuggestionContext {
  elementsCount: number;
  recentMathExpressions: Array<{
    id: string;
    expression: string;
    resultLatex?: string;
  }>;
  recentTextLines: string[];
  dismissedFingerprints: Set<string>;
}
