// @vitest-environment node
// Le rouge ne parle que d'une perte : un retrait voulu, un virement interne ou l'argent des parents
// rendu ne sont pas des pertes.
import { describe, expect, it } from 'vitest';
import { movementTone } from './movementTone';
import { makeMovement } from '../test/factories';

describe('couleur d’un mouvement', () => {
  it('versement ou retrait voulu : vert s’il arrive, encre normale s’il part', () => {
    expect(movementTone(makeMovement({ type: 'IN' }))).toBe('flow');
    expect(movementTone(makeMovement({ type: 'OUT' }))).toBe('flow');
    expect(movementTone(makeMovement({ type: 'OUT', kind: 'adjustment' }))).toBe('flow');
  });
  it('cours qui bouge : vert ou rouge selon le signe', () => {
    expect(movementTone(makeMovement({ type: 'OUT', kind: 'valuation' }))).toBe('auto');
  });
  it('virement entre deux comptes et argent des parents rendu : neutre', () => {
    expect(movementTone(makeMovement({ type: 'OUT', linkId: 'v1' }))).toBe('neutral');
    expect(movementTone(makeMovement({ type: 'OUT', kind: 'parental', tag: 'restitution' }))).toBe('neutral');
  });
});
