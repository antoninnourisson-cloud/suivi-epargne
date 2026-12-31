// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { amountsMessage, checkDocuments, unknownAmounts } from './check-doc-amounts.mjs';

const find = (text: string, known: string[] = []) => unknownAmounts(new Map([['doc.md', text]]), known);

describe('montants au centime dans les documents', () => {
  it('signale un montant précis, avec son fichier et sa ligne', () => {
    expect(find('Bilan\nLivret : +1 234,56 € ce mois-ci')).toEqual([{ file: 'doc.md', line: 2, amount: '1234,56' }]);
    expect(amountsMessage(find('12,34 €'))).toContain('doc.md:1 : 12,34 €');
  });

  it('reconnaît toutes les espaces, et plusieurs montants sur une ligne', () => {
    expect(find('12\u202f345,67\u00a0€ puis 8,90€').map(f => f.amount)).toEqual(['12345,67', '8,90']);
  });

  it('accepte un exemple relu, quelle que soit son espace', () => {
    expect(find('1 234,56 € et 1\u202f234,56\u00a0€', ['1234,56'])).toEqual([]);
  });

  it('laisse passer un montant rond, un taux, une mesure', () => {
    expect(find('22 950 €, 1,50 %, 3,25 s, version 2026.12.31')).toEqual([]);
  });

  it('les documents du dépôt n’en contiennent aucun', () => {
    expect(checkDocuments()).toEqual([]);
  });
});
