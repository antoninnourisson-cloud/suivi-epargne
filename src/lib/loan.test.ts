// Prêt étudiant : l'échéancier avance avec le calendrier, vos parents paient d'abord, la réserve
// couvre vos mensualités. Montants inventés.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { StudentLoan } from '../types';
import { loanFromToday, loanPayments, loanStatus, MAX_PAYMENTS, payOrReserveText, relayText, reserveText, sanitizeLoan } from './loan';
import { emptyData, migrate } from './schema';

const loan: StudentLoan = { monthly: 310.45, nextOn: '2027-01-05', count: 10, parents: 4, reserve: 2000 };
const at = (today: string, l = loan) => loanStatus(l, today);

describe('échéancier', () => {
  it('au départ : totaux exacts, relais et réserve qui couvre tout', () => {
    const s = at('2026-12-30');
    expect(s).toMatchObject({ monthly: 310.45, parentsLeft: 4, mineLeft: 6, toPay: 3104.5, minePay: 1862.7, reserved: 2000, spare: 137.3, endsOn: '2027-10-05' });
    expect(relayText(s)).toBe('Vos parents paient les 4 prochaines, jusqu\'en avril 2027. Vous prenez le relais en mai 2027.');
    expect(reserveText(s)).toMatch(/^Vos 6 mensualités font 1\s862,70\s€ : la réserve couvre tout, et il restera 137,30\s€\.$/);
    expect(payOrReserveText(s)).toMatch(/laissez-la le payer, et 310,45\s€ de la réserve rejoignent votre épargne/);
  });

  it('le jour du prélèvement compte encore ; le lendemain, il est passé', () => {
    expect(at('2027-01-05').ahead).toHaveLength(10);
    expect(at('2027-01-06').ahead).toHaveLength(9);
  });

  it('payé par vos parents : la réserve ne bouge pas ; payé par vous : elle baisse d\'une mensualité', () => {
    expect(at('2027-04-30')).toMatchObject({ parentsLeft: 0, mineLeft: 6, reserved: 2000 });
    expect(relayText(at('2027-04-30'))).toBeUndefined();
    expect(at('2027-05-06')).toMatchObject({ mineLeft: 5, reserved: 1689.55, spare: 137.3 });
    const last = at('2027-10-05');
    expect(last).toMatchObject({ mineLeft: 1, toPay: 310.45, reserved: 447.75, spare: 137.3 });
    expect(reserveText(last)).toMatch(/^Votre dernière mensualité fait 310,45\s€/);
    expect(at('2027-10-06')).toMatchObject({ ahead: [], toPay: 0, reserved: 137.3, endsOn: '2027-10-05' });
  });

  it('réserve trop courte, exacte, absente ; vos parents paient tout', () => {
    expect(reserveText(at('2026-12-30', { ...loan, reserve: 1862.69 }))).toMatch(/il manquera 0,01\s€, à prendre sur vos paies\.$/);
    expect(reserveText(at('2026-12-30', { ...loan, reserve: 1862.7 }))).toMatch(/couvre tout, au centime\.$/);
    const none = at('2026-12-30', { ...loan, reserve: undefined });
    expect([reserveText(none), payOrReserveText(none)]).toEqual([undefined, undefined]);
    const all = at('2026-12-30', { ...loan, parents: 10 });
    expect(relayText(all)).toBe('Vos parents paient les 10 qui restent.');
    expect(reserveText(all)).toMatch(/n'a plus besoin d'être réservée/);
    expect(payOrReserveText(all)).toBeUndefined();
    expect(relayText(at('2026-12-30', { ...loan, count: 2, parents: 1 }))).toBe('Vos parents paient la prochaine. Vous prenez le relais en février 2027.');
    // Il reste moins d'une mensualité en réserve : elle ne peut pas rendre plus que ce qu'elle a.
    expect(payOrReserveText(at('2026-12-30', { ...loan, reserve: 100 }))).toMatch(/et 100\s€ de la réserve/);
  });

  it('le 31, fins de mois et année bissextile : aucun mois sauté, le 31 revient', () => {
    const end = loanPayments({ monthly: 1, nextOn: '2027-12-31', count: 5 }).map(p => p.date);
    expect(end).toEqual(['2027-12-31', '2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
    // Modifié en février : le jour voulu reste le 31.
    const edited = loanFromToday({ monthly: 1, nextOn: '2027-12-31', count: 5 }, '2028-02-10');
    expect(edited).toEqual({ monthly: 1, nextOn: '2028-02-29', day: 31, count: 3 });
    expect(loanPayments(edited).map(p => p.date)).toEqual(['2028-02-29', '2028-03-31', '2028-04-30']);
  });

  it('propriété : redire le prêt à partir d\'aujourd\'hui ne change rien à la suite', () => {
    fc.assert(fc.property(
      fc.integer({ min: 1, max: 300_000 }), fc.integer({ min: 1, max: 60 }), fc.integer({ min: 0, max: 60 }), fc.integer({ min: 0, max: 5_000_000 }),
      fc.integer({ min: 1, max: 31 }), fc.integer({ min: 0, max: 1500 }), fc.integer({ min: 0, max: 700 }),
      (monthly, count, parents, reserve, day, later, more) => {
        const l: StudentLoan = { monthly: monthly / 100, nextOn: `2027-01-${String(day).padStart(2, '0')}`, count, parents: Math.min(parents, count), reserve: reserve / 100 };
        const iso = (n: number) => { const d = new Date(2027, 0, 1 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
        const again = loanFromToday(l, iso(later));
        const [a, b] = [loanStatus(l, iso(later + more)), loanStatus(again, iso(later + more))];
        expect(b).toEqual(a);
        expect(Math.round(a.toPay * 100)).toBe(monthly * a.ahead.length);
        expect(a.reserved).toBeGreaterThanOrEqual(0);
        expect(Math.round((a.reserved - a.minePay) * 100)).toBe(Math.round(a.spare * 100));
      }), { numRuns: 200 });
  });
});

describe('lecture du fichier', () => {
  it('champs contrôlés un par un ; inconnus conservés ; facultatif abîmé écarté seul', () => {
    expect(sanitizeLoan({ ...loan, note: 'plus tard' })).toEqual({ ...loan, note: 'plus tard' });
    expect(sanitizeLoan({ ...loan, parents: 11, reserve: -3, day: 40 })).toEqual({ monthly: 310.45, nextOn: '2027-01-05', count: 10 });
    for (const bad of [undefined, null, [], { ...loan, monthly: 0 }, { ...loan, monthly: '310' }, { ...loan, monthly: Number.NaN }, { ...loan, nextOn: '2027-02-30' }, { ...loan, count: 1.5 }, { ...loan, count: 0 }, { ...loan, count: MAX_PAYMENTS + 1 }]) {
      expect(sanitizeLoan(bad)).toBeUndefined();
    }
  });

  it('migrate : gardé, absent d\'un fichier qui n\'en a pas', () => {
    expect(migrate({ ...emptyData(), loan }).loan).toEqual(loan);
    expect('loan' in migrate(emptyData())).toBe(false);
  });
});
