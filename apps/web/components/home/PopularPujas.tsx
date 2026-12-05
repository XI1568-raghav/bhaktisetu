import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { buttonClass } from '../ui/button-recipe';
import { getPujaImage, remoteSrcSet, IMG_W } from '../../lib/images';
import { formatInr } from '../../lib/puja-pricing';

/**
 * Pujas shown directly on the home page as cards (Website review, Dec 2026:
 * "show the pujas directly with image, bold name and a short description").
 *
 * Static on purpose. The home page is prerendered at build time and the build
 * already fails intermittently when the live API is slow (TASKS.md "web build
 * trap"); a section that needs the API to render would blank out exactly when
 * the API is down. Slugs, names and base prices are the seeded catalogue rows
 * (apps/api/prisma/seed-pujas-only.mjs); the puja page shows the live price.
 */
export const POPULAR_PUJAS = [
  {
    slug: 'rudrabhishek',
    image: 'rudrabhishek',
    name: 'Rudrabhishek',
    blurb: 'Abhishek of the Shiva linga with Shri Rudram chanting, for protection and peace.',
    fromInr: 1100,
  },
  {
    slug: 'maha-mrityunjay-jaap',
    image: 'maha-mrityunjaya',
    name: 'Maha Mrityunjay Jaap',
    blurb: 'Jaap of the Mahamrityunjay mantra for health, long life and recovery.',
    fromInr: 2501,
  },
  {
    slug: 'satyanarayan-katha',
    image: 'satyanarayan-puja',
    name: 'Satyanarayan Katha',
    blurb: 'Katha and puja of Lord Vishnu for a new home, a new start or a wish fulfilled.',
    fromInr: 1501,
  },
  {
    slug: 'ganesh-puja',
    image: 'ganesh-puja',
    name: 'Ganesh Puja',
    blurb: 'Puja of Lord Ganesha to remove obstacles before any new beginning.',
    fromInr: 751,
  },
  {
    slug: 'lakshmi-puja',
    image: 'lakshmi-puja',
    name: 'Lakshmi Puja',
    blurb: 'Worship of Goddess Lakshmi with kumkum archana for prosperity in the home.',
    fromInr: 901,
  },
  {
    slug: 'navgraha-shanti-puja',
    image: 'navgraha-puja',
    name: 'Navgraha Shanti Puja',
    blurb: 'Shanti puja for all nine planets, done when a chart shows a difficult period.',
    fromInr: 2101,
  },
] as const;

export default function PopularPujas() {
  return (
    <section id="popular-pujas" aria-labelledby="popular-pujas-heading" className="py-7 md:py-10">
      <div className="container-wide">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="popular-pujas-heading"
              className="text-xl font-bold tracking-tight sm:text-2xl"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--color-text)' }}
            >
              Book a puja
            </h2>
            <p className="mt-1 text-base" style={{ color: 'var(--color-text-muted)' }}>
              Performed in your name and gotra, with a video of the full puja.
            </p>
          </div>
          <Link href="/pujas" className="text-sm font-semibold text-saffron-700 underline underline-offset-4">
            See all pujas
          </Link>
        </div>

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {POPULAR_PUJAS.map((p) => {
            const src = getPujaImage(p.image, IMG_W.CARD);
            return (
              <li key={p.slug}>
                <Link
                  href={`/pujas/${p.slug}`}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-shadow hover:shadow-md"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <div className="aspect-[16/9] overflow-hidden bg-surface-100">
                    <img
                      src={src}
                      srcSet={remoteSrcSet(src, [320, IMG_W.CARD])}
                      sizes="(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) 50vw, 400px"
                      alt=""
                      width={480}
                      height={270}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="text-lg font-bold text-surface-900">{p.name}</h3>
                    <p className="mt-1 flex-1 text-sm leading-relaxed text-surface-600">{p.blurb}</p>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <span className="text-sm text-surface-600">
                        From <strong className="text-surface-900">₹{formatInr(p.fromInr)}</strong>
                      </span>
                      <span className={buttonClass('primary', 'sm')}>
                        Book now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
