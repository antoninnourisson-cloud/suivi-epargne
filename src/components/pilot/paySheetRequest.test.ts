// @vitest-environment jsdom
// Demande d'ouverture du rituel de paie : consommée une fois, avec la paie vue dans un relevé.
import { expect, it, vi } from 'vitest';
import { OPEN_PAY_SHEET_EVENT, requestPaySheet, takePayPrefill, takePaySheetRequest } from './paySheetRequest';

it('montant et date suivent la demande, une seule fois ; une demande sans paie n en garde pas', () => {
  const heard = vi.fn();
  window.addEventListener(OPEN_PAY_SHEET_EVENT, heard);
  requestPaySheet({ amount: 2410, receivedOn: '2026-11-27' });
  expect(heard).toHaveBeenCalledTimes(1);
  expect(takePaySheetRequest()).toBe(true);
  expect(takePaySheetRequest()).toBe(false);
  expect(takePayPrefill()).toEqual({ amount: 2410, receivedOn: '2026-11-27' });
  expect(takePayPrefill()).toBeUndefined();
  requestPaySheet({ amount: 1, receivedOn: '2026-11-27' });
  requestPaySheet();
  expect(takePayPrefill()).toBeUndefined();
});
