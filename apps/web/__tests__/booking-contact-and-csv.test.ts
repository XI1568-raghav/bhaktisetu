import { describe, expect, it } from 'vitest';
import { whatsappNumberError } from '../lib/booking-contact';
import { escapeCsvCell } from '../lib/admin-api';

describe('whatsappNumberError (puja wizard, Dec 2026)', () => {
  it('accepts Indian and international numbers', () => {
    for (const v of ['+91 98765 43210', '9876543210', '+1-415-555-0134', ' 919876543210 ']) {
      expect(whatsappNumberError(v), v).toBeNull();
    }
  });
  it('asks for a missing number and rejects malformed ones', () => {
    expect(whatsappNumberError('  ')).toMatch(/enter your WhatsApp/);
    for (const v of ['12345', '98765abc10', '+91 98765 43210 12345 6']) {
      expect(whatsappNumberError(v), v).toMatch(/valid WhatsApp/);
    }
  });
});

describe('escapeCsvCell (admin CSV exports)', () => {
  it('keeps a phone number as text instead of an Excel sum', () => {
    expect(escapeCsvCell('+91 98765 43210')).toBe("'+91 98765 43210");
  });
  it('neutralises formula injection', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });
  it('leaves plain values and negative amounts alone', () => {
    expect(escapeCsvCell('Ramesh')).toBe('Ramesh');
    expect(escapeCsvCell(-50)).toBe('-50');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
  });
});
