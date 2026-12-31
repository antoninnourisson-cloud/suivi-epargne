// Lecture d'un relevé par Gemini : le fichier choisi, le compte en cours et la réponse.
import React, { useRef } from 'react';
import { FILE_MAX_BYTES } from '../../../lib/fileLimit';
import { fileToBase64 } from '../../../lib/readFile';
import type { ClosingValueLine } from '../../../lib/yearClosingSheet';
import { extractAnnualStatement } from '../../../services/geminiService';
import { deliverReading, startReading, withReading, withReadingError, type ClosingEntry } from '../closingDrafts';
import { statementFill } from './statementFill';
import type { ClosingForm } from './useYearClosingForm';

export const useStatementReading = (form: ClosingForm, apiKey: string) => {
  const { year, model, drafts, setEntry, reading, setReading } = form;
  // Lecture d'un relevé par Gemini : compte en cours ; ce qui a été lu est gardé avec la saisie.
  const fileRef = useRef<HTMLInputElement>(null);
  const readFor = useRef<ClosingValueLine | null>(null);

  /** Lit le relevé choisi et préremplit les champs du compte ; l'utilisateur relit et enregistre comme d'habitude. */
  const readStatement = async (line: ClosingValueLine, file: File) => {
    const failed = (error: string) => ({
      steps: [],
      update: (e: ClosingEntry) => withReadingError(e, line.accountId, error),
    });
    if (file.size > FILE_MAX_BYTES) {
      setEntry(failed('Fichier trop lourd (15 Mo au plus).').update);
      return;
    }
    const atStart = drafts;
    startReading(year, line.accountId);
    setReading(line.accountId);
    try {
      const read = await extractAnnualStatement(apiKey, await fileToBase64(file), file.type || 'application/pdf');
      const { steps, note } = statementFill(model, line, read);
      deliverReading(year, {
        steps,
        update: e => withReading(e, line.accountId, note, atStart),
      });
    } catch (err) {
      deliverReading(
        year,
        failed(err instanceof Error ? `Lecture impossible : ${err.message.slice(0, 160)}` : 'Lecture impossible.'),
      );
    }
  };
  const onStatementFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const line = readFor.current;
    if (file && line) void readStatement(line, file);
  };

  const pick = (line: ClosingValueLine) => {
    readFor.current = line;
    fileRef.current?.click();
  };
  return { reader: { apiKey, reading, pick }, fileRef, onStatementFile };
};

export type StatementReader = ReturnType<typeof useStatementReading>['reader'];
