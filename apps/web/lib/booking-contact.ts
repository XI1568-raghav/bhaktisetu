/**
 * The devotee's WhatsApp number on the puja booking wizard (Sri Mandir review,
 * 2026-12). Mirrors contactWhatsappSchema in apps/api/src/routes/bookings.ts:
 * optional +, digits, spaces and dashes; 10 to 15 digits.
 */
export function whatsappNumberError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Please enter your WhatsApp number';
  const digits = v.replace(/\D/g, '');
  if (!/^\+?[\d\s-]+$/.test(v) || digits.length < 10 || digits.length > 15) {
    return 'Enter a valid WhatsApp number, e.g. +91 98765 43210';
  }
  return null;
}
