import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURED_TEMPLE_SLUGS, KASHI_TEMPLE_DETAILS } from '../lib/temple-details-kashi';
import { matchTempleOffering, type TempleOfferingLike } from '../lib/temple-booking';
import { IMAGES } from '../lib/images';

/**
 * The Kashi temple cards (lib/temple-details-kashi.ts) and the production seed
 * (ops/sql/seed-kashi-temples-2026-12.sql) are written separately. A card whose
 * puja name matches no offering row shows a price the booking flow cannot
 * honour, so the two are checked against each other here.
 */
const sql = readFileSync(join(__dirname, '../../../ops/sql/seed-kashi-temples-2026-12.sql'), 'utf8');

const typeNames = new Map<string, string>([
  ['rudrabhishek', 'Rudrabhishek'],
  ['satyanarayan-katha', 'Satyanarayan Katha'],
  ['maha-mrityunjay-jaap', 'Maha Mrityunjay Jaap'],
]);
for (const m of sql.matchAll(/^\s*\('((?:[^']|'')+)', '(?:[^']|'')*', '([a-z0-9-]+)', '/gm)) {
  typeNames.set(m[2]!, m[1]!.replace(/''/g, "'"));
}

const offerings = new Map<string, Array<TempleOfferingLike & { price: number }>>();
for (const m of sql.matchAll(/\('([a-z0-9-]+-varanasi)', '([a-z0-9-]+)', (\d+), (true|false)\)/g)) {
  const list = offerings.get(m[1]!) ?? [];
  list.push({
    isActive: m[4] === 'true',
    price: Number(m[3]),
    pujaType: { slug: m[2]!, name: typeNames.get(m[2]!) ?? `MISSING:${m[2]}` },
  });
  offerings.set(m[1]!, list);
}

describe('Kashi temples: cards and SQL seed agree', () => {
  it('seeds every featured temple, and every offering names a known puja type', () => {
    // Guards the parsers above: 34 new puja types (+3 reused) and 39 offerings.
    expect(typeNames.size).toBe(37);
    expect([...offerings.values()].flat()).toHaveLength(39);
    for (const slug of FEATURED_TEMPLE_SLUGS) {
      const rows = offerings.get(`${slug}-varanasi`) ?? [];
      expect(rows.length, slug).toBeGreaterThan(0);
      for (const r of rows) expect(r.pujaType.name, `${slug} ${r.pujaType.slug}`).not.toMatch(/^MISSING/);
    }
  });

  it('every bookable puja on a card resolves to an offering at the card price', () => {
    for (const slug of FEATURED_TEMPLE_SLUGS) {
      const rows = offerings.get(`${slug}-varanasi`)!;
      const card = KASHI_TEMPLE_DETAILS[slug]!;
      for (const p of card.pujasOffered ?? []) {
        const hit = matchTempleOffering(p.name, rows) as (TempleOfferingLike & { price: number }) | null;
        if (!hit) {
          // Only an offering seeded inactive may be unmatched (Lolark Shashthi is once a year).
          const inactive = rows.some((r) => r.isActive === false && p.name.toLowerCase().includes(r.pujaType.name.toLowerCase()));
          expect(inactive, `${slug}: "${p.name}" has no active offering`).toBe(true);
          continue;
        }
        expect(hit.price, `${slug}: "${p.name}"`).toBe(p.price);
      }
    }
  });

  it('each new temple has its own image entry, so the hero is not another temple', () => {
    for (const slug of FEATURED_TEMPLE_SLUGS) expect(IMAGES.temples, slug).toHaveProperty(slug);
  });
});
