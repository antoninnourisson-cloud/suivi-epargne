// Lecteur CSV strict (RFC 4180, séparateur « ; », BOM UTF-8) pour relire le texte produit par toCsv.
import { CSV_BOM } from '../../lib/csv';
import { type Cents, ZERO, minus, plus, toCents } from '../../lib/cents';

/**
 * Relit un texte CSV séparé par « ; » (guillemets doublés, retours à la ligne dans les cellules).
 * Lève une erreur sur tout guillemet non refermé ou mal placé.
 */
export const parseStrictCsv = (raw: string): string[][] => {
  const text = raw.startsWith(CSV_BOM) ? raw.slice(CSV_BOM.length) : raw;
  if (text.length === 0) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;

  while (i < text.length) {
    if (text[i] === '"') {
      i++;
      let cell = '';
      let closed = false;
      while (i < text.length) {
        const ch = text[i];
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i += 2;
          } else {
            i++;
            closed = true;
            break;
          }
        } else {
          cell += ch;
          i++;
        }
      }
      if (!closed) throw new Error('CSV invalide : guillemet non refermé.');
      row.push(cell);
      const next = text[i];
      if (next === ';') {
        i++;
        if (i === text.length) row.push('');
      } else if (next === '\r' && text[i + 1] === '\n') {
        rows.push(row);
        row = [];
        i += 2;
      } else if (next === '\n') {
        rows.push(row);
        row = [];
        i++;
      } else if (next === undefined) {
        rows.push(row);
        row = [];
      } else {
        throw new Error(`CSV invalide : caractère inattendu après guillemet fermant (${next}).`);
      }
    } else {
      let cell = '';
      while (i < text.length && text[i] !== ';' && text[i] !== '\n' && !(text[i] === '\r' && text[i + 1] === '\n')) {
        if (text[i] === '"') throw new Error('CSV invalide : guillemet dans une cellule non citée.');
        cell += text[i];
        i++;
      }
      row.push(cell);
      if (text[i] === ';') {
        i++;
        if (i === text.length) {
          row.push('');
          rows.push(row);
          row = [];
        }
      } else if (text[i] === '\r' && text[i + 1] === '\n') {
        rows.push(row);
        row = [];
        i += 2;
      } else if (text[i] === '\n') {
        rows.push(row);
        row = [];
        i++;
      } else {
        rows.push(row);
        row = [];
      }
    }
  }
  return rows;
};

/** Convertit un montant français « -1234,56 » en centimes entiers exacts. */
export const parseCsvCents = (cell: string): Cents => {
  if (!/^-?\d+,\d{2}$/.test(cell)) throw new Error(`Montant CSV invalide : ${cell}`);
  const negative = cell.startsWith('-');
  const unsigned = negative ? cell.slice(1) : cell;
  const [eurosPart = '0', centsPart = '00'] = unsigned.split(',');
  const abs = plus(toCents(Number(eurosPart)), toCents(Number(`0.${centsPart}`)));
  return negative ? minus(ZERO, abs) : abs;
};
