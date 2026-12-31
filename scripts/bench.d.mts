// Types de bench.mjs (pour son test).
export interface BenchMeasure {
  name: string;
  ms: number;
}
export interface BenchRow extends BenchMeasure {
  ratio: number;
  budget: number;
  ok: boolean;
}
export declare const BUDGETS: Record<string, number>;
export declare const judge: (
  result: { witness: number; measures: BenchMeasure[] },
  budgets?: Record<string, number>,
) => BenchRow[];
export declare const report: (witness: number, rows: BenchRow[]) => string;
