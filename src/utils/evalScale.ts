import type { EvalLine } from '../types/chess';

export function formatScore(line: EvalLine | null | undefined, turnWhite: boolean): string {
  if (!line) return '—';
  if (line.mate !== null && line.mate !== undefined) {
    const whiteMate = turnWhite ? line.mate : -line.mate;
    if (whiteMate === 0) return '#';
    return whiteMate > 0 ? `+M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
  }
  if (line.cp !== null && line.cp !== undefined) {
    const whiteCp = turnWhite ? line.cp : -line.cp;
    const pawns = whiteCp / 100;
    const sign = pawns > 0 ? '+' : '';
    return `${sign}${pawns.toFixed(1)}`;
  }
  return '—';
}

export function whiteCpToExpected(whiteCp: number): number {
  const clamped = Math.max(-2000, Math.min(2000, whiteCp));
  return 1 / (1 + Math.exp(-0.00368208 * clamped));
}

export function evalToBarPercent(
  line: EvalLine | null | undefined,
  turnWhite: boolean,
  fallbackWhiteExpected: number | null,
): number {
  if (line) {
    if (line.mate !== null && line.mate !== undefined) {
      const whiteMate = turnWhite ? line.mate : -line.mate;
      if (whiteMate === 0) return turnWhite ? 0 : 100;
      return whiteMate > 0 ? 100 : 0;
    }
    if (line.cp !== null && line.cp !== undefined) {
      const whiteCp = turnWhite ? line.cp : -line.cp;
      const pct = whiteCpToExpected(whiteCp) * 100;
      return Math.max(5, Math.min(95, pct));
    }
  }
  if (fallbackWhiteExpected !== null) {
    return Math.max(5, Math.min(95, fallbackWhiteExpected * 100));
  }
  return 50;
}
