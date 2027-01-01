// @vitest-environment jsdom
// Un bouton inactif dit pourquoi, par un seul composant (AUDIT-UX-07).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Button } from './index';
import { SheetFooter } from './SheetFooter';
import { WhyDisabled } from './WhyDisabled';

afterEach(cleanup);
const reasonOf = (name: string): string | null => {
  const id = screen.getByRole('button', { name }).getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? '') : null;
};

describe('raison d’un bouton inactif', () => {
  it('écrite, et reliée au bouton inactif seulement', () => {
    render(
      <SheetFooter reason="Choisissez une date.">
        <Button>Annuler</Button>
        <Button disabled>Enregistrer</Button>
      </SheetFooter>,
    );
    expect(reasonOf('Enregistrer')).toBe('Choisissez une date.');
    expect(reasonOf('Annuler')).toBeNull();
  });
  it('disparaît avec sa cause ; un bouton qui travaille n’est pas expliqué', () => {
    const { rerender } = render(
      <WhyDisabled reason={null}>
        <Button>Enregistrer</Button>
      </WhyDisabled>,
    );
    expect(reasonOf('Enregistrer')).toBeNull();
    rerender(
      <WhyDisabled reason="Choisissez une date.">
        <Button isLoading loadingLabel="Envoi…" disabled>
          Enregistrer
        </Button>
      </WhyDisabled>,
    );
    expect(reasonOf('Envoi…')).toBeNull();
  });

  /** Inactif le temps d'un travail (son libellé le dit) ou raison affichée autrement, reliée à la main. */
  const ALLOWED: Record<string, string> = {
    'dashboard/HomeMore.tsx': 'message de période, relié',
    'year/closing/ClosingSaveBar.tsx': 'phrase de la barre, reliée',
    'AccountUpdate.tsx': "« Aucun solde modifié », reliée, dans l'en-tête",
    'TaxNoticePanel.tsx': 'phrase avec son bouton « Ajouter la clé », reliée',
    'yield/CeilingInput.tsx': 'phrase sous le champ, reliée',
    'sync/LogoutDialog.tsx': 'avertissement juste au-dessus',
    'sync/ConflictDialog.tsx': 'avertissement juste au-dessus',
    'MovedNotice.tsx': 'message juste au-dessus',
    'year/YearStory.tsx': 'première page : rien avant',
    'payslips/PayslipImportParts.tsx': 'relié ; « Importer depuis Drive » explique sa clé à côté',
  };
  const WORKING =
    /^!?(busy|running|retrying|asking|pickerBusy|form\.busy|pending|reading|step === 'reading'|reader\.reading !== null)$/;
  it('aucun bouton du kit inactif sans raison dans le code', () => {
    const root = path.resolve(import.meta.dirname, '..');
    const files = (readdirSync(root, { recursive: true }) as string[])
      .map(f => f.split(path.sep).join('/'))
      .filter(f => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && f !== 'Button.tsx');
    const silent = files.filter(f => {
      const code = readFileSync(path.join(root, f), 'utf8');
      const reasons = [...code.matchAll(/<Button\b[^>]*?\bdisabled=\{([^}]+)\}/gs)].map(m => (m[1] ?? '').trim());
      return reasons.some(r => !WORKING.test(r)) && !/<WhyDisabled|\breason=\{/.test(code) && !(f in ALLOWED);
    });
    expect(silent).toEqual([]);
  });
});
