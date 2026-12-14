import type { MathContextMap, Matrix } from '../types/math';
import type { SmartSuggestion, SuggestionContext } from '../types/suggestion';
import {
  buildMathContext,
  determinant,
  evaluateLinearAlgebra,
  isMatrix,
  isVector,
  matrixShape,
  normalizeInputExpression,
  tryParseLinearEquationSystem,
} from '../mathematics/linearAlgebraEngine';
import { expressionToLatex, formatNumber, formatNumberPlain } from '../mathematics/latexFormatter';
import { fetchOptionalAiSuggestion } from './optionalAiProvider';

function makeFingerprint(kind: string, source: string, target: string): string {
  return `${kind}::${source.trim()}::${target.trim()}`;
}

/**
 * Evaluates partial arithmetic steps such as:
 * "det(A) = 1 * 4 - 2 * 3"  ->  "det(A) = 4 - 6 = -2"
 */
function tryBuildPartialStepSuggestion(
  expr: string,
  context: MathContextMap
): SmartSuggestion | null {
  const norm = normalizeInputExpression(expr);
  // Look for "LHS = RHS" where RHS contains arithmetic operators (+, -, *, /)
  const eqParts = norm.split('=').map((s) => s.trim());
  if (eqParts.length < 2) return null;

  const lhs = eqParts[0];
  const lastRhs = eqParts[eqParts.length - 1];

  // If RHS is already a single reduced number/matrix/vector, step is already completed!
  if (/^-?\d+(\.\d+)?$/.test(lastRhs)) return null;
  if (/^\[\[.*\]\]$/.test(lastRhs) && !/[+\-*/]/.test(lastRhs.replace(/\[\[.*\]\]/, ''))) return null;

  // Must contain an arithmetic operator or unresolved function call in lastRhs
  if (!/[+\-*/()]/.test(lastRhs)) return null;

  const rhsEval = evaluateLinearAlgebra(lastRhs, context);
  if (!rhsEval.ok || !rhsEval.value) return null;

  // Verify LHS matches RHS if LHS is evaluable (e.g. det(A))
  const lhsEval = evaluateLinearAlgebra(lhs, context);
  if (lhsEval.ok && lhsEval.value && lhsEval.value.type === 'scalar' && rhsEval.value.type === 'scalar') {
    if (Math.abs(lhsEval.value.value - rhsEval.value.value) > 1e-6) {
      return {
        id: `sug_${Date.now().toString(36)}`,
        fingerprint: makeFingerprint('arithmetic-mismatch', expr, rhsEval.resultText),
        kind: 'next-step',
        sourceExpression: expr,
        suggestedExpression: `${lhs} = ${lhsEval.resultText}`,
        suggestedLatex: `${expressionToLatex(lhs)} = ${lhsEval.resultLatex}`,
        explanation: `Note: ${lastRhs} evaluates to ${rhsEval.resultText}, whereas ${lhs} equals ${lhsEval.resultText}. Verified correction:`,
        verifiedByEngine: true,
        createdAt: Date.now(),
      };
    }
  }

  // Try intermediate product/quotient simplification e.g. "1 * 4 - 2 * 3" -> "4 - 6"
  let intermediateExpr = lastRhs;
  let hasIntermediate = false;
  if (/^\s*[\d.\s()+\-*/]+\s*$/.test(lastRhs) && /\*/.test(lastRhs) && /[+-]/.test(lastRhs)) {
    const simplified = lastRhs.replace(
      /(-?\d+(?:\.\d+)?)\s*\*\s*(-?\d+(?:\.\d+)?)/g,
      (_, a: string, b: string) => {
        hasIntermediate = true;
        return formatNumberPlain(Number(a) * Number(b));
      }
    );
    if (hasIntermediate && simplified !== lastRhs && simplified !== rhsEval.resultText) {
      intermediateExpr = simplified;
    } else {
      hasIntermediate = false;
    }
  }

  const nextExpr = hasIntermediate
    ? `${lhs} = ${intermediateExpr} = ${rhsEval.resultText}`
    : `${lhs} = ${rhsEval.resultText}`;

  const nextLatex = hasIntermediate
    ? `${expressionToLatex(lhs)} = ${expressionToLatex(intermediateExpr)} = ${rhsEval.resultLatex}`
    : `${expressionToLatex(lhs)} = ${rhsEval.resultLatex}`;

  return {
    id: `sug_${Date.now().toString(36)}`,
    fingerprint: makeFingerprint('next-step', expr, nextExpr),
    kind: 'next-step',
    sourceExpression: expr,
    suggestedExpression: nextExpr,
    suggestedLatex: nextLatex,
    explanation: hasIntermediate
      ? `Simplify products (${intermediateExpr}) and compute the final result (${rhsEval.resultText}).`
      : `Evaluate the right-hand side to complete this step.`,
    steps: rhsEval.steps.map((s) => `${s.title}: ${s.latex}`),
    verifiedByEngine: true,
    createdAt: Date.now(),
  };
}

/**
 * Generates deterministic, engine-verified next-step suggestions for Linear Algebra.
 */
export async function generateSmartSuggestion(
  ctx: SuggestionContext,
  options?: { externalAiEndpoint?: string }
): Promise<SmartSuggestion | null> {
  const exprs = ctx.recentMathExpressions.map((m) => m.expression);
  const mathContext = buildMathContext(exprs);

  // Check recent text lines too in case user typed math using the text tool
  const candidateItems = [
    ...ctx.recentMathExpressions.map((m) => ({
      expression: m.expression,
      hasResult: Boolean(m.resultLatex),
    })),
    ...ctx.recentTextLines.map((t) => ({
      expression: t,
      hasResult: false,
    })),
  ];

  // Iterate from latest item backwards to find the most relevant active problem state
  for (let i = candidateItems.length - 1; i >= 0; i--) {
    const item = candidateItems[i];
    const expr = item.expression.trim();
    if (!expr) continue;

    // 1. Partial step like "det(A) = 1*4 - 2*3"
    const partial = tryBuildPartialStepSuggestion(expr, mathContext);
    if (partial && !ctx.dismissedFingerprints.has(partial.fingerprint)) {
      return partial;
    }

    // Skip already evaluated expressions
    if (item.hasResult) continue;

    // 2. Single linear equation with multiple variables -> ask for clarification
    const sysParsed = tryParseLinearEquationSystem(expr);
    if (sysParsed && sysParsed.A.length === 1 && sysParsed.vars.length >= 2) {
      const [v1, v2] = sysParsed.vars;
      const a0 = sysParsed.A[0][0];
      const b0 = sysParsed.A[0][1];
      const rhs = sysParsed.b[0];
      let parametricExpr = '';
      if (Math.abs(a0) > 1e-9 && sysParsed.vars.length === 2) {
        const slope = -b0 / a0;
        const intercept = rhs / a0;
        parametricExpr = `${v1} = ${formatNumberPlain(intercept)} ${slope >= 0 ? '+' : '-'} ${formatNumberPlain(Math.abs(slope))}*${v2}`;
      }
      const fp = makeFingerprint('clarify-single-eq', expr, 'underdetermined');
      if (!ctx.dismissedFingerprints.has(fp)) {
        return {
          id: `sug_${Date.now().toString(36)}`,
          fingerprint: fp,
          kind: 'clarification',
          sourceExpression: expr,
          suggestedExpression: parametricExpr || expr,
          suggestedLatex: parametricExpr
            ? expressionToLatex(parametricExpr)
            : expressionToLatex(expr),
          explanation: `This single equation has ${sysParsed.vars.length} unknowns (${sysParsed.vars.join(', ')}).`,
          clarificationPrompt:
            'Did you intend to write a system of equations, or solve for one variable parametrically?',
          clarificationOptions: parametricExpr
            ? [{ label: `Express ${v1} in terms of ${v2}`, expression: parametricExpr }]
            : [],
          verifiedByEngine: true,
          createdAt: Date.now(),
        };
      }
      continue;
    }

    // 3. Direct unevaluated expression (e.g. "det(A)", "A * B", "rref(A)", "eigenvalues(A)")
    const evalRes = evaluateLinearAlgebra(expr, mathContext);
    if (evalRes.ok && evalRes.value && !evalRes.assignedVariable) {
      const completed = `${expr} = ${evalRes.resultText}`;
      const fp = makeFingerprint('evaluate', expr, evalRes.resultText);
      if (!ctx.dismissedFingerprints.has(fp)) {
        return {
          id: `sug_${Date.now().toString(36)}`,
          fingerprint: fp,
          kind: 'evaluate',
          sourceExpression: expr,
          suggestedExpression: completed,
          suggestedLatex: `${expressionToLatex(expr)} = ${evalRes.resultLatex}`,
          explanation: evalRes.steps[0]?.title ?? 'Verified linear algebra evaluation.',
          steps: evalRes.steps.map((s) => `${s.title}: ${s.latex}`),
          verifiedByEngine: true,
          createdAt: Date.now(),
        };
      }
    }

    // 4. Variable assignment (e.g. "A = [[1, 2], [3, 4]]") -> offer validated next operations!
    if (evalRes.ok && evalRes.assignedVariable) {
      const { name, value } = evalRes.assignedVariable;
      if (isMatrix(value)) {
        const [rows, cols] = matrixShape(value as Matrix);
        const options: Array<{ label: string; expression: string }> = [];

        if (rows === cols) {
          const detVal = determinant(value as Matrix).result;
          options.push({ label: `Compute det(${name}) (= ${formatNumberPlain(detVal)})`, expression: `det(${name})` });
          if (Math.abs(detVal) > 1e-9) {
            options.push({ label: `Find inverse inv(${name})`, expression: `inv(${name})` });
          }
          if (rows <= 3) {
            options.push({ label: `Eigenvalues of ${name}`, expression: `eigenvalues(${name})` });
          }
        }
        options.push({ label: `Row reduce rref(${name})`, expression: `rref(${name})` });
        options.push({ label: `Find rank(${name})`, expression: `rank(${name})` });

        // Check if there's another compatible matrix B in context
        for (const [otherName, otherVal] of Object.entries(mathContext)) {
          if (otherName === name) continue;
          if (isMatrix(otherVal)) {
            const [or, _oc] = matrixShape(otherVal);
            if (cols === or) {
              options.push({ label: `Multiply ${otherName} * ${name} or ${name} * ${otherName}`, expression: `${name} * ${otherName}` });
              break;
            }
          }
        }

        const primaryOpt = options[0];
        const primaryEval = evaluateLinearAlgebra(primaryOpt.expression, mathContext);
        const fp = makeFingerprint('clarify-matrix-next', expr, name);

        if (primaryEval.ok && !ctx.dismissedFingerprints.has(fp)) {
          return {
            id: `sug_${Date.now().toString(36)}`,
            fingerprint: fp,
            kind: 'clarification',
            sourceExpression: expr,
            suggestedExpression: `${primaryOpt.expression} = ${primaryEval.resultText}`,
            suggestedLatex: `${expressionToLatex(primaryOpt.expression)} = ${primaryEval.resultLatex}`,
            explanation: `Matrix ${name} (${rows}×${cols}) is defined. What would you like to compute next?`,
            clarificationPrompt: `Choose the next operation for ${name}:`,
            clarificationOptions: options.slice(0, 4),
            verifiedByEngine: true,
            createdAt: Date.now(),
          };
        }
      } else if (isVector(value)) {
        const otherVec = Object.entries(mathContext).find(
          ([k, v]) => k !== name && isVector(v) && v.length === value.length
        );
        if (otherVec) {
          const [otherName] = otherVec;
          const dotExpr = `dot(${otherName}, ${name})`;
          const dotEval = evaluateLinearAlgebra(dotExpr, mathContext);
          const fp = makeFingerprint('next-vec-dot', expr, dotExpr);
          if (dotEval.ok && !ctx.dismissedFingerprints.has(fp)) {
            return {
              id: `sug_${Date.now().toString(36)}`,
              fingerprint: fp,
              kind: 'next-step',
              sourceExpression: expr,
              suggestedExpression: `${dotExpr} = ${dotEval.resultText}`,
              suggestedLatex: `${expressionToLatex(dotExpr)} = ${formatNumber(
                dotEval.value?.type === 'scalar' ? dotEval.value.value : 0
              )}`,
              explanation: `Two ${value.length}D vectors (${otherName} and ${name}) are defined. Compute their dot product?`,
              verifiedByEngine: true,
              createdAt: Date.now(),
            };
          }
        }
      }
    }
  }

  // Optional external AI layer if configured
  if (options?.externalAiEndpoint && exprs.length > 0) {
    const aiSug = await fetchOptionalAiSuggestion({
      endpointUrl: options.externalAiEndpoint,
      expressions: exprs,
      recentText: ctx.recentTextLines,
    });
    if (aiSug && !ctx.dismissedFingerprints.has(aiSug.fingerprint)) {
      return aiSug;
    }
  }

  return null;
}
