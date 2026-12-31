// Feuille « Argent avancé » : pour le travail (remboursé avec une paie) ou pour quelqu'un
// (« on me doit », « je dois »). Un pense-bête : aucun solde ne change (lib/advances).
import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Advance } from '../../types';
import { localTodayISO } from '../../lib/dates';
import { isValidDay } from '../../lib/wishes';
import { Modal } from '../Modal';
import { NumberInput } from '../NumberInput';
import { Button, Chip, IconButton, SegmentedButton, SheetFooter, TextField } from '../ui';

interface AdvanceSheetProps {
  /** Ligne à modifier ; absente : nouvelle ligne. */
  advance?: Advance;
  /** Prénoms déjà notés, proposés en puces. */
  people: string[];
  onSave: (advance: Advance) => void;
  onClose: () => void;
}

export const AdvanceSheet: React.FC<AdvanceSheetProps> = ({ advance, people, onSave, onClose }) => {
  const [kind, setKind] = useState<Advance['kind']>(advance?.kind ?? 'work');
  const [who, setWho] = useState(advance?.who ?? '');
  const [side, setSide] = useState<'they' | 'me'>(advance?.iOwe ? 'me' : 'they');
  const [amount, setAmount] = useState(advance?.amount ?? Number.NaN);
  // Texte illisible ou ambigu (« 1.250 ») : le champ le garde avec son message, rien n'est enregistré.
  const [amountUnreadable, setAmountUnreadable] = useState(false);
  const [label, setLabel] = useState(advance?.label ?? '');
  const [date, setDate] = useState(advance?.date ?? localTodayISO());
  const [errors, setErrors] = useState<{ who?: string; amount?: string; date?: string }>({});

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (kind === 'person' && !who.trim()) found.who = 'Indiquez un prénom.';
    if (amountUnreadable) found.amount = 'Corrigez ce montant pour enregistrer.';
    else if (!(amount > 0)) found.amount = 'Saisissez un montant supérieur à 0.';
    if (!isValidDay(date)) found.date = 'Date non reconnue.';
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    const { who: _who, iOwe: _iOwe, label: _label, ...rest } = advance ?? {};
    onSave({
      ...rest,
      id: advance?.id ?? crypto.randomUUID(),
      kind,
      amount,
      date,
      ...(kind === 'person' ? { who: who.trim(), ...(side === 'me' ? { iOwe: true as const } : {}) } : {}),
      ...(label.trim() ? { label: label.trim() } : {}),
    });
  };

  const title = advance ? 'Modifier la ligne' : 'Argent avancé';
  return (
    <Modal open onClose={onClose} label={title} variant="sheet" closeOnScrim={false} className="sm:max-w-lg p-4 sm:p-6">
      <div className="flex items-start justify-between gap-2 mb-2">
        <h2 className="text-xl font-normal text-on-surface">{title}</h2>
        <IconButton icon={X} label="Fermer" onClick={onClose} className="-mr-3 -mt-2" />
      </div>
      <p className="mb-4 text-sm text-on-surface-variant">Un pense-bête : vos soldes ne changent pas.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <SegmentedButton
          label="Avancé pour"
          value={kind}
          onChange={setKind}
          className="w-full [&>button]:flex-1"
          options={[
            { value: 'work', label: 'Mon travail' },
            { value: 'person', label: "Quelqu'un" },
          ]}
        />
        {kind === 'work' ? (
          <p className="text-sm text-on-surface-variant">
            Quand votre paie dépassera l'habituelle de ce montant, Pécule vous proposera de le reconnaître : il ne
            comptera pas comme du salaire.
          </p>
        ) : (
          <>
            <TextField
              label="Prénom"
              value={who}
              onChange={e => {
                setWho(e.target.value);
                setErrors(x => ({ ...x, who: undefined }));
              }}
              autoComplete="off"
              error={errors.who}
            />
            {people.length > 0 && (
              <div role="group" aria-label="Prénoms déjà notés" className="flex flex-wrap gap-2">
                {people.slice(0, 5).map(p => (
                  <Chip
                    key={p}
                    selected={who.trim() === p}
                    className="max-sm:h-12"
                    onClick={() => {
                      setWho(p);
                      setErrors(x => ({ ...x, who: undefined }));
                    }}
                  >
                    {p}
                  </Chip>
                ))}
              </div>
            )}
            <SegmentedButton
              label="Qui doit"
              value={side}
              onChange={setSide}
              className="w-full [&>button]:flex-1"
              options={[
                { value: 'they', label: 'On me doit' },
                { value: 'me', label: 'Je dois' },
              ]}
            />
          </>
        )}
        <TextField
          label={kind === 'person' && side === 'they' ? 'Montant dû (sa part)' : 'Montant'}
          error={errors.amount}
          render={p => (
            <NumberInput
              id={p.id}
              describedBy={p.describedBy}
              invalid={p.invalid}
              value={amount}
              onChange={v => {
                setAmount(v > 0 ? v : Number.NaN);
                setErrors(x => ({ ...x, amount: undefined }));
              }}
              onUnreadableChange={bad => {
                setAmountUnreadable(bad);
                if (!bad) setErrors(x => ({ ...x, amount: undefined }));
              }}
              min={0}
              suffix="€"
              placeholder="0,00"
              className={`${p.className} tabular-nums`}
            />
          )}
        />
        <TextField
          label="Pour quoi (facultatif)"
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder={kind === 'work' ? 'Train, hôtel…' : 'Courses, cadeau commun…'}
          autoComplete="off"
        />
        <TextField
          label="Date"
          type="date"
          value={date}
          onChange={e => {
            setDate(e.target.value);
            setErrors(x => ({ ...x, date: undefined }));
          }}
          error={errors.date}
        />
        <SheetFooter>
          <Button type="submit" className="w-full h-12!">
            {advance ? 'Enregistrer' : 'Noter'}
          </Button>
        </SheetFooter>
      </form>
    </Modal>
  );
};
