import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { POPULAR_PUJAS } from '../components/home/PopularPujas';
import { IMAGES } from '../lib/images';

const seed = readFileSync(join(__dirname, '../../api/prisma/seed-pujas-only.mjs'), 'utf8');
const pujasIndex = readFileSync(join(__dirname, '../app/pujas/(index)/page.tsx'), 'utf8');

describe('home page puja cards (website review, Dec 2026)', () => {
  it('every card links at a seeded catalogue slug, not a 404', () => {
    for (const p of POPULAR_PUJAS) expect(seed, p.slug).toContain(`slug: '${p.slug}'`);
  });
  it('every card has a real puja image', () => {
    for (const p of POPULAR_PUJAS) expect(IMAGES.pujas, p.image).toHaveProperty(p.image);
  });
  it('the /pujas offline fallback links at seeded slugs too', () => {
    for (const m of pujasIndex.matchAll(/ slug: '([^']+)',/g)) expect(seed, m[1]).toContain(`slug: '${m[1]}'`);
  });
  it('/pujas lists the catalogue before the at-home pandit section', () => {
    expect(pujasIndex.indexOf('id="catalogue"')).toBeGreaterThan(0);
    expect(pujasIndex.indexOf('Pandits at your home')).toBeGreaterThan(pujasIndex.indexOf('id="catalogue"'));
  });
});
