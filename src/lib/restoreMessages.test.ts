import { describe, it, expect } from 'vitest';
import { NOT_LOADED_MESSAGE, restoreFailureMessage, SET_ASIDE_FAILED_MESSAGE } from './restoreMessages';

describe('restoreFailureMessage', () => {
  const texts = { unreachable: 'injoignable', invalid: 'illisible' };
  it('une cause, une phrase : jamais « illisible » pour une coupure de réseau', () => {
    expect(restoreFailureMessage(new Error('SET_ASIDE_FAILED'), texts)).toBe(SET_ASIDE_FAILED_MESSAGE);
    expect(restoreFailureMessage(new Error('NOT_LOADED'), texts)).toBe(NOT_LOADED_MESSAGE);
    expect(restoreFailureMessage(new Error('BACKUP_INVALID'), texts)).toBe('illisible');
    expect(restoreFailureMessage(new SyntaxError('Unexpected end of JSON input'), texts)).toBe('illisible');
    expect(restoreFailureMessage(new Error('Failed to fetch'), texts)).toBe('injoignable');
    expect(restoreFailureMessage('?', texts)).toBe('injoignable');
  });
});
