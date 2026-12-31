export interface FoundAmount {
  file: string;
  line: number;
  amount: string;
}
export function unknownAmounts(files: ReadonlyMap<string, string>, known: readonly string[]): FoundAmount[];
export function checkDocuments(files?: readonly string[]): FoundAmount[];
export function amountsMessage(found: readonly FoundAmount[]): string;
