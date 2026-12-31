export interface BranchRule {
  type: string;
  parameters?: { required_status_checks?: { context: string }[] };
}
export interface Ruleset {
  id?: number;
  target: string;
  enforcement: string;
  conditions?: { ref_name?: { include?: string[] } };
  rules?: { type: string }[];
}
export const REQUIRED_CHECKS: string[];
export const E2E_CHECKS: string[];
export function ruleLines(branchRules: BranchRule[], rulesets: Ruleset[]): string[];
export function checkRepoRules(
  repo?: string,
  options?: { fetchImpl?: (url: string, init: RequestInit) => Promise<Response>; token?: string },
): Promise<string[]>;
