import { describe, expect, it } from 'vitest';
import { BookOpen, Gift, Hammer, House, Laptop, Palette } from 'lucide-react';
import { DEFAULT_WISH_CATEGORIES } from '../../lib/wishes';
import { wishCategoryIcon } from './categoryIcon';

describe('wishCategoryIcon', () => {
  it('les catégories de départ ont chacune leur icône ; une inconnue garde le paquet cadeau', () => {
    expect(DEFAULT_WISH_CATEGORIES.map(wishCategoryIcon)).toEqual([House, BookOpen, Hammer, Palette, Laptop]);
    expect(wishCategoryIcon('Déco du salon')).toBe(House);
    expect(wishCategoryIcon('Divers')).toBe(Gift);
  });
});
