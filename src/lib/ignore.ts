// Une erreur ignorée exprès : la raison est écrite là où on l'ignore, et relue par ESLint (eslint.config.js).
// En développement, chaque erreur ignorée passe dans la console : une panne ne se déguise pas en « rien à montrer ».

type Watcher = (reason: string, error: unknown) => void;
let watcher: Watcher | null = null;

/** Suivre les erreurs ignorées (src/index.tsx, en développement seulement). */
export const watchIgnored = (watch: Watcher | null): void => {
  watcher = watch;
};

/**
 * À donner à `.catch(…)`, ou à appeler avec l'erreur dans un `catch`. `reason` dit pourquoi l'ignorer est juste ;
 * `fallback` est la valeur rendue. Un échec que l'utilisateur doit connaître ne passe jamais par ici : une liste
 * qui n'a pas pu être lue est une erreur, pas une liste vide.
 */
export function ignore(reason: string): (error: unknown) => undefined;
export function ignore<T>(reason: string, fallback: T): (error: unknown) => T;
export function ignore<T>(reason: string, fallback?: T): (error: unknown) => T | undefined {
  return error => {
    watcher?.(reason, error);
    return fallback;
  };
}
