import { describe, it, expect } from 'vitest';
import { isReminderEnabled, categoryOfKey } from './notificationPrefs';

describe('préférences de notifications', () => {
  it('tout est actif par défaut', () => {
    expect(isReminderEnabled('stale:2026-09', undefined)).toBe(true);
  });
  it('coupe seulement le type désactivé', () => {
    const prefs = { stale: false };
    expect(isReminderEnabled('stale:2026-09', prefs)).toBe(false);
    expect(isReminderEnabled('payday:2026-09', prefs)).toBe(true);
  });
  it('distingue la paie de sa relance', () => {
    expect(categoryOfKey('payday-followup:2026-09')?.id).toBe('payday-followup');
    expect(categoryOfKey('payday:2026-09')?.id).toBe('payday');
    expect(categoryOfKey('restitution-day:2027-01-01')?.id).toBe('parents');
  });
  it('la clôture de l’année reprend le réglage du bilan annuel', () => {
    expect(categoryOfKey('year-closing:2026')?.id).toBe('year-review');
    expect(isReminderEnabled('year-closing:2026', { 'year-review': false })).toBe(false);
  });
  it('le bilan du mois d’épargne garde l’id et le préfixe « recap » (préférences existantes conservées)', () => {
    const cat = categoryOfKey('recap:2026-09');
    expect(cat?.id).toBe('recap');
    expect(cat?.label).toBe("Bilan du mois d'épargne écoulé");
    expect(isReminderEnabled('recap:2026-09', { recap: false })).toBe(false);
  });
});

describe('rappels fiscaux', () => {
  it('déclaration datée, avis d’impôt et anniversaire fiscal suivent le réglage « Impôts »', () => {
    for (const key of [
      'tax-return:2025:may',
      'tax-return:2025:deadline',
      'tax-notice:2026',
      'fiscal-anniversary:pea1',
    ]) {
      expect(categoryOfKey(key)?.id).toBe('tax');
      expect(isReminderEnabled(key, { tax: false })).toBe(false);
      expect(isReminderEnabled(key, {})).toBe(true);
    }
  });
});
