export interface DeadLink {
  file: string;
  line: number;
  target: string;
  why: string;
}
export function anchorsOf(text: string): Set<string>;
export function deadLinks(
  docs: ReadonlyMap<string, string>,
  repo: readonly string[],
  scripts: Readonly<Record<string, readonly string[]>>,
): DeadLink[];
export function checkLinks(): DeadLink[];
export function linksMessage(found: readonly DeadLink[]): string;
