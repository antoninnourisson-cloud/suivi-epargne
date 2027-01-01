// Espaces insécables du français : jamais « : », « % », « € » ou « » » seuls en début de ligne, jamais « « »
// ou « ≈ » seuls en fin de ligne. Les textes s'écrivent avec des espaces ordinaires ; `src/jsx` passe chaque
// texte affiché par ici.
const NBSP = '\u00A0';
const BEFORE = / (?=[:;?!%€»])/g;
const AFTER = /([«≈]) /g;
const MAY_NEED = / [:;?!%€»]|[«≈] /;

/** « 20 % : reste » → les mêmes mots, sans coupure possible avant « % » ni « : ». */
export const glueSigns = (text: string): string =>
  MAY_NEED.test(text) ? text.replace(BEFORE, NBSP).replace(AFTER, `$1${NBSP}`) : text;

/**
 * Enfants d'un élément : React garde « {taux} % » en morceaux (`2,5`, ` %`), et `{' '}` peut finir un
 * morceau dont le signe commence le suivant.
 */
export const glueChildren = <T>(children: T): T => {
  if (typeof children === 'string') return glueSigns(children) as T & string;
  if (!Array.isArray(children)) return children;
  let changed = false;
  const out = children.map((child: unknown, i) => {
    if (typeof child !== 'string') return child;
    let text = glueSigns(child);
    const next: unknown = children[i + 1];
    const previous: unknown = children[i - 1];
    if (text.endsWith(' ') && typeof next === 'string' && /^[:;?!%€»]/.test(next)) text = text.slice(0, -1) + NBSP;
    if (text.startsWith(' ') && typeof previous === 'string' && /[«≈]$/.test(previous)) text = NBSP + text.slice(1);
    if (text !== child) changed = true;
    return text;
  });
  return changed ? (out as T & unknown[]) : children;
};
