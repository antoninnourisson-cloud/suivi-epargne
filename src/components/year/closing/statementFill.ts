// Ce qu'un relevé lu par Gemini met dans les champs d'un compte, et la phrase qui le dit.
import { checkAnnualStatement } from '../../../lib/annualStatement';
import { formatRate, toInputAmount } from '../../../lib/format';
import type { ClosingSheetModel, ClosingValueLine } from '../../../lib/yearClosingSheet';
import type { ReadNote } from '../closingDrafts';
import { eur2, rateText } from './closingFields';
import { valueStep } from './closingSteps';

export const statementFill = (
  model: ClosingSheetModel,
  line: ClosingValueLine,
  read: Parameters<typeof checkAnnualStatement>[0],
): { steps: string[]; note: ReadNote } => {
  const { year } = model;
  const { fill, warnings } = checkAnnualStatement(read, year);
  const said: string[] = [];
  const steps = [valueStep(model, line.accountId)];
  const filled: NonNullable<ReadNote['filled']> = {};
  if (fill.valueAtYearEnd !== undefined) {
    filled.values = toInputAmount(fill.valueAtYearEnd);
    said.push(`valeur ${eur2(fill.valueAtYearEnd)}`);
  }
  if (fill.deposits !== undefined && line.depositsOfYear !== undefined) {
    filled.deposits = toInputAmount(fill.deposits);
    said.push(`versements ${eur2(fill.deposits)}`);
  }
  if (fill.rate !== undefined && line.rate && !line.rate.done) {
    filled.rates = rateText(fill.rate);
    said.push(`taux ${formatRate(fill.rate)}`);
  }
  if (fill.interest !== undefined) {
    const due = model.interest.some(i => i.accountId === line.accountId && !i.done);
    if (due) {
      filled.credited = toInputAmount(fill.interest);
      steps.push('interest');
    }
    said.push(`intérêts ${eur2(fill.interest)}${due ? '' : ' (non reportés : à noter si besoin)'}`);
  }
  const summary = said.length ? `Lu sur le relevé : ${said.join(', ')}. Vérifiez avant d'enregistrer.` : '';
  return { steps, note: { summary, warnings, filled } };
};
