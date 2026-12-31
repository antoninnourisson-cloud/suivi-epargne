/**
 * Valeur présente par construction : un indice déjà contrôlé, la clé d'un jeu fermé. Si l'hypothèse tombe un jour,
 * l'erreur nomme ce qui manque, au lieu de laisser « indéfini » devenir NaN € trois calculs plus loin.
 * À réserver à ce cas : ce qui vient du fichier, d'une banque ou d'une saisie se contrôle, et se dit à l'écran.
 */
export const must = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) throw new Error(`Valeur attendue absente : ${what}`);
  return value;
};
