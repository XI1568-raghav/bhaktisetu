import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prismaMock } from './__mocks__/prisma.js';

vi.mock('./prisma.js', () => ({ prisma: prismaMock }));

import {
  ProofReusedError,
  assertProofFileNotReused,
  assertProofLinkNotReused,
  normaliseEtag,
  proofLinkToken,
} from './proof-reuse.js';
import { withContactLine } from '../routes/bookings.js';

const A = '11111111-1111-4111-8111-111111111111';

describe('proofLinkToken: one recording reduces to one token', () => {
  it('maps every YouTube URL shape to the video id', () => {
    for (const u of [
      'https://www.youtube.com/watch?v=abcDEF12345',
      'https://youtu.be/abcDEF12345?t=3',
      'https://m.youtube.com/watch?v=abcDEF12345&feature=share',
      'https://youtube.com/shorts/abcDEF12345',
      'https://www.youtube.com/live/abcDEF12345',
    ]) {
      expect(proofLinkToken(u), u).toBe('abcDEF12345');
    }
  });

  it('maps Drive share and open links to the file id', () => {
    expect(proofLinkToken('https://drive.google.com/file/d/1AbCdEfGhIjK_lm/view?usp=sharing')).toBe('1AbCdEfGhIjK_lm');
    expect(proofLinkToken('https://drive.google.com/open?id=1AbCdEfGhIjK_lm')).toBe('1AbCdEfGhIjK_lm');
  });

  it('ignores storage keys (they embed the booking id) and junk', () => {
    expect(proofLinkToken(`booking-proofs/${A}/video.mp4`)).toBeNull();
    expect(proofLinkToken('')).toBeNull();
    expect(proofLinkToken(null)).toBeNull();
  });
});

describe('assertProofLinkNotReused', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refuses a link already attached to another booking', async () => {
    prismaMock.pujaBooking.findFirst.mockResolvedValue({ id: 'other' });
    await expect(assertProofLinkNotReused(A, 'https://youtu.be/abcDEF12345')).rejects.toBeInstanceOf(ProofReusedError);
    const arg = prismaMock.pujaBooking.findFirst.mock.calls[0]![0] as any;
    expect(arg.where.id).toEqual({ not: A });
    expect(arg.where.videoProofUrl).toEqual({ contains: 'abcDEF12345' });
  });

  it('allows a fresh link, and re-saving the same booking', async () => {
    prismaMock.pujaBooking.findFirst.mockResolvedValue(null);
    await expect(assertProofLinkNotReused(A, 'https://youtu.be/abcDEF12345')).resolves.toBeUndefined();
  });
});

describe('assertProofFileNotReused', () => {
  beforeEach(() => vi.clearAllMocks());

  it('normalises weak and quoted ETags', () => {
    expect(normaliseEtag('W/"0123456789abcdef"')).toBe('0123456789abcdef');
    expect(normaliseEtag('"short"')).toBeNull();
    expect(normaliseEtag(null)).toBeNull();
  });

  it('refuses identical bytes already proving another booking', async () => {
    prismaMock.$executeRawUnsafe.mockResolvedValue(0);
    prismaMock.$queryRaw.mockResolvedValue([{ booking_id: 'other' }]);
    await expect(assertProofFileNotReused(A, '"0123456789abcdef"', 5_000_000)).rejects.toBeInstanceOf(ProofReusedError);
  });

  it('allows new bytes, and skips the check without an ETag', async () => {
    prismaMock.$executeRawUnsafe.mockResolvedValue(0);
    prismaMock.$queryRaw.mockResolvedValue([]);
    await expect(assertProofFileNotReused(A, '"0123456789abcdef"', 5_000_000)).resolves.toBeUndefined();
    prismaMock.$queryRaw.mockClear();
    await expect(assertProofFileNotReused(A, null, 5_000_000)).resolves.toBeUndefined();
    expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('withContactLine: the WhatsApp number reaches the pandit', () => {
  it('puts the number first and keeps the devotee note', () => {
    expect(withContactLine('Please chant slowly', '+91 98765  43210')).toBe(
      'WhatsApp for updates: +91 98765 43210\nPlease chant slowly',
    );
  });
  it('handles a missing note or number', () => {
    expect(withContactLine(undefined, '9876543210')).toBe('WhatsApp for updates: 9876543210');
    expect(withContactLine('  note ', undefined)).toBe('note');
    expect(withContactLine('  ', undefined)).toBeUndefined();
  });
});
