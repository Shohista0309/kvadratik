import type { Matrix, Vector } from '../types/math';

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.abs(n) < 1e-10 ? 0 : Math.round(n * 1e6) / 1e6;
  if (Number.isInteger(rounded)) return String(rounded);
  // Check common simple fractions for cleaner display
  const fracs: Array<[number, string]> = [];
  for (let d = 2; d <= 12; d++) {
    for (let num = -36; num <= 36; num++) {
      if (num === 0) continue;
      if (Math.abs(rounded - num / d) < 1e-6) {
        const g = gcd(Math.abs(num), d);
        const sn = num / g;
        const sd = d / g;
        if (sd === 1) return String(sn);
        fracs.push([Math.abs(rounded - sn / sd), `${sn < 0 ? '-' : ''}\\frac{${Math.abs(sn)}}{${sd}}`]);
      }
    }
  }
  if (fracs.length > 0) {
    fracs.sort((a, b) => a[0] - b[0]);
    return fracs[0][1];
  }
  return Number(rounded.toFixed(4)).toString();
}

export function formatNumberPlain(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const rounded = Math.abs(n) < 1e-10 ? 0 : Math.round(n * 1e6) / 1e6;
  if (Number.isInteger(rounded)) return String(rounded);
  return Number(rounded.toFixed(4)).toString();
}

function gcd(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function matrixToLatex(m: Matrix): string {
  const rows = m
    .map((row) => row.map((v) => formatNumber(v)).join(' & '))
    .join(' \\\\ ');
  return `\\begin{bmatrix} ${rows} \\end{bmatrix}`;
}

export function augmentedMatrixToLatex(m: Matrix, splitCol: number): string {
  const colsSpec = `${'c'.repeat(splitCol)}|${'c'.repeat(Math.max(1, (m[0]?.length ?? 0) - splitCol))}`;
  const rows = m
    .map((row) => row.map((v) => formatNumber(v)).join(' & '))
    .join(' \\\\ ');
  return `\\left[\\begin{array}{${colsSpec}} ${rows} \\end{array}\\right]`;
}

export function vectorToLatex(v: Vector, column = true): string {
  if (column) {
    return `\\begin{bmatrix} ${v.map((n) => formatNumber(n)).join(' \\\\ ')} \\end{bmatrix}`;
  }
  return `\\begin{bmatrix} ${v.map((n) => formatNumber(n)).join(' & ')} \\end{bmatrix}`;
}

export function matrixToPlain(m: Matrix): string {
  return `[${m.map((r) => `[${r.map(formatNumberPlain).join(', ')}]`).join(', ')}]`;
}

export function vectorToPlain(v: Vector): string {
  return `[${v.map(formatNumberPlain).join(', ')}]`;
}

/**
 * Converts a user-entered mathematical expression string into clean KaTeX LaTeX.
 */
export function expressionToLatex(raw: string): string {
  let s = raw.trim();
  if (!s) return '';

  // Normalize unicode symbols first
  s = s
    .replace(/⁻¹/g, '^{-1}')
    .replace(/⁻²/g, '^{-2}')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/ᵀ/g, '^T')
    .replace(/×/g, ' \\cdot ')
    .replace(/·/g, ' \\cdot ')
    .replace(/−/g, '-')
    .replace(/÷/g, '/');

  // Replace inline matrix literals [[a,b],[c,d]] with bmatrix
  s = s.replace(/\[\s*(\[[^\]]+\](?:\s*,\s*\[[^\]]+\])*)\s*\]/g, (match) => {
    try {
      const parsed = JSON.parse(match) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every((r) => Array.isArray(r) && r.every((n) => typeof n === 'number'))
      ) {
        return matrixToLatex(parsed as Matrix);
      }
    } catch {
      // Fallback: regex row split
      const inner = match.slice(1, -1);
      const rowMatches = inner.match(/\[[^\]]+\]/g);
      if (rowMatches && rowMatches.length > 0) {
        const rows = rowMatches
          .map((rm) =>
            rm
              .slice(1, -1)
              .split(',')
              .map((c) => c.trim())
              .join(' & ')
          )
          .join(' \\\\ ');
        return `\\begin{bmatrix} ${rows} \\end{bmatrix}`;
      }
    }
    return match;
  });

  // Replace remaining 1D vector literals [a, b, c] if not inside bmatrix
  s = s.replace(/\[([^\[\]\\]+)\]/g, (match, inner: string) => {
    if (inner.includes(',')) {
      const parts = inner.split(',').map((p) => p.trim());
      return `\\begin{bmatrix} ${parts.join(' \\\\ ')} \\end{bmatrix}`;
    }
    return match;
  });

  // Function names formatting
  s = s
    .replace(/\bdet\s*\(/gi, '\\det(')
    .replace(/\brank\s*\(/gi, '\\operatorname{rank}(')
    .replace(/\brref\s*\(/gi, '\\operatorname{RREF}(')
    .replace(/\bgaussian\s*\(/gi, '\\operatorname{REF}(')
    .replace(/\bgaussJordan\s*\(/gi, '\\operatorname{RREF}(')
    .replace(/\btranspose\s*\(/gi, '\\operatorname{transpose}(')
    .replace(/\binv\s*\(/gi, '\\operatorname{inv}(')
    .replace(/\bdot\s*\(/gi, '\\operatorname{dot}(')
    .replace(/\beigenvalues\s*\(/gi, '\\operatorname{eigenvalues}(')
    .replace(/\beigenvectors\s*\(/gi, '\\operatorname{eigenvectors}(')
    .replace(/\beig\s*\(/gi, '\\operatorname{eig}(')
    .replace(/\bbasis\s*\(/gi, '\\operatorname{basis}(')
    .replace(/\bnullspace\s*\(/gi, '\\ker(')
    .replace(/\bkernel\s*\(/gi, '\\ker(')
    .replace(/\bcolspace\s*\(/gi, '\\operatorname{Col}(')
    .replace(/\bimage\s*\(/gi, '\\operatorname{Im}(')
    .replace(/\bindependent\s*\(/gi, '\\operatorname{independent}(')
    .replace(/\bsolve\s*\(/gi, '\\operatorname{solve}(')
    .replace(/\bsqrt\s*\(([^)]+)\)/gi, '\\sqrt{$1}')
    .replace(/\^T\b/g, '^\\mathsf{T}')
    .replace(/\^\(-1\)/g, '^{-1}')
    .replace(/\^-1\b/g, '^{-1}')
    .replace(/\*/g, ' \\cdot ');

  return s;
}
