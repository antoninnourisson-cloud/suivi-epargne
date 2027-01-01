// Clavier physique d'un code : chiffres (rangée du haut ou pavé numérique), retour arrière, Entrée. Entrée sur un
// bouton reste l'action de ce bouton ; les raccourcis (Ctrl, Cmd, Alt) et la frappe dans un champ passent.
interface PinActions {
  digit: (d: string) => void;
  backspace: () => void;
  validate: () => void;
}

export const handlePinKey = (e: KeyboardEvent, { digit, backspace, validate }: PinActions) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
  const act = /^[0-9]$/.test(e.key)
    ? () => digit(e.key)
    : e.key === 'Backspace'
      ? backspace
      : e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A'
        ? validate
        : null;
  if (!act) return;
  e.preventDefault();
  act();
};
