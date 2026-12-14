import type { SmartSuggestion } from '../types/suggestion';
import { expressionToLatex } from '../mathematics/latexFormatter';
import { evaluateLinearAlgebra, buildMathContext } from '../mathematics/linearAlgebraEngine';

export interface OptionalAiRequest {
  endpointUrl: string;
  expressions: string[];
  recentText: string[];
}

/**
 * Optional server-side AI reasoning layer.
 * Never embeds API keys in frontend code. Any AI-proposed expression is still
 * verified deterministically by the local mathematical engine before surfacing.
 */
export async function fetchOptionalAiSuggestion(
  req: OptionalAiRequest
): Promise<SmartSuggestion | null> {
  const endpoint = req.endpointUrl.trim();
  if (!endpoint) return null;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'linear-algebra',
        expressions: req.expressions,
        recentText: req.recentText,
      }),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      suggestedExpression?: string;
      explanation?: string;
    };

    const expr = data.suggestedExpression?.trim();
    if (!expr) return null;

    const ctx = buildMathContext(req.expressions);
    const verified = evaluateLinearAlgebra(expr, ctx);
    if (!verified.ok) return null;

    return {
      id: `ai_${Date.now().toString(36)}`,
      fingerprint: `ai:${expr}`,
      kind: 'next-step',
      sourceExpression: req.expressions[req.expressions.length - 1] ?? '',
      suggestedExpression: `${expr} = ${verified.resultText}`,
      suggestedLatex: `${expressionToLatex(expr)} = ${verified.resultLatex}`,
      explanation: data.explanation || 'AI-assisted next step (verified by linear algebra engine).',
      steps: verified.steps.map((s) => `${s.title}: ${s.latex}`),
      verifiedByEngine: true,
      createdAt: Date.now(),
    };
  } catch {
    return null;
  }
}
