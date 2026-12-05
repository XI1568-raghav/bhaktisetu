# Kashi temples onboarding (Dec 2026)

Source: Temple and Pandit Onboarding notes (WhatsApp, Hindi) plus public research. Seven Varanasi temples are added and shown above every other temple.

| Order | Curated slug (web) | DB slug | Pujas |
|---|---|---|---|
| 1 | `durga-kund-mandir` | `durga-kund-mandir-varanasi` | 5 |
| 2 | `adi-keshav` | `adi-keshav-varanasi` | 6 |
| 3 | `kaal-bhairav` | `kaal-bhairav-varanasi` | 6 |
| 4 | `kamakhya-devi-kamachha` | `kamakhya-devi-kamachha-varanasi` | 6 |
| 5 | `chintamani-ganesh` | `chintamani-ganesh-varanasi` | 5 |
| 6 | `mahamrityunjay-mahadev` | `mahamrityunjay-mahadev-varanasi` | 5 |
| 7 | `lolarkeshwar-mahadev` | `lolarkeshwar-mahadev-varanasi` | 6 (Lolark Shashthi is seeded inactive) |

## Where things live

- Card content (history, pujas, prices, FAQs): `apps/web/lib/temple-details-kashi.ts`.
- Featured order on `/temples`: `FEATURED_TEMPLE_SLUGS` → `featuredRank` in `TemplesBrowser`. In the API the same order comes from `trust_score` 5.000 → 4.994 (internal, never served).
- Production rows: `ops/sql/seed-kashi-temples-2026-12.sql` (7 temples, 34 new puja types, 39 offerings). Three offerings reuse existing types: `rudrabhishek`, `satyanarayan-katha` and `maha-mrityunjay-jaap`.
- Sync guard: `apps/web/__tests__/kashi-temples-sql-sync.test.ts` fails if a card's puja name or price drifts from the SQL.

## Owner: apply to production

1. The API is suspended on Render (503). Restore it first; nothing here is visible to bookings until it is back.
2. Run `ops/sql/seed-kashi-temples-2026-12.sql` through `prod-db-task.yml`, or paste it into the Supabase SQL editor. Run inside `BEGIN; … ROLLBACK;` first and read the summary table it prints. Then run it for real.
   It is idempotent. Validated on Postgres 16 on 2026-12-05: a second run inserts 0 offerings.
3. Redeploy web so the new pages are prerendered.

## Honesty rules kept in the content

- Darshya is not the official booking office of any of these temples. No `officialBookingUrl`, no "official partner" wording (Puja Guide §2).
- Pujas are done by pandits onboarded by Darshya in Kashi, never described as the temple's own priests (Puja Guide §3).
- Kaal Bhairav: Darshya does not sell or arrange madira.
- Lolarkeshwar: Santan Gopal jaap is labelled as a general practice, not the temple's tradition.

## Open

- **Photos.** No verified, freely licensed photo of these shrines was found: Wikimedia rate-limited this run, and the "Adi Keshava" files on Commons are of a Tamil Nadu temple. Cards show the presiding deity's artwork instead.
  Ask the onboarding contact for photos the temple allows us to use, then add them with `scripts/self-host-images.mjs` (`ONLY=temples/<slug>.webp`). After that, rerun the SQL generator with `IMG_<slug>` set.
- **Deferred temples.** Dakshinmukhi Hanuman, Dhopap, Ram Janki and Bhadrakali came with no pujas, no address and an ambiguous identity (the well-known Dhopap is in Sultanpur, not Kashi). Confirm each one before adding it.
- **Prices.** Prices are proposals from the onboarding notes. Confirm them with the pandits before launch.
