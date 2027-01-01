// Largeur de téléphone : même seuil que « sm » de Tailwind (640 px). Pour choisir entre deux présentations ;
// une simple mise en page passe par les classes `sm:`.
export const isPhoneWidth = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(max-width: 639px)').matches;
