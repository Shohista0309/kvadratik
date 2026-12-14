import { create, all, type MathJsInstance } from 'mathjs';
import type {
  MathContextMap,
  MathEvaluationResult,
  MathStep,
  MathValue,
  Matrix,
  Vector,
} from '../types/math';
import {
  augmentedMatrixToLatex,
  expressionToLatex,
  formatNumber,
  formatNumberPlain,
  matrixToLatex,
  matrixToPlain,
  vectorToLatex,
  vectorToPlain,
} from './latexFormatter';

const math: MathJsInstance = create(all, {
  number: 'number',
  precision: 14,
});

const EPS = 1e-9;

function cleanZero(n: number): number {
  return Math.abs(n) < EPS ? 0 : n;
}

function cloneMatrix(m: Matrix): Matrix {
  return m.map((row) => row.map((v) => cleanZero(v)));
}

export function isMatrix(val: unknown): val is Matrix {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every(
      (row) =>
        Array.isArray(row) &&
        row.length > 0 &&
        row.length === val[0].length &&
        row.every((n) => typeof n === 'number' && Number.isFinite(n))
    )
  );
}

export function isVector(val: unknown): val is Vector {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

export function matrixShape(m: Matrix): [number, number] {
  return [m.length, m[0]?.length ?? 0];
}

function toMathValue(val: unknown): Matrix | Vector | number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return cleanZero(val);
  if (val && typeof val === 'object' && 'toArray' in val && typeof (val as { toArray: () => unknown }).toArray === 'function') {
    return toMathValue((val as { toArray: () => unknown }).toArray());
  }
  if (isMatrix(val)) return cloneMatrix(val);
  if (isVector(val)) return val.map(cleanZero);
  return null;
}

export function normalizeInputExpression(raw: string): string {
  return raw
    .trim()
    .replace(/⁻¹/g, '^-1')
    .replace(/⁻²/g, '^-2')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/ᵀ/g, '^T')
    .replace(/×/g, '*')
    .replace(/·/g, '*')
    .replace(/−/g, '-')
    .replace(/÷/g, '/');
}

// ============================================================================
// Core Validated Linear Algebra Operations (with step-by-step derivations)
// ============================================================================

export function addMatrices(A: Matrix, B: Matrix): { result: Matrix; steps: MathStep[] } {
  const [r1, c1] = matrixShape(A);
  const [r2, c2] = matrixShape(B);
  if (r1 !== r2 || c1 !== c2) {
    throw new Error(`Matrix addition dimension mismatch: (${r1}×${c1}) + (${r2}×${c2}) requires identical dimensions.`);
  }
  const result = A.map((row, i) => row.map((val, j) => cleanZero(val + B[i][j])));
  const steps: MathStep[] = [
    {
      title: 'Add corresponding entries',
      latex: `${matrixToLatex(A)} + ${matrixToLatex(B)} = ${matrixToLatex(result)}`,
    },
  ];
  return { result, steps };
}

export function subtractMatrices(A: Matrix, B: Matrix): { result: Matrix; steps: MathStep[] } {
  const [r1, c1] = matrixShape(A);
  const [r2, c2] = matrixShape(B);
  if (r1 !== r2 || c1 !== c2) {
    throw new Error(`Matrix subtraction dimension mismatch: (${r1}×${c1}) - (${r2}×${c2}) requires identical dimensions.`);
  }
  const result = A.map((row, i) => row.map((val, j) => cleanZero(val - B[i][j])));
  const steps: MathStep[] = [
    {
      title: 'Subtract corresponding entries',
      latex: `${matrixToLatex(A)} - ${matrixToLatex(B)} = ${matrixToLatex(result)}`,
    },
  ];
  return { result, steps };
}

export function multiplyMatrices(A: Matrix, B: Matrix): { result: Matrix; steps: MathStep[] } {
  const [r1, c1] = matrixShape(A);
  const [r2, c2] = matrixShape(B);
  if (c1 !== r2) {
    throw new Error(
      `Matrix multiplication dimension mismatch: (${r1}×${c1}) × (${r2}×${c2}) requires inner dimensions to match (${c1} ≠ ${r2}).`
    );
  }
  const result: Matrix = Array.from({ length: r1 }, () => Array(c2).fill(0));
  for (let i = 0; i < r1; i++) {
    for (let j = 0; j < c2; j++) {
      let sum = 0;
      for (let k = 0; k < c1; k++) {
        sum += A[i][k] * B[k][j];
      }
      result[i][j] = cleanZero(sum);
    }
  }
  const sampleDot = Array.from({ length: c1 }, (_, k) => `${formatNumber(A[0][k])}\\cdot${formatNumber(B[k][0])}`).join(' + ');
  const steps: MathStep[] = [
    {
      title: `Multiply (${r1}×${c1}) by (${r2}×${c2}) → (${r1}×${c2})`,
      latex: `(AB)_{1,1} = ${sampleDot} = ${formatNumber(result[0][0])}`,
    },
    {
      title: 'Resulting product matrix',
      latex: matrixToLatex(result),
    },
  ];
  return { result, steps };
}

export function scalarMultiplyMatrix(k: number, A: Matrix): { result: Matrix; steps: MathStep[] } {
  if (!Number.isFinite(k)) throw new Error('Invalid scalar value.');
  const result = A.map((row) => row.map((v) => cleanZero(k * v)));
  return {
    result,
    steps: [
      {
        title: `Multiply every entry by ${formatNumberPlain(k)}`,
        latex: `${formatNumber(k)} ${matrixToLatex(A)} = ${matrixToLatex(result)}`,
      },
    ],
  };
}

export function transposeMatrix(A: Matrix): { result: Matrix; steps: MathStep[] } {
  const [r, c] = matrixShape(A);
  const result: Matrix = Array.from({ length: c }, (_, j) =>
    Array.from({ length: r }, (__, i) => cleanZero(A[i][j]))
  );
  return {
    result,
    steps: [
      {
        title: `Swap rows and columns (${r}×${c} → ${c}×${r})`,
        latex: `${matrixToLatex(A)}^{\\mathsf{T}} = ${matrixToLatex(result)}`,
      },
    ],
  };
}

export function addVectors(u: Vector, v: Vector): { result: Vector; steps: MathStep[] } {
  if (u.length !== v.length) {
    throw new Error(`Vector addition dimension mismatch: ${u.length}D + ${v.length}D requires equal dimensions.`);
  }
  const result = u.map((val, i) => cleanZero(val + v[i]));
  return {
    result,
    steps: [
      {
        title: 'Add components',
        latex: `${vectorToLatex(u)} + ${vectorToLatex(v)} = ${vectorToLatex(result)}`,
      },
    ],
  };
}

export function subtractVectors(u: Vector, v: Vector): { result: Vector; steps: MathStep[] } {
  if (u.length !== v.length) {
    throw new Error(`Vector subtraction dimension mismatch: ${u.length}D - ${v.length}D requires equal dimensions.`);
  }
  const result = u.map((val, i) => cleanZero(val - v[i]));
  return {
    result,
    steps: [
      {
        title: 'Subtract components',
        latex: `${vectorToLatex(u)} - ${vectorToLatex(v)} = ${vectorToLatex(result)}`,
      },
    ],
  };
}

export function dotProduct(u: Vector, v: Vector): { result: number; steps: MathStep[] } {
  if (u.length !== v.length) {
    throw new Error(`Dot product dimension mismatch: vectors have lengths ${u.length} and ${v.length}.`);
  }
  const terms = u.map((val, i) => `${formatNumber(val)}\\cdot ${formatNumber(v[i])}`).join(' + ');
  const result = cleanZero(u.reduce((acc, val, i) => acc + val * v[i], 0));
  return {
    result,
    steps: [
      {
        title: 'Compute scalar (dot) product',
        latex: `${vectorToLatex(u)} \\cdot ${vectorToLatex(v)} = ${terms} = ${formatNumber(result)}`,
      },
    ],
  };
}

export function gaussianElimination(
  A: Matrix,
  reduced = false,
  augmentedCols = 0
): { matrix: Matrix; rank: number; pivots: Array<{ row: number; col: number }>; detSign: number; pivotProduct: number; steps: MathStep[] } {
  const m = cloneMatrix(A);
  const rows = m.length;
  const cols = m[0]?.length ?? 0;
  const effectiveCols = cols - augmentedCols;
  const steps: MathStep[] = [];
  const pivots: Array<{ row: number; col: number }> = [];
  let detSign = 1;
  let pivotProduct = 1;

  const formatMat = (mat: Matrix) =>
    augmentedCols > 0 ? augmentedMatrixToLatex(mat, effectiveCols) : matrixToLatex(mat);

  steps.push({
    title: 'Initial matrix',
    latex: formatMat(m),
  });

  let pivotRow = 0;
  for (let col = 0; col < effectiveCols && pivotRow < rows; col++) {
    // Partial pivoting for numerical stability
    let maxRow = pivotRow;
    let maxVal = Math.abs(m[pivotRow][col]);
    for (let r = pivotRow + 1; r < rows; r++) {
      if (Math.abs(m[r][col]) > maxVal) {
        maxVal = Math.abs(m[r][col]);
        maxRow = r;
      }
    }
    if (maxVal < EPS) {
      continue;
    }

    if (maxRow !== pivotRow) {
      const temp = m[pivotRow];
      m[pivotRow] = m[maxRow];
      m[maxRow] = temp;
      detSign *= -1;
      steps.push({
        title: `Swap R${pivotRow + 1} ↔ R${maxRow + 1}`,
        latex: formatMat(m),
      });
    }

    const pivotVal = m[pivotRow][col];
    pivotProduct *= pivotVal;
    pivots.push({ row: pivotRow, col });

    if (reduced && Math.abs(pivotVal - 1) > EPS) {
      const scale = 1 / pivotVal;
      for (let c = col; c < cols; c++) {
        m[pivotRow][c] = cleanZero(m[pivotRow][c] * scale);
      }
      steps.push({
        title: `Scale R${pivotRow + 1} ← (${formatNumberPlain(scale)})·R${pivotRow + 1}`,
        latex: formatMat(m),
      });
    }

    const startRow = reduced ? 0 : pivotRow + 1;
    let didEliminate = false;
    const ops: string[] = [];
    for (let r = startRow; r < rows; r++) {
      if (r === pivotRow) continue;
      const factor = m[r][col] / m[pivotRow][col];
      if (Math.abs(factor) < EPS) continue;
      didEliminate = true;
      for (let c = col; c < cols; c++) {
        m[r][c] = cleanZero(m[r][c] - factor * m[pivotRow][c]);
      }
      const sign = factor >= 0 ? '-' : '+';
      ops.push(`R${r + 1} ← R${r + 1} ${sign} ${formatNumberPlain(Math.abs(factor))}·R${pivotRow + 1}`);
    }

    if (didEliminate) {
      steps.push({
        title: ops.join(', '),
        latex: formatMat(m),
      });
    }

    pivotRow++;
  }

  return {
    matrix: m,
    rank: pivots.length,
    pivots,
    detSign,
    pivotProduct,
    steps,
  };
}

export function determinant(A: Matrix): { result: number; steps: MathStep[] } {
  const [r, c] = matrixShape(A);
  if (r !== c) {
    throw new Error(`Determinant requires a square matrix, but got ${r}×${c}.`);
  }

  if (r === 1) {
    const val = cleanZero(A[0][0]);
    return {
      result: val,
      steps: [{ title: '1×1 determinant', latex: `\\det${matrixToLatex(A)} = ${formatNumber(val)}` }],
    };
  }

  if (r === 2) {
    const [[a, b], [cVal, d]] = A;
    const ad = cleanZero(a * d);
    const bc = cleanZero(b * cVal);
    const det = cleanZero(ad - bc);
    return {
      result: det,
      steps: [
        {
          title: 'Apply 2×2 determinant formula ad − bc',
          latex: `\\det${matrixToLatex(A)} = (${formatNumber(a)})(${formatNumber(d)}) - (${formatNumber(b)})(${formatNumber(cVal)})`,
        },
        {
          title: 'Simplify products',
          latex: `= ${formatNumber(ad)} - ${formatNumber(bc)} = ${formatNumber(det)}`,
        },
      ],
    };
  }

  if (r === 3) {
    const [[a, b, cVal], [d, e, f], [g, h, i]] = A;
    const m1 = cleanZero(e * i - f * h);
    const m2 = cleanZero(d * i - f * g);
    const m3 = cleanZero(d * h - e * g);
    const det = cleanZero(a * m1 - b * m2 + cVal * m3);
    return {
      result: det,
      steps: [
        {
          title: 'Cofactor expansion along Row 1',
          latex: `\\det(A) = ${formatNumber(a)}(${formatNumber(e)}\\cdot${formatNumber(i)} - ${formatNumber(f)}\\cdot${formatNumber(h)}) - ${formatNumber(b)}(${formatNumber(d)}\\cdot${formatNumber(i)} - ${formatNumber(f)}\\cdot${formatNumber(g)}) + ${formatNumber(cVal)}(${formatNumber(d)}\\cdot${formatNumber(h)} - ${formatNumber(e)}\\cdot${formatNumber(g)})`,
        },
        {
          title: 'Evaluate minors',
          latex: `= ${formatNumber(a)}(${formatNumber(m1)}) - ${formatNumber(b)}(${formatNumber(m2)}) + ${formatNumber(cVal)}(${formatNumber(m3)}) = ${formatNumber(det)}`,
        },
      ],
    };
  }

  const ref = gaussianElimination(A, false, 0);
  const diagProd = ref.matrix.reduce((acc, row, idx) => acc * row[idx], 1);
  const det = cleanZero(ref.detSign * diagProd);
  return {
    result: det,
    steps: [
      ...ref.steps,
      {
        title: 'Multiply upper-triangular diagonal entries with row-swap sign',
        latex: `\\det(A) = ${ref.detSign === -1 ? '-' : ''}\\left(${ref.matrix.map((row, idx) => formatNumber(row[idx])).join(' \\cdot ')}\\right) = ${formatNumber(det)}`,
      },
    ],
  };
}

export function inverseMatrix(A: Matrix): { result: Matrix; steps: MathStep[] } {
  const [r, c] = matrixShape(A);
  if (r !== c) {
    throw new Error(`Matrix inverse requires a square matrix, but got ${r}×${c}.`);
  }

  const { result: det } = determinant(A);
  if (Math.abs(det) < EPS) {
    throw new Error('Matrix is singular (det = 0) and does not have an inverse.');
  }

  // Augment [A | I]
  const augmented: Matrix = A.map((row, i) => [
    ...row,
    ...Array.from({ length: r }, (_, j) => (i === j ? 1 : 0)),
  ]);

  const rref = gaussianElimination(augmented, true, r);
  const inv = rref.matrix.map((row) => row.slice(r).map(cleanZero));

  return {
    result: inv,
    steps: [
      {
        title: 'Form augmented matrix [A | I]',
        latex: augmentedMatrixToLatex(augmented, r),
      },
      ...rref.steps.slice(1),
      {
        title: 'Extract A⁻¹ from right half',
        latex: `A^{-1} = ${matrixToLatex(inv)}`,
      },
    ],
  };
}

export function matrixRank(A: Matrix): { result: number; steps: MathStep[] } {
  const rref = gaussianElimination(A, true, 0);
  return {
    result: rref.rank,
    steps: [
      ...rref.steps,
      {
        title: 'Count pivot positions (non-zero rows in RREF)',
        latex: `\\operatorname{rank}(A) = ${rref.rank}`,
      },
    ],
  };
}

export function solveLinearSystem(
  A: Matrix,
  b: Vector
): {
  status: 'unique' | 'infinite' | 'inconsistent';
  solution?: Vector;
  parametricLatex?: string;
  steps: MathStep[];
} {
  const [rows, cols] = matrixShape(A);
  if (b.length !== rows) {
    throw new Error(`System dimension mismatch: A has ${rows} rows, but b has ${b.length} entries.`);
  }

  const augmented: Matrix = A.map((row, i) => [...row, b[i]]);
  const rref = gaussianElimination(augmented, true, 1);

  // Check inconsistency: row of zeros in A with non-zero RHS
  for (let r = 0; r < rows; r++) {
    const allZeroCoeff = rref.matrix[r].slice(0, cols).every((v) => Math.abs(v) < EPS);
    if (allZeroCoeff && Math.abs(rref.matrix[r][cols]) > EPS) {
      return {
        status: 'inconsistent',
        steps: [
          ...rref.steps,
          {
            title: 'Inconsistent row detected (0 = non-zero)',
            latex: `\\text{No solution (inconsistent system)}`,
          },
        ],
      };
    }
  }

  if (rref.rank === cols) {
    const sol = Array.from({ length: cols }, (_, i) => cleanZero(rref.matrix[i][cols]));
    return {
      status: 'unique',
      solution: sol,
      steps: [
        ...rref.steps,
        {
          title: 'Unique solution read from RREF',
          latex: `x = ${vectorToLatex(sol)}`,
        },
      ],
    };
  }

  // Infinite solutions: build parametric form
  const pivotCols = new Set(rref.pivots.map((p) => p.col));
  const freeCols: number[] = [];
  for (let c = 0; c < cols; c++) {
    if (!pivotCols.has(c)) freeCols.push(c);
  }
  const lines: string[] = [];
  for (const p of rref.pivots) {
    const constTerm = cleanZero(rref.matrix[p.row][cols]);
    const parts: string[] = [];
    if (Math.abs(constTerm) > EPS || freeCols.length === 0) {
      parts.push(formatNumber(constTerm));
    }
    for (const fc of freeCols) {
      const coeff = cleanZero(-rref.matrix[p.row][fc]);
      if (Math.abs(coeff) > EPS) {
        const sign = coeff >= 0 ? (parts.length > 0 ? ' + ' : '') : ' - ';
        const absCoeff = Math.abs(coeff);
        const coeffStr = Math.abs(absCoeff - 1) < EPS ? '' : formatNumber(absCoeff);
        parts.push(`${sign}${coeffStr}t_{${fc + 1}}`);
      }
    }
    lines.push(`x_{${p.col + 1}} = ${parts.length > 0 ? parts.join('') : '0'}`);
  }
  for (const fc of freeCols) {
    lines.push(`x_{${fc + 1}} = t_{${fc + 1}} \\in \\mathbb{R}`);
  }

  const parametricLatex = lines.join(',\\quad ');
  return {
    status: 'infinite',
    parametricLatex,
    steps: [
      ...rref.steps,
      {
        title: `Infinite solutions (${freeCols.length} free variable${freeCols.length > 1 ? 's' : ''})`,
        latex: parametricLatex,
      },
    ],
  };
}

export function nullSpaceBasis(A: Matrix): { basis: Vector[]; steps: MathStep[] } {
  const [rows, cols] = matrixShape(A);
  const rref = gaussianElimination(A, true, 0);
  const pivotCols = new Set(rref.pivots.map((p) => p.col));
  const freeCols: number[] = [];
  for (let c = 0; c < cols; c++) {
    if (!pivotCols.has(c)) freeCols.push(c);
  }

  const basis: Vector[] = [];
  for (const fc of freeCols) {
    const vec = Array(cols).fill(0);
    vec[fc] = 1;
    for (const p of rref.pivots) {
      if (p.row < rows) {
        vec[p.col] = cleanZero(-rref.matrix[p.row][fc]);
      }
    }
    basis.push(vec);
  }

  const steps: MathStep[] = [
    ...rref.steps,
    {
      title: `Nullity = ${basis.length} (free columns: ${freeCols.map((c) => c + 1).join(', ') || 'none'})`,
      latex:
        basis.length === 0
          ? '\\ker(A) = \\{\\mathbf{0}\\},\\; \\dim = 0'
          : `\\text{Basis} = \\left\\{ ${basis.map((v) => vectorToLatex(v)).join(', ')} \\right\\}`,
    },
  ];
  return { basis, steps };
}

export function columnSpaceBasis(A: Matrix): { basis: Vector[]; steps: MathStep[] } {
  const rref = gaussianElimination(A, true, 0);
  const basis: Vector[] = rref.pivots.map((p) => A.map((row) => cleanZero(row[p.col])));
  return {
    basis,
    steps: [
      ...rref.steps,
      {
        title: `Select pivot columns (${rref.pivots.map((p) => p.col + 1).join(', ')}) from original matrix`,
        latex:
          basis.length === 0
            ? '\\operatorname{Col}(A) = \\{\\mathbf{0}\\},\\; \\dim = 0'
            : `\\text{Basis} = \\left\\{ ${basis.map((v) => vectorToLatex(v)).join(', ')} \\right\\},\\; \\dim = ${basis.length}`,
      },
    ],
  };
}

export function rowSpaceBasis(A: Matrix): { basis: Vector[]; steps: MathStep[] } {
  const rref = gaussianElimination(A, true, 0);
  const basis: Vector[] = rref.matrix
    .filter((row) => row.some((v) => Math.abs(v) > EPS))
    .map((row) => row.map(cleanZero));
  return {
    basis,
    steps: [
      ...rref.steps,
      {
        title: 'Take non-zero rows of RREF',
        latex:
          basis.length === 0
            ? '\\operatorname{Row}(A) = \\{\\mathbf{0}\\},\\; \\dim = 0'
            : `\\text{Basis} = \\left\\{ ${basis.map((v) => vectorToLatex(v, false)).join(', ')} \\right\\},\\; \\dim = ${basis.length}`,
      },
    ],
  };
}

export function checkLinearIndependence(vectors: Vector[]): { independent: boolean; rank: number; steps: MathStep[] } {
  if (vectors.length === 0) throw new Error('Provide at least one vector to test linear independence.');
  const dim = vectors[0].length;
  for (const v of vectors) {
    if (v.length !== dim) {
      throw new Error('All vectors must have the same dimension to test linear independence.');
    }
  }
  // Put vectors as columns of matrix A
  const A: Matrix = Array.from({ length: dim }, (_, r) => vectors.map((v) => v[r]));
  const rref = gaussianElimination(A, true, 0);
  const independent = rref.rank === vectors.length;
  return {
    independent,
    rank: rref.rank,
    steps: [
      {
        title: 'Arrange vectors as columns of matrix A',
        latex: `A = ${matrixToLatex(A)}`,
      },
      ...rref.steps.slice(1),
      {
        title: `Compare rank (${rref.rank}) with vector count (${vectors.length})`,
        latex: independent
          ? `\\operatorname{rank}(A) = ${rref.rank} = ${vectors.length} \\implies \\text{Linearly Independent}`
          : `\\operatorname{rank}(A) = ${rref.rank} < ${vectors.length} \\implies \\text{Linearly Dependent}`,
      },
    ],
  };
}

export function computeEigen(A: Matrix): {
  pairs: Array<{ eigenvalue: string; eigenvector?: string }>;
  characteristicPoly?: string;
  steps: MathStep[];
} {
  const [r, c] = matrixShape(A);
  if (r !== c) {
    throw new Error(`Eigenvalues/eigenvectors require a square matrix, got ${r}×${c}.`);
  }

  // Exact analytical solver for 2x2 matrices (handles repeated & complex eigenvalues cleanly)
  if (r === 2) {
    const [[a, b], [cVal, d]] = A;
    const trace = cleanZero(a + d);
    const det = cleanZero(a * d - b * cVal);
    const disc = cleanZero(trace * trace - 4 * det);
    const poly = `\\lambda^2 ${trace >= 0 ? '-' : '+'} ${formatNumber(Math.abs(trace))}\\lambda ${det >= 0 ? '+' : '-'} ${formatNumber(Math.abs(det))} = 0`;

    const steps: MathStep[] = [
      {
        title: 'Form characteristic equation det(A − λI) = 0',
        latex: poly,
      },
    ];

    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const l1 = cleanZero((trace + sqrtDisc) / 2);
      const l2 = cleanZero((trace - sqrtDisc) / 2);
      const lambdas = Math.abs(l1 - l2) < EPS ? [l1] : [l1, l2];

      const pairs: Array<{ eigenvalue: string; eigenvector?: string }> = [];
      for (const lam of lambdas) {
        const shifted: Matrix = [
          [cleanZero(a - lam), cleanZero(b)],
          [cleanZero(cVal), cleanZero(d - lam)],
        ];
        const ns = nullSpaceBasis(shifted);
        const eigVecStr =
          ns.basis.length > 0
            ? ns.basis.map((v) => vectorToPlain(v)).join(', ')
            : 'N/A';
        pairs.push({
          eigenvalue: formatNumberPlain(lam),
          eigenvector: eigVecStr,
        });
        steps.push({
          title: `Solve (A − (${formatNumberPlain(lam)})I)v = 0`,
          latex: `\\lambda = ${formatNumber(lam)} \\implies v \\in \\operatorname{span}\\left\\{ ${ns.basis.map((v) => vectorToLatex(v)).join(', ')} \\right\\}`,
        });
      }
      return { pairs, characteristicPoly: poly, steps };
    } else {
      const realPart = cleanZero(trace / 2);
      const imagPart = cleanZero(Math.sqrt(-disc) / 2);
      const l1Str = `${formatNumberPlain(realPart)} + ${formatNumberPlain(imagPart)}i`;
      const l2Str = `${formatNumberPlain(realPart)} - ${formatNumberPlain(imagPart)}i`;
      steps.push({
        title: 'Complex conjugate eigenvalues (discriminant < 0)',
        latex: `\\lambda_{1,2} = ${formatNumber(realPart)} \\pm ${formatNumber(imagPart)}i`,
      });
      return {
        pairs: [{ eigenvalue: l1Str }, { eigenvalue: l2Str }],
        characteristicPoly: poly,
        steps,
      };
    }
  }

  // General N×N real eigenvalues/eigenvectors via mathjs eigs
  try {
    const res = math.eigs(A) as {
      values: { toArray?: () => unknown[] } | unknown[];
      eigenvectors?: Array<{ value: unknown; vector: { toArray?: () => unknown[] } | unknown[] }>;
    };
    const rawVals = Array.isArray(res.values)
      ? res.values
      : typeof res.values?.toArray === 'function'
      ? res.values.toArray()
      : [];

    const formatAny = (v: unknown): string => {
      if (typeof v === 'number') return formatNumberPlain(v);
      if (v && typeof v === 'object' && 're' in v && 'im' in v) {
        const cObj = v as { re: number; im: number };
        if (Math.abs(cObj.im) < EPS) return formatNumberPlain(cObj.re);
        const sign = cObj.im >= 0 ? '+' : '-';
        return `${formatNumberPlain(cObj.re)} ${sign} ${formatNumberPlain(Math.abs(cObj.im))}i`;
      }
      return String(v);
    };

    const pairs: Array<{ eigenvalue: string; eigenvector?: string }> = [];
    if (Array.isArray(res.eigenvectors) && res.eigenvectors.length > 0) {
      for (const item of res.eigenvectors) {
        const vecArr = Array.isArray(item.vector)
          ? item.vector
          : typeof item.vector?.toArray === 'function'
          ? item.vector.toArray()
          : [];
        const vecNumbers = vecArr.map((x) => (typeof x === 'number' ? cleanZero(x) : Number(x)));
        pairs.push({
          eigenvalue: formatAny(item.value),
          eigenvector: vecNumbers.every(Number.isFinite) ? vectorToPlain(vecNumbers) : `[${vecArr.map(formatAny).join(', ')}]`,
        });
      }
    } else {
      for (const val of rawVals) {
        pairs.push({ eigenvalue: formatAny(val) });
      }
    }

    return {
      pairs,
      steps: [
        {
          title: `Compute spectral decomposition for ${r}×${r} matrix`,
          latex: pairs
            .map((p, idx) => `\\lambda_${idx + 1} = ${p.eigenvalue}${p.eigenvector ? `,\\; v_${idx + 1} = ${p.eigenvector}` : ''}`)
            .join(' \\\\ '),
        },
      ],
    };
  } catch (err) {
    throw new Error(
      `Could not compute eigendecomposition for this ${r}×${r} matrix: ${err instanceof Error ? err.message : 'numerical convergence failure'}.`
    );
  }
}

// ============================================================================
// Linear System Equation Parser (e.g. "x + 2y = 5; 3x - y = 4")
// ============================================================================

export function tryParseLinearEquationSystem(input: string): { A: Matrix; b: Vector; vars: string[] } | null {
  const normalized = normalizeInputExpression(input);
  const parts = normalized
    .split(/[;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Need at least 1 equation with '=' and letter variables (not an assignment like A = [[...]])
  if (parts.length === 0) return null;
  if (parts.some((p) => !p.includes('=') || p.includes('['))) return null;
  // Single assignment like "x = 5" is an assignment unless there are multiple variables or equations
  if (parts.length === 1 && /^[a-zA-Z_]\w*\s*=\s*-?\d+(\.\d+)?$/.test(parts[0])) {
    return null;
  }

  const varSet = new Set<string>();
  const parsedEqs: Array<{ coeffs: Record<string, number>; rhs: number }> = [];

  for (const eq of parts) {
    const sides = eq.split('=');
    if (sides.length !== 2) return null;
    const [lhsRaw, rhsRaw] = sides;
    const rhsVal = Number(rhsRaw.trim());
    if (!Number.isFinite(rhsVal)) return null;

    // Parse linear combination on LHS: e.g. "2x - y + 3.5*z"
    const lhs = lhsRaw.replace(/\s+/g, '').replace(/\*/g, '');
    const termRegex = /([+-]?(?:\d+(?:\.\d+)?|\.\d+)?)([a-zA-Z](?:_?\d+)?)|([+-]?\d+(?:\.\d+)?)/g;
    let consumed = '';
    const coeffs: Record<string, number> = {};
    let constantOffset = 0;
    let match: RegExpExecArray | null;
    while ((match = termRegex.exec(lhs)) !== null) {
      consumed += match[0];
      if (match[2]) {
        const rawCoeff = match[1];
        const varName = match[2];
        const coeff =
          rawCoeff === '' || rawCoeff === '+'
            ? 1
            : rawCoeff === '-'
            ? -1
            : Number(rawCoeff);
        if (!Number.isFinite(coeff)) return null;
        varSet.add(varName);
        coeffs[varName] = (coeffs[varName] ?? 0) + coeff;
      } else if (match[3]) {
        constantOffset += Number(match[3]);
      }
    }
    if (consumed !== lhs || Object.keys(coeffs).length === 0) return null;
    parsedEqs.push({ coeffs, rhs: rhsVal - constantOffset });
  }

  const vars = Array.from(varSet).sort();
  if (vars.length === 0) return null;
  const A: Matrix = parsedEqs.map((eq) => vars.map((v) => cleanZero(eq.coeffs[v] ?? 0)));
  const b: Vector = parsedEqs.map((eq) => cleanZero(eq.rhs));
  return { A, b, vars };
}

// ============================================================================
// Top-level Expression Evaluator with Context
// ============================================================================

function resolveMatrixOrVector(
  expr: string,
  context: MathContextMap
): Matrix | Vector | number {
  const norm = normalizeInputExpression(expr);
  if (norm in context) return context[norm];

  // Try mathjs evaluate with custom scope
  const scope: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(context)) {
    scope[k] = v;
  }
  // Support A^T syntax by rewriting <id>^T to transpose(<id>)
  const rewritten = norm.replace(/([a-zA-Z_]\w*)\^T\b/g, 'transpose($1)');
  const evaluated = math.evaluate(rewritten, scope);
  const converted = toMathValue(evaluated);
  if (converted === null) {
    throw new Error(`Could not evaluate "${expr}" as a number, vector, or matrix.`);
  }
  return converted;
}

function splitTopLevelArgs(argsStr: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

function makeErrorResult(inputExpression: string, error: string): MathEvaluationResult {
  return {
    ok: false,
    inputExpression,
    normalizedExpression: normalizeInputExpression(inputExpression),
    inputLatex: expressionToLatex(inputExpression),
    resultLatex: '',
    resultText: '',
    steps: [],
    error,
  };
}

function wrapValueResult(
  inputExpression: string,
  value: MathValue,
  resultLatex: string,
  resultText: string,
  steps: MathStep[],
  assignedVariable?: { name: string; value: Matrix | Vector | number }
): MathEvaluationResult {
  return {
    ok: true,
    inputExpression,
    normalizedExpression: normalizeInputExpression(inputExpression),
    inputLatex: expressionToLatex(inputExpression),
    resultLatex,
    resultText,
    value,
    steps,
    assignedVariable,
  };
}

export function evaluateLinearAlgebra(
  rawExpression: string,
  context: MathContextMap = {}
): MathEvaluationResult {
  const trimmed = rawExpression.trim();
  if (!trimmed) {
    return makeErrorResult(rawExpression, 'Expression is empty.');
  }

  const normalized = normalizeInputExpression(trimmed);

  try {
    // 1. Check linear equation system (e.g. "x + y = 10; x - y = 2")
    const systemParsed = tryParseLinearEquationSystem(trimmed);
    if (systemParsed) {
      const { A, b, vars } = systemParsed;
      const solved = solveLinearSystem(A, b);
      const sysHeader: MathStep = {
        title: `Write as matrix equation Ax = b (${vars.join(', ')})`,
        latex: `${matrixToLatex(A)} ${vectorToLatex(vars.map((_, idx) => idx + 1)).replace(/\d+/g, (m) => vars[Number(m) - 1])} = ${vectorToLatex(b)}`,
      };
      if (solved.status === 'unique' && solved.solution) {
        const solText = vars.map((v, i) => `${v} = ${formatNumberPlain(solved.solution![i])}`).join(', ');
        const solLatex = vars.map((v, i) => `${v} = ${formatNumber(solved.solution![i])}`).join(',\\; ');
        return wrapValueResult(
          trimmed,
          { type: 'system', status: 'unique', solution: solved.solution },
          solLatex,
          solText,
          [sysHeader, ...solved.steps]
        );
      }
      if (solved.status === 'infinite') {
        return wrapValueResult(
          trimmed,
          { type: 'system', status: 'infinite', parametricLatex: solved.parametricLatex },
          solved.parametricLatex ?? '\\text{Infinite solutions}',
          'Infinite solutions (parametric)',
          [sysHeader, ...solved.steps]
        );
      }
      return wrapValueResult(
        trimmed,
        { type: 'system', status: 'inconsistent' },
        '\\text{No solution (inconsistent)}',
        'No solution (inconsistent)',
        [sysHeader, ...solved.steps]
      );
    }

    // 2. Check variable assignment: "A = ..."
    const assignMatch = normalized.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
    if (assignMatch && !assignMatch[2].includes('=')) {
      const varName = assignMatch[1];
      const rhsExpr = assignMatch[2].trim();
      const rhsResult = evaluateLinearAlgebra(rhsExpr, context);
      if (!rhsResult.ok || !rhsResult.value) {
        return makeErrorResult(trimmed, rhsResult.error ?? 'Failed to evaluate assignment.');
      }
      let rawVal: Matrix | Vector | number | undefined;
      if (rhsResult.value.type === 'scalar') rawVal = rhsResult.value.value;
      else if (rhsResult.value.type === 'vector') rawVal = rhsResult.value.value;
      else if (rhsResult.value.type === 'matrix') rawVal = rhsResult.value.value;

      if (rawVal === undefined) {
        return makeErrorResult(trimmed, `Cannot assign ${rhsResult.value.type} result to variable ${varName}.`);
      }

      return wrapValueResult(
        trimmed,
        rhsResult.value,
        `${varName} = ${rhsResult.resultLatex}`,
        `${varName} = ${rhsResult.resultText}`,
        rhsResult.steps,
        { name: varName, value: rawVal }
      );
    }

    // 3. Check named linear algebra functions: fn(arg1, arg2, ...)
    const fnMatch = normalized.match(/^([a-zA-Z_]\w*)\s*\(([\s\S]+)\)$/);
    if (fnMatch) {
      const fnName = fnMatch[1].toLowerCase();
      const args = splitTopLevelArgs(fnMatch[2]);

      if (fnName === 'det' && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error('det() requires a square matrix.');
        const { result, steps } = determinant(val);
        return wrapValueResult(trimmed, { type: 'scalar', value: result }, formatNumber(result), formatNumberPlain(result), steps);
      }

      if ((fnName === 'inv' || fnName === 'inverse') && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error('inv() requires a square matrix.');
        const { result, steps } = inverseMatrix(val);
        return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
      }

      if ((fnName === 'transpose' || fnName === 'trans') && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error('transpose() requires a matrix.');
        const { result, steps } = transposeMatrix(val);
        return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
      }

      if (fnName === 'rank' && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error('rank() requires a matrix.');
        const { result, steps } = matrixRank(val);
        return wrapValueResult(trimmed, { type: 'scalar', value: result }, String(result), String(result), steps);
      }

      if ((fnName === 'gaussian' || fnName === 'ref') && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error(`${fnName}() requires a matrix.`);
        const { matrix, steps } = gaussianElimination(val, false, 0);
        return wrapValueResult(trimmed, { type: 'matrix', value: matrix }, matrixToLatex(matrix), matrixToPlain(matrix), steps);
      }

      if ((fnName === 'gaussjordan' || fnName === 'rref') && args.length === 1) {
        const val = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(val)) throw new Error(`${fnName}() requires a matrix.`);
        const { matrix, steps } = gaussianElimination(val, true, 0);
        return wrapValueResult(trimmed, { type: 'matrix', value: matrix }, matrixToLatex(matrix), matrixToPlain(matrix), steps);
      }

      if (fnName === 'dot' && args.length === 2) {
        const u = resolveMatrixOrVector(args[0], context);
        const v = resolveMatrixOrVector(args[1], context);
        if (!isVector(u) || !isVector(v)) throw new Error('dot() requires two vectors.');
        const { result, steps } = dotProduct(u, v);
        return wrapValueResult(trimmed, { type: 'scalar', value: result }, formatNumber(result), formatNumberPlain(result), steps);
      }

      if (fnName === 'vec') {
        const nums = args.map((a) => {
          const val = resolveMatrixOrVector(a, context);
          if (typeof val !== 'number') throw new Error('vec() entries must be scalars.');
          return val;
        });
        return wrapValueResult(trimmed, { type: 'vector', value: nums }, vectorToLatex(nums), vectorToPlain(nums), []);
      }

      if (fnName === 'solve' && args.length === 2) {
        const A = resolveMatrixOrVector(args[0], context);
        const b = resolveMatrixOrVector(args[1], context);
        if (!isMatrix(A) || !isVector(b)) throw new Error('solve(A, b) requires a matrix A and vector b.');
        const solved = solveLinearSystem(A, b);
        if (solved.status === 'unique' && solved.solution) {
          return wrapValueResult(
            trimmed,
            { type: 'system', status: 'unique', solution: solved.solution },
            vectorToLatex(solved.solution),
            vectorToPlain(solved.solution),
            solved.steps
          );
        }
        if (solved.status === 'infinite') {
          return wrapValueResult(
            trimmed,
            { type: 'system', status: 'infinite', parametricLatex: solved.parametricLatex },
            solved.parametricLatex ?? '\\text{Infinite solutions}',
            'Infinite solutions',
            solved.steps
          );
        }
        return wrapValueResult(
          trimmed,
          { type: 'system', status: 'inconsistent' },
          '\\text{No solution (inconsistent)}',
          'No solution (inconsistent)',
          solved.steps
        );
      }

      if ((fnName === 'eigenvalues' || fnName === 'eigvals' || fnName === 'eigenvectors' || fnName === 'eig') && args.length === 1) {
        const A = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(A)) throw new Error(`${fnName}() requires a square matrix.`);
        const eig = computeEigen(A);
        const latexList = eig.pairs
          .map((p, idx) =>
            fnName === 'eigenvalues' || fnName === 'eigvals' || !p.eigenvector
              ? `\\lambda_${idx + 1} = ${p.eigenvalue}`
              : `\\lambda_${idx + 1} = ${p.eigenvalue},\\; v_${idx + 1} = ${p.eigenvector}`
          )
          .join(';\\quad ');
        const textList = eig.pairs
          .map((p, idx) =>
            fnName === 'eigenvalues' || fnName === 'eigvals' || !p.eigenvector
              ? `λ${idx + 1} = ${p.eigenvalue}`
              : `λ${idx + 1} = ${p.eigenvalue}, v${idx + 1} = ${p.eigenvector}`
          )
          .join('; ');
        return wrapValueResult(
          trimmed,
          { type: 'eigen', values: eig.pairs, characteristicPoly: eig.characteristicPoly },
          latexList,
          textList,
          eig.steps
        );
      }

      if ((fnName === 'basis' || fnName === 'colspace' || fnName === 'image') && args.length === 1) {
        const A = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(A)) throw new Error(`${fnName}() requires a matrix.`);
        const { basis, steps } = columnSpaceBasis(A);
        const latex =
          basis.length === 0
            ? '\\{\\mathbf{0}\\},\\; \\dim = 0'
            : `\\left\\{ ${basis.map((v) => vectorToLatex(v)).join(', ')} \\right\\},\\; \\dim = ${basis.length}`;
        return wrapValueResult(
          trimmed,
          { type: 'basis', basisVectors: basis, dimension: basis.length, spaceName: 'Column Space' },
          latex,
          `dim = ${basis.length}, basis = [${basis.map(vectorToPlain).join(', ')}]`,
          steps
        );
      }

      if ((fnName === 'nullspace' || fnName === 'kernel') && args.length === 1) {
        const A = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(A)) throw new Error(`${fnName}() requires a matrix.`);
        const { basis, steps } = nullSpaceBasis(A);
        const latex =
          basis.length === 0
            ? '\\{\\mathbf{0}\\},\\; \\dim = 0'
            : `\\left\\{ ${basis.map((v) => vectorToLatex(v)).join(', ')} \\right\\},\\; \\dim = ${basis.length}`;
        return wrapValueResult(
          trimmed,
          { type: 'basis', basisVectors: basis, dimension: basis.length, spaceName: 'Kernel / Null Space' },
          latex,
          `dim = ${basis.length}, basis = [${basis.map(vectorToPlain).join(', ')}]`,
          steps
        );
      }

      if (fnName === 'rowspace' && args.length === 1) {
        const A = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(A)) throw new Error('rowspace() requires a matrix.');
        const { basis, steps } = rowSpaceBasis(A);
        const latex =
          basis.length === 0
            ? '\\{\\mathbf{0}\\},\\; \\dim = 0'
            : `\\left\\{ ${basis.map((v) => vectorToLatex(v, false)).join(', ')} \\right\\},\\; \\dim = ${basis.length}`;
        return wrapValueResult(
          trimmed,
          { type: 'basis', basisVectors: basis, dimension: basis.length, spaceName: 'Row Space' },
          latex,
          `dim = ${basis.length}, basis = [${basis.map(vectorToPlain).join(', ')}]`,
          steps
        );
      }

      if (fnName === 'dim' && args.length === 1) {
        const A = resolveMatrixOrVector(args[0], context);
        if (!isMatrix(A)) throw new Error('dim() requires a matrix.');
        const { result, steps } = matrixRank(A);
        return wrapValueResult(trimmed, { type: 'scalar', value: result }, String(result), String(result), steps);
      }

      if (fnName === 'independent' || fnName === 'isindependent') {
        let vecs: Vector[] = [];
        if (args.length === 1) {
          const val = resolveMatrixOrVector(args[0], context);
          if (isMatrix(val)) {
            // Interpret columns as vectors
            const [rows, cols] = matrixShape(val);
            vecs = Array.from({ length: cols }, (_, c) => Array.from({ length: rows }, (__, r) => val[r][c]));
          } else if (isVector(val)) {
            vecs = [val];
          }
        } else {
          vecs = args.map((a) => {
            const v = resolveMatrixOrVector(a, context);
            if (!isVector(v)) throw new Error('independent() expects vectors or a matrix.');
            return v;
          });
        }
        const { independent, steps } = checkLinearIndependence(vecs);
        return wrapValueResult(
          trimmed,
          { type: 'boolean', value: independent, explanation: independent ? 'Linearly Independent' : 'Linearly Dependent' },
          independent ? '\\text{Linearly Independent}' : '\\text{Linearly Dependent}',
          independent ? 'Linearly Independent' : 'Linearly Dependent',
          steps
        );
      }

      if (fnName === 'transform' && args.length === 2) {
        const A = resolveMatrixOrVector(args[0], context);
        const v = resolveMatrixOrVector(args[1], context);
        if (!isMatrix(A) || !isVector(v)) throw new Error('transform(A, v) requires a matrix A and vector v.');
        const [rows, cols] = matrixShape(A);
        if (cols !== v.length) {
          throw new Error(`Linear transformation dimension mismatch: (${rows}×${cols}) cannot transform ${v.length}D vector.`);
        }
        const colMat: Matrix = v.map((x) => [x]);
        const { result } = multiplyMatrices(A, colMat);
        const outVec = result.map((r) => r[0]);
        return wrapValueResult(
          trimmed,
          { type: 'vector', value: outVec },
          vectorToLatex(outVec),
          vectorToPlain(outVec),
          [
            {
              title: 'Apply linear transformation T(v) = A·v',
              latex: `${matrixToLatex(A)} ${vectorToLatex(v)} = ${vectorToLatex(outVec)}`,
            },
          ]
        );
      }
    }

    // 4. Shorthand inverse: A^-1 or A^(-1)
    const invMatch = normalized.match(/^([a-zA-Z_]\w*)\^\(?-1\)?$/);
    if (invMatch) {
      const val = resolveMatrixOrVector(invMatch[1], context);
      if (isMatrix(val)) {
        const { result, steps } = inverseMatrix(val);
        return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
      }
    }

    // 5. Shorthand transpose: A^T
    const transMatch = normalized.match(/^([a-zA-Z_]\w*)\^T$/i);
    if (transMatch) {
      const val = resolveMatrixOrVector(transMatch[1], context);
      if (isMatrix(val)) {
        const { result, steps } = transposeMatrix(val);
        return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
      }
    }

    // 6. Binary matrix/vector operations (+, -, *) with detailed validation and steps
    const binaryOpMatch = normalized.match(/^(.+?)\s*([+\-*])\s*(.+)$/);
    if (binaryOpMatch && !normalized.includes('(')) {
      const leftRaw = binaryOpMatch[1].trim();
      const op = binaryOpMatch[2];
      const rightRaw = binaryOpMatch[3].trim();
      if (leftRaw && rightRaw && !leftRaw.endsWith('[') && !rightRaw.startsWith(']')) {
        try {
          const left = resolveMatrixOrVector(leftRaw, context);
          const right = resolveMatrixOrVector(rightRaw, context);
          if (isMatrix(left) && isMatrix(right)) {
            if (op === '+') {
              const { result, steps } = addMatrices(left, right);
              return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
            }
            if (op === '-') {
              const { result, steps } = subtractMatrices(left, right);
              return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
            }
            if (op === '*') {
              const { result, steps } = multiplyMatrices(left, right);
              return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
            }
          }
          if (isMatrix(left) && isVector(right) && op === '*') {
            const [rows, cols] = matrixShape(left);
            if (cols !== right.length) {
              throw new Error(`Matrix-vector multiplication mismatch: (${rows}×${cols}) × (${right.length}×1).`);
            }
            const { result } = multiplyMatrices(left, right.map((x) => [x]));
            const outVec = result.map((r) => r[0]);
            return wrapValueResult(
              trimmed,
              { type: 'vector', value: outVec },
              vectorToLatex(outVec),
              vectorToPlain(outVec),
              [{ title: 'Multiply matrix by column vector', latex: `${matrixToLatex(left)}${vectorToLatex(right)} = ${vectorToLatex(outVec)}` }]
            );
          }
          if (typeof left === 'number' && isMatrix(right) && op === '*') {
            const { result, steps } = scalarMultiplyMatrix(left, right);
            return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
          }
          if (isMatrix(left) && typeof right === 'number' && op === '*') {
            const { result, steps } = scalarMultiplyMatrix(right, left);
            return wrapValueResult(trimmed, { type: 'matrix', value: result }, matrixToLatex(result), matrixToPlain(result), steps);
          }
          if (isVector(left) && isVector(right)) {
            if (op === '+') {
              const { result, steps } = addVectors(left, right);
              return wrapValueResult(trimmed, { type: 'vector', value: result }, vectorToLatex(result), vectorToPlain(result), steps);
            }
            if (op === '-') {
              const { result, steps } = subtractVectors(left, right);
              return wrapValueResult(trimmed, { type: 'vector', value: result }, vectorToLatex(result), vectorToPlain(result), steps);
            }
            if (op === '*') {
              const { result, steps } = dotProduct(left, right);
              return wrapValueResult(trimmed, { type: 'scalar', value: result }, formatNumber(result), formatNumberPlain(result), steps);
            }
          }
        } catch (innerErr) {
          if (innerErr instanceof Error && /mismatch|singular|requires/i.test(innerErr.message)) {
            throw innerErr;
          }
        }
      }
    }

    // 7. General expression fallback via mathjs (check division by zero!)
    const scope: Record<string, unknown> = { ...context };
    // Rewrite custom functions so nested calls work
    const rewritten = normalized
      .replace(/([a-zA-Z_]\w*)\^T\b/g, 'transpose($1)')
      .replace(/([a-zA-Z_]\w*)\^\(?-1\)?/g, 'inv($1)');

    // Check explicit division by zero in AST or output
    const evaluated = math.evaluate(rewritten, scope);
    if (typeof evaluated === 'number') {
      if (!Number.isFinite(evaluated)) {
        throw new Error('Division by zero or undefined arithmetic result.');
      }
      const clean = cleanZero(evaluated);
      return wrapValueResult(
        trimmed,
        { type: 'scalar', value: clean },
        formatNumber(clean),
        formatNumberPlain(clean),
        [{ title: 'Evaluate expression', latex: `${expressionToLatex(trimmed)} = ${formatNumber(clean)}` }]
      );
    }

    const converted = toMathValue(evaluated);
    if (isMatrix(converted)) {
      return wrapValueResult(
        trimmed,
        { type: 'matrix', value: converted },
        matrixToLatex(converted),
        matrixToPlain(converted),
        [{ title: 'Evaluate matrix expression', latex: `${expressionToLatex(trimmed)} = ${matrixToLatex(converted)}` }]
      );
    }
    if (isVector(converted)) {
      return wrapValueResult(
        trimmed,
        { type: 'vector', value: converted },
        vectorToLatex(converted),
        vectorToPlain(converted),
        [{ title: 'Evaluate vector expression', latex: `${expressionToLatex(trimmed)} = ${vectorToLatex(converted)}` }]
      );
    }

    return makeErrorResult(trimmed, `Unsupported or incomplete expression: "${trimmed}".`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid mathematical expression.';
    return makeErrorResult(trimmed, msg);
  }
}

/**
 * Extracts a variable context map from an ordered list of math expressions on the board.
 */
export function buildMathContext(expressions: string[]): MathContextMap {
  const ctx: MathContextMap = {};
  for (const expr of expressions) {
    const res = evaluateLinearAlgebra(expr, ctx);
    if (res.ok && res.assignedVariable) {
      ctx[res.assignedVariable.name] = res.assignedVariable.value;
    }
  }
  return ctx;
}
