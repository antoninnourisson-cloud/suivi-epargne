// Ouvrir la fiche du prêt depuis « Comptes › Parents » : la demande attend que la carte du Pilotage,
// chargée à la demande, soit affichée. Lue pendant l'affichage, retirée une fois la carte en place :
// React peut recommencer un affichage, et la demande serait perdue si le lire la retirait.
let pending = false;
export const requestLoanSheet = () => {
  pending = true;
};
export const isLoanSheetRequested = (): boolean => pending;
export const clearLoanSheetRequest = () => {
  pending = false;
};
