// @vitest-environment jsdom
// Paramètres : l'enregistrement automatique ne renvoie que les champs modifiés, appliqués à
// l'état le plus récent. Une modification faite ailleurs pendant ce temps (veille fiscale
// « Appliquer », avis d'imposition, import) n'est jamais défaite par la saisie suivante.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react';
import { Settings } from './Settings';
import { LastSaveContext } from '../hooks/useSaveFeedback';
import type { LastSave } from '../hooks/portfolio/syncContext';
import { ToastContext, type ToastItem } from './Toast';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../constants';
import type { FiscalConfig, WorkBenefits } from '../types';
import { computeIncome } from '../lib/finance';
import { fractionToPercent } from '../lib/numbers';

let latest: { fiscal: FiscalConfig; benefits: WorkBenefits; picker: string };

const Harness = () => {
  const [fiscal, setFiscal] = useState<FiscalConfig>({ ...DEFAULT_FISCAL_CONFIG, lepHouseholdParts: 1 });
  const [benefits, setBenefits] = useState<WorkBenefits>(DEFAULT_WORK_BENEFITS);
  const [picker, setPicker] = useState('');
  const [shown, setShown] = useState(true);
  latest = { fiscal, benefits, picker };
  if (!shown) return null;
  return (
    <>
      <button onClick={() => setShown(false)}>quitter-ecran</button>
      <Settings
        config={fiscal}
        workBenefits={benefits}
        geminiApiKey=""
        pickerApiKey={picker}
        onUpdateFiscal={setFiscal}
        onUpdateBenefits={setBenefits}
        onSaveGeminiKey={() => {}}
        onSavePickerKey={setPicker}
        onExport={() => {}}
        onImport={async () => ({ ok: true })}
        fiscalWatchSlot={
          <button onClick={() => setFiscal(p => ({ ...p, lepIncomeCeiling: 99999 }))}>veille-appliquer</button>
        }
        taxNoticeSlot={<button onClick={() => setFiscal(p => ({ ...p, lepHouseholdParts: 2 }))}>avis-parts-2</button>}
      />
    </>
  );
};

const waitDebounce = () =>
  act(async () => {
    await new Promise(r => setTimeout(r, 900));
  });

afterEach(() => cleanup());

describe('Paramètres : enregistrement champ par champ', () => {
  it('appliquer une proposition de la veille puis modifier un autre champ garde la proposition', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('veille-appliquer'));
    expect(latest.fiscal.lepIncomeCeiling).toBe(99999);
    fireEvent.change(screen.getByLabelText('Charges salariales'), { target: { value: '25' } });
    await waitDebounce();
    expect(latest.fiscal.salaryChargesRate).toBe(0.25);
    expect(latest.fiscal.lepIncomeCeiling).toBe(99999);
  });

  it("plafonds : ceux du Livret A, du LDDS et du LEP ; vidé ou à 0 €, l'ancien est gardé", async () => {
    render(<Harness />);
    const field = (name: string) => screen.getByLabelText(`Plafond du ${name}`);
    expect(['Livret A', 'LDDS', 'LEP'].map(n => (field(n) as HTMLInputElement).value.replace(/\s/g, ''))).toEqual([
      '22950',
      '12000',
      '10000',
    ]);
    const type = (name: string, value: string) => {
      fireEvent.focus(field(name));
      fireEvent.change(field(name), { target: { value } });
      fireEvent.blur(field(name));
    };
    type('LDDS', '12500');
    type('Livret A', '');
    type('LEP', '0');
    await waitDebounce();
    expect(latest.fiscal.ceilings).toEqual({ ...DEFAULT_FISCAL_CONFIG.ceilings, ldds: 12500 });
  });

  it("les parts de l'avis d'imposition survivent à la saisie d'une clé", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('avis-parts-2'));
    fireEvent.change(document.getElementById('picker-key')!, { target: { value: 'AIzaTEST' } });
    await waitDebounce();
    expect(latest.picker).toBe('AIzaTEST');
    expect(latest.fiscal.lepHouseholdParts).toBe(2);
  });

  it("une saisie faite juste avant de quitter l'écran est enregistrée", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Charges salariales'), { target: { value: '30' } });
    expect(latest.fiscal.salaryChargesRate).toBe(DEFAULT_FISCAL_CONFIG.salaryChargesRate);
    fireEvent.click(screen.getByText('quitter-ecran'));
    expect(latest.fiscal.salaryChargesRate).toBe(0.3);
  });
});

describe('Paramètres : « Enregistré » seulement après l’écriture (AUDIT-UX-24)', () => {
  const save = (at: number, complete = true): LastSave => ({ at: new Date(at), complete, quiet: false });
  const tree = (last: LastSave | null) => (
    <LastSaveContext.Provider value={last}>
      <Harness />
    </LastSaveContext.Provider>
  );
  const shown = () => screen.getByText(/^Enregistr|^Clé gardée/).textContent?.trim();

  it('rien n’est annoncé tant que Drive n’a pas répondu, ni à la réponse d’un envoi incomplet', async () => {
    const before = save(1);
    const { rerender } = render(tree(before));
    expect(shown()).toBe('Enregistrement automatique');
    fireEvent.change(screen.getByLabelText('Charges salariales'), { target: { value: '25' } });
    await waitDebounce();
    expect(shown()).toBe('Enregistrement…');
    rerender(tree(save(2, false)));
    expect(shown()).toBe('Enregistrement…');
    rerender(tree(save(3)));
    expect(shown()).toBe('Enregistré sur Drive');
  });

  it('la clé Gemini, qui ne part pas sur Drive, se dit gardée sur l’appareil', async () => {
    render(tree(null));
    fireEvent.change(document.getElementById('gemini-key')!, { target: { value: 'AIzaTEST' } });
    await waitDebounce();
    expect(shown()).toBe('Clé gardée sur cet appareil');
  });
});

describe('Paramètres : import de fichier', () => {
  it('un import réussi propose « Annuler », qui remet les données mises de côté juste avant', async () => {
    const toast = vi.fn();
    const onImport = vi.fn(async (_f: File) => ({ ok: true, undoId: 'avant-import' }));
    const onUndoImport = vi.fn(async (_id: string) => true);
    render(
      <ToastContext.Provider value={toast}>
        <Settings
          config={DEFAULT_FISCAL_CONFIG}
          workBenefits={DEFAULT_WORK_BENEFITS}
          geminiApiKey=""
          pickerApiKey=""
          onUpdateFiscal={() => {}}
          onUpdateBenefits={() => {}}
          onSaveGeminiKey={() => {}}
          onSavePickerKey={() => {}}
          onExport={() => {}}
          onImport={onImport}
          onUndoImport={onUndoImport}
        />
      </ToastContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sauvegardes et données/ }));
    const file = new File(['{}'], 'pecule.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText(/Importer un fichier/), { target: { files: [file] } });
    // La confirmation dit que l'import pourra être annulé juste après.
    expect(screen.getByText(/vous pourrez\s+annuler juste après/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remplacer mes données' }));
    });
    expect(onImport).toHaveBeenCalledWith(file);
    const shown = toast.mock.calls[0][0] as { message: string; action?: { label: string; onClick: () => void } };
    expect(shown.message).toBe('Données importées (sauvegarde en cours)');
    expect(shown.action?.label).toBe('Annuler');
    await act(async () => {
      shown.action!.onClick();
    });
    expect(onUndoImport).toHaveBeenCalledWith('avant-import');
    expect(toast).toHaveBeenLastCalledWith({
      message: "Import annulé : vos données d'avant sont revenues",
      kind: 'success',
    });
  });

  it('nomme les entrées reprises sans leur date ou leur montant, cinq au plus', async () => {
    const unreadable = Array.from({ length: 7 }, (_, i) => `Don « Asso ${i + 1} » : date`);
    render(
      <ToastContext.Provider value={vi.fn()}>
        <Settings
          config={DEFAULT_FISCAL_CONFIG}
          workBenefits={DEFAULT_WORK_BENEFITS}
          geminiApiKey=""
          pickerApiKey=""
          onUpdateFiscal={() => {}}
          onUpdateBenefits={() => {}}
          onSaveGeminiKey={() => {}}
          onSavePickerKey={() => {}}
          onExport={() => {}}
          onImport={async () => ({ ok: true, undoId: 'avant', unreadable })}
          onUndoImport={async () => true}
        />
      </ToastContext.Provider>,
    );
    const card = screen.getByRole('button', { name: /Sauvegardes et données/ });
    if (card.getAttribute('aria-expanded') !== 'true') fireEvent.click(card); // la carte garde son état d'un écran à l'autre
    fireEvent.change(screen.getByLabelText(/Importer un fichier/), { target: { files: [new File(['{}'], 'p.json')] } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remplacer mes données' }));
    });
    expect(screen.getByText(/^Données importées\. À corriger/).textContent).toBe(
      `Données importées. À corriger dans vos données : ${unreadable.slice(0, 5).join(' ; ')} ; et 2 de plus.`,
    );
  });

  it('refuse un fichier de plus de 10 Mo sans le lire ni demander de confirmation', () => {
    const onImport = vi.fn(async (_f: File) => ({ ok: true }));
    render(
      <Settings
        config={DEFAULT_FISCAL_CONFIG}
        workBenefits={DEFAULT_WORK_BENEFITS}
        geminiApiKey=""
        pickerApiKey=""
        onUpdateFiscal={() => {}}
        onUpdateBenefits={() => {}}
        onSaveGeminiKey={() => {}}
        onSavePickerKey={() => {}}
        onExport={() => {}}
        onImport={onImport}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sauvegardes et données/ }));
    const file = new File(['{}'], 'enorme.json', { type: 'application/json' });
    Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText(/Importer un fichier/), { target: { files: [file] } });
    expect(screen.getByText('Fichier trop volumineux pour une sauvegarde Pécule (10 Mo au plus).')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remplacer mes données' })).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });
});

/** Dernière tranche du barème, seule (le remboursement transport a aussi son « Au-delà de 50 % »). */
const LAST_BRACKET = /^Au-delà de [^%]*€$/;

describe('Paramètres : affichage des taux et du thème', () => {
  it('affiche les taux exacts en %, avec une virgule à la saisie, et la dernière tranche en mots', () => {
    render(<Harness />);
    const charges = screen.getByLabelText('Charges salariales') as HTMLInputElement;
    expect(charges.value).toBe(fractionToPercent(DEFAULT_FISCAL_CONFIG.salaryChargesRate).toLocaleString('fr-FR'));
    const social = screen.getByLabelText('Prélèvements sociaux') as HTMLInputElement;
    // 0,186 s'affiche 18,6 (et non 0,19 arrondi).
    expect(social.value).toBe(fractionToPercent(DEFAULT_FISCAL_CONFIG.socialChargesCapital).toLocaleString('fr-FR'));
    fireEvent.focus(social);
    expect(social.value).not.toContain('.');
    // Un taux de tranche saisi en % est enregistré en fraction.
    const rates = screen.getAllByLabelText('Taux') as HTMLInputElement[];
    fireEvent.change(rates[1], { target: { value: '11,5' } });
    fireEvent.click(screen.getByText('quitter-ecran'));
    expect(latest.fiscal.taxBrackets[1].rate).toBe(0.115);
  });

  it('écrit « Au-delà de » pour la dernière tranche, sans nombre sentinelle', () => {
    render(<Harness />);
    expect(screen.getByText(LAST_BRACKET)).toBeTruthy();
    expect(screen.queryByDisplayValue(/999\s?999\s?999/)).toBeNull();
  });

  it('tranche supprimée par erreur : « Annuler » rend le barème exact (AUDIT-UX-14)', () => {
    const toast = vi.fn<(t: Omit<ToastItem, 'id'>) => string>(() => 't');
    render(
      <ToastContext.Provider value={toast}>
        <Harness />
      </ToastContext.Provider>,
    );
    const before = latest.fiscal.taxBrackets;
    fireEvent.click(screen.getByRole('button', { name: /^Fiscalité et barème/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la tranche 2' }));
    fireEvent.click(screen.getByText('quitter-ecran'));
    expect(latest.fiscal.taxBrackets).toHaveLength(before.length - 1);
    const undo = toast.mock.lastCall?.[0];
    expect(undo?.message).toMatch(/^Tranche à 11\s% supprimée$/);
    act(() => undo?.action?.onClick());
    expect(latest.fiscal.taxBrackets).toEqual(before);
    // Cartes ouvertes mémorisées sur l'appareil : le test suivant part d'un écran neuf.
    localStorage.clear();
  });

  it('recrée la tranche « et au-delà » si elle a été supprimée, et ajoute les autres avant elle', () => {
    render(<Harness />);
    const count = DEFAULT_FISCAL_CONFIG.taxBrackets.length;
    fireEvent.click(screen.getByRole('button', { name: /^Fiscalité et barème/ }));
    fireEvent.click(screen.getByRole('button', { name: `Supprimer la tranche ${count}` }));
    expect(screen.queryByText(LAST_BRACKET)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter une tranche/ }));
    expect(screen.getByText(LAST_BRACKET)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter une tranche/ }));
    fireEvent.click(screen.getByText('quitter-ecran'));
    const brackets = latest.fiscal.taxBrackets;
    expect(brackets).toHaveLength(count + 1);
    // Au-dessus de la limite précédente et au taux de la dernière : l'impôt ne change pas avant la saisie.
    expect(brackets[count - 1].limit).toBeGreaterThan(brackets[count - 2].limit);
    expect(brackets[count - 1].rate).toBe(brackets[count].rate);
    expect(screen.queryByText(/Au-delà de 0/)).toBeNull();
    expect(brackets[count].limit).toBe(Infinity);
  });

  it('propose un thème automatique, clair ou sombre', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /^Affichage/ }));
    const group = screen.getByRole('group', { name: 'Thème' });
    fireEvent.click(within(group).getByRole('button', { name: /Sombre/ }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(within(group).getByRole('button', { name: /Automatique/ }));
    expect(
      within(group)
        .getByRole('button', { name: /Automatique/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });
});

describe('Paramètres : déconnexion', () => {
  it('« Se déconnecter » est dans Paramètres (hors de l’en-tête mobile) et passe par la confirmation d’App', () => {
    const onRequestLogout = vi.fn();
    render(
      <ToastContext.Provider value={vi.fn()}>
        <Settings
          config={DEFAULT_FISCAL_CONFIG}
          workBenefits={DEFAULT_WORK_BENEFITS}
          geminiApiKey=""
          pickerApiKey=""
          onUpdateFiscal={() => {}}
          onUpdateBenefits={() => {}}
          onSaveGeminiKey={() => {}}
          onSavePickerKey={() => {}}
          onExport={() => {}}
          onImport={async () => ({ ok: true })}
          onRequestLogout={onRequestLogout}
        />
      </ToastContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(onRequestLogout).toHaveBeenCalledTimes(1);
  });

  it('avantages salariaux : 100 % affiche « Rien à votre charge », 120 % est refusé et computeIncome borne le taux (AUDIT-BUG-22)', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /^Avantages salariaux/ }));
    const mutuelleSwitch = screen.getByRole('switch', { name: /Mutuelle santé/ });
    if (mutuelleSwitch.getAttribute('aria-checked') === 'false') fireEvent.click(mutuelleSwitch);
    fireEvent.change(screen.getByLabelText('Coût total du contrat'), { target: { value: '50' } });
    // Le premier : celui de la mutuelle (les titres-restaurant ont le même champ).
    const rateInput = screen.getAllByLabelText('Prise en charge employeur')[0] as HTMLInputElement;
    fireEvent.focus(rateInput);
    fireEvent.change(rateInput, { target: { value: '100' } });
    fireEvent.blur(rateInput);
    expect(screen.getByText('Rien à votre charge')).toBeTruthy();

    fireEvent.focus(rateInput);
    fireEvent.change(rateInput, { target: { value: '120' } });
    expect(screen.getByRole('alert').textContent).toBe('Entre 0 et 100 %');
    await waitDebounce();
    expect(latest.benefits.mutuelle.employerRate).toBe(100);

    // Filet côté calcul : même un fichier corrompu à 120 % ne produit pas de coût négatif.
    const broken = computeIncome(
      { grossAnnual: 36000, extraMonthlyIncome: 0, taxRateManual: 0 },
      DEFAULT_FISCAL_CONFIG,
      { ...DEFAULT_WORK_BENEFITS, mutuelle: { active: true, totalCost: 50, employerRate: 120 } },
      2026,
    );
    expect(broken.mutuelleCost).toBe(0);
  });
});
