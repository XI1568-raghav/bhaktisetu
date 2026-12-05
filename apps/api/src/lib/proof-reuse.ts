import { prisma } from './prisma.js';
import { isLegacyProofUrl } from './booking-proof.js';

/**
 * One recording, one booking.
 *
 * Tester finding (payment QA, Nov 2026): a pandit could perform a puja once and
 * attach the same recording as proof to every devotee's booking of that puja.
 * Proof moves a booking to `video_uploaded`, which releases the pandit's held
 * earning and the temple's share, so a reused video is paid out as many times
 * as it is attached.
 *
 * Two checks, neither needs a migration:
 *   - a pasted link (YouTube, Drive, any URL) is reduced to a stable token and
 *     refused when another booking's proof already carries it;
 *   - an uploaded file is fingerprinted by the storage ETag + byte size and
 *     refused when the same bytes are already another booking's proof.
 *     Re-encoding a video defeats this; the sankalp on camera (devotee name and
 *     gotra, asked for in the priest upload screen) is the human check.
 */
export const PROOF_REUSED_CODE = 'PROOF_REUSED';
export const PROOF_REUSED_MESSAGE =
  'This video is already the proof for another booking. Each devotee\'s puja needs its own recording with their name and gotra in the sankalp.';

export class ProofReusedError extends Error {
  readonly code = PROOF_REUSED_CODE;
  constructor() {
    super(PROOF_REUSED_MESSAGE);
    this.name = 'ProofReusedError';
  }
}

/**
 * The part of a proof link that names the recording. Null for a storage key:
 * keys embed the booking id, so they cannot collide across bookings.
 */
export function proofLinkToken(value: string | null | undefined): string | null {
  if (!value || !isLegacyProofUrl(value)) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && id.length >= 6 ? id : null;
  }
  if (host.endsWith('youtube.com')) {
    const v = url.searchParams.get('v');
    if (v && v.length >= 6) return v;
    const m = /^\/(?:shorts|live|embed)\/([\w-]{6,})/.exec(url.pathname);
    if (m) return m[1]!;
  }
  if (host.endsWith('drive.google.com') || host.endsWith('docs.google.com')) {
    const m = /\/d\/([\w-]{10,})/.exec(url.pathname);
    if (m) return m[1]!;
    const id = url.searchParams.get('id');
    if (id && id.length >= 10) return id;
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${host}${path}`.length > host.length + 1 ? `${host}${path}` : null;
}

/** Throws ProofReusedError when another booking's proof already names this link. */
export async function assertProofLinkNotReused(bookingId: string, value: string): Promise<void> {
  const token = proofLinkToken(value);
  if (!token) return;
  const other = await prisma.pujaBooking.findFirst({
    where: { id: { not: bookingId }, videoProofUrl: { contains: token } },
    select: { id: true },
  });
  if (other) throw new ProofReusedError();
}

let tableReady: Promise<void> | null = null;

// Created lazily, like temple_disbursements: production migrations are applied
// by hand, so a guard must not depend on one having run.
function ensureTable(): Promise<void> {
  tableReady ??= (async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS booking_proof_fingerprints (
        booking_id UUID PRIMARY KEY,
        etag TEXT NOT NULL,
        bytes BIGINT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    await prisma.$executeRawUnsafe(
      'CREATE INDEX IF NOT EXISTS booking_proof_fingerprints_etag_bytes ON booking_proof_fingerprints (etag, bytes)',
    );
  })().catch((err) => {
    tableReady = null;
    throw err;
  });
  return tableReady;
}

export function normaliseEtag(etag: string | null | undefined): string | null {
  if (!etag) return null;
  const v = etag.replace(/^W\//, '').replace(/"/g, '').trim();
  return v.length >= 8 ? v : null;
}

/** Throws ProofReusedError when the same bytes are already another booking's proof. */
export async function assertProofFileNotReused(bookingId: string, etag: string | null, bytes: number): Promise<void> {
  const tag = normaliseEtag(etag);
  if (!tag || !(bytes > 0)) return;
  await ensureTable();
  const rows = await prisma.$queryRaw<Array<{ booking_id: string }>>`
    SELECT booking_id::text AS booking_id FROM booking_proof_fingerprints
    WHERE etag = ${tag} AND bytes = ${BigInt(bytes)} AND booking_id <> ${bookingId}::uuid
    LIMIT 1`;
  if (rows.length > 0) throw new ProofReusedError();
}

/** Remember this booking's proof bytes (replacing an earlier upload's). Best effort. */
export async function recordProofFingerprint(bookingId: string, etag: string | null, bytes: number): Promise<void> {
  const tag = normaliseEtag(etag);
  if (!tag || !(bytes > 0)) return;
  try {
    await ensureTable();
    await prisma.$executeRaw`
      INSERT INTO booking_proof_fingerprints (booking_id, etag, bytes)
      VALUES (${bookingId}::uuid, ${tag}, ${BigInt(bytes)})
      ON CONFLICT (booking_id) DO UPDATE SET etag = EXCLUDED.etag, bytes = EXCLUDED.bytes, created_at = now()`;
  } catch {
    // The proof itself is already saved; a missing fingerprint only weakens the
    // next duplicate check, it must not fail this upload.
  }
}
