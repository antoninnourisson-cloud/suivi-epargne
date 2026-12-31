// Icône d'une catégorie d'envies, devinée à son nom (les catégories sont libres) : les cinq
// catégories de départ, puis quelques mots courants ; sinon un paquet cadeau.
import {
  BookOpen,
  Car,
  CookingPot,
  Dumbbell,
  Gift,
  Hammer,
  House,
  Laptop,
  Music,
  Palette,
  PawPrint,
  Plane,
  Shirt,
  type LucideIcon,
} from 'lucide-react';
import { normalizeSearch } from '../../lib/movementSearch';

const ICONS: readonly [RegExp, LucideIcon][] = [
  [/\b(maison|appart|deco|meuble|jardin|chambre|salon)/, House],
  [/\b(livre|lecture|bd|roman|manga)/, BookOpen],
  [/\b(gros projet|projet|travaux|bricol)/, Hammer],
  [/\b(tech|informatique|ordi|photo|telephone|high)/, Laptop],
  [/\b(voyage|vacance|week)/, Plane],
  [/\b(vetement|mode|habit|chaussure)/, Shirt],
  [/\b(sport|velo|rando|course)/, Dumbbell],
  [/\b(cuisine|resto)/, CookingPot],
  [/\b(voiture|auto|moto)/, Car],
  [/\b(musique|concert|instrument)/, Music],
  [/\b(animal|animaux|chat|chien)/, PawPrint],
  [/\b(loisir|art|jeu|dessin)/, Palette],
];
export const wishCategoryIcon = (category: string): LucideIcon => {
  const name = normalizeSearch(category);
  return ICONS.find(([words]) => words.test(name))?.[1] ?? Gift;
};
