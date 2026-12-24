// L'heure qu'il est, lue ici et nulle part ailleurs (app et serveur ; règle eslint). Un calcul reçoit
// la date en paramètre ; ces fonctions n'en donnent que la valeur par défaut.
export const clockDate = (): Date => new Date();
export const clockMs = (): number => Date.now();
