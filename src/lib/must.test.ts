import { describe, expect, it } from 'vitest';
import { must } from './must';

describe('must', () => {
  it('rend la valeur, même 0, faux ou un texte vide', () => {
    expect([must(0, 'solde'), must(false, 'choix'), must('', 'nom')]).toEqual([0, false, '']);
  });

  it('dit ce qui manque au lieu de laisser passer « indéfini »', () => {
    const rows: number[] = [];
    expect(() => must(rows[0], 'première ligne')).toThrow('Valeur attendue absente : première ligne');
    expect(() => must(null, 'compte')).toThrow('compte');
  });
});
