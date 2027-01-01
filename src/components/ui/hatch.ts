// Hachures des barres empilées : deux parts voisines se distinguent par leur motif autant que par
// leur couleur. Les traits prennent la couleur de la carte, donc ils se voient en clair comme en
// sombre. À poser en `backgroundImage` sur la part et sur sa pastille de légende.
const line = (share: number) => `color-mix(in srgb, var(--color-surface-container-lowest) ${share}%, transparent)`;

export const HATCH = {
  light: `repeating-linear-gradient(45deg, transparent 0 4px, ${line(45)} 4px 6px)`,
  dense: `repeating-linear-gradient(-45deg, transparent 0 2px, ${line(50)} 2px 4px)`,
} as const;
export type Hatch = keyof typeof HATCH;
