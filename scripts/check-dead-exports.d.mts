export function findDeadExports(files: ReadonlyMap<string, string>): {
  dead: string[];
  testOnly: string[];
  local: string[];
};
