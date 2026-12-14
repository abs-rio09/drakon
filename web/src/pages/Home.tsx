import { Link } from 'react-router'
import { ArrowUpRightIcon } from '../components/icons'
import { ArchiveCard } from '../components/product/ArchiveCard'
import { ProductGrid } from '../components/product/ProductCard'
import { Loaded, ProductGridSkeleton } from '../components/ui/LoadState'
import { PageMeta } from '../components/ui/PageMeta'
import { SectionHeader } from '../components/ui/SectionHeader'
import { button, container, secondaryButton, textLink } from '../components/ui/styles'
import { useSite } from '../features/site/SiteContext'
import { getCategories, getComingSoon, getFeatured, getShopFirstPage, getSoldOut, shopKey } from '../lib/api'
import { deliveryWords } from '../lib/delivery'
import { formatTaka } from '../lib/money'
import { useApi } from '../lib/useApi'
import { countOf } from '../lib/text'
import { ComingSoonSection } from './ComingSoon'

// Home page, laid out from docs/design/screens/Main.dc.html.
// Launch order: what is coming first (demos with the heart), then
// what is on sale and how ordering works, and the motto and story last.
//
// Hidden for the Coming soon stage (he decided 2026-12-14): the ordering
// facts (Cash on Delivery, delivery charges, no account) and About Drakon.
// The code stays; set these to true to bring them back when selling starts.
const showOrderingFacts = false
const showAbout = false

export default function Home() {
  return (
    <>
      <PageMeta title="Drakon: made once, never again" />
      <Hero />
      <ComingSoonSection className={sectionPadding} />
      <CurrentDrop />
      {showOrderingFacts && <Facts />}
      <Collections />
      <ArchivePreview />
      {showAbout && <AboutDrakon />}
    </>
  )
}

const sectionPadding = 'py-20 sm:py-24 lg:py-32'

// The launch hero: short, so the coming-soon products show right below it.
// The photo appears only on wide screens, behind the text; on phones and
// tablets it would push the products a whole screen down.
function Hero() {
  const soon = useApi('coming-soon', getComingSoon)
  // No demo to show: send people to the shop instead of an empty section.
  const noDemos = soon.status === 'ready' && soon.data.length === 0

  return (
    // On wide screens the hero slides up under the sticky header (72px bar +
    // 1px line), so the photo starts at the very top and the header sits over it.
    <section
      aria-labelledby="hero-title"
      className="relative flex flex-col xl:-mt-[73px] xl:min-h-200 xl:flex-row xl:items-center"
    >
      {/* A CSS background, set only from xl up, so phones never download it */}
      <div aria-hidden="true" className="absolute inset-0 hidden overflow-hidden xl:block">
        <div className="size-full bg-cover bg-right motion-safe:animate-hero-in xl:bg-[url('/img/hero-wide.webp')]" />
        {/* Darkens the left side so the headline reads */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-r from-surface/90 via-surface/55 via-30% to-transparent to-56%"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-transparent via-transparent via-72% to-surface" />
      </div>

      <div className={container + ' relative z-10'}>
        <div className="flex max-w-135 flex-col items-start gap-8 pt-16 pb-4 sm:pt-24 xl:pt-20 xl:pb-0 [&>*]:motion-safe:animate-rise [&>*:nth-child(2)]:[animation-delay:120ms] [&>*:nth-child(3)]:[animation-delay:240ms] [&>*:nth-child(4)]:[animation-delay:360ms]">
          <h1 id="hero-title" className="flex flex-col text-display-sm text-ink-strong md:text-display-md lg:text-display">
            <span>Welcome to DRAKON.</span>
            <span>Choose your pieces.</span>
          </h1>
          <p className="max-w-115 text-body-lg text-ink-muted">
            Playcards, sports toys, tech toys and clothes for people who come alive at night. Tap the heart on the ones
            you love: when enough people want one, we make it.
          </p>
          {noDemos ? (
            <Link to="/shop" className={button('primary', 'hero')}>
              Shop the drop
            </Link>
          ) : (
            <a href="#coming-soon" className={button('primary', 'hero')}>
              See what’s coming
            </a>
          )}
          {showOrderingFacts && <span className="text-caption text-ink-subtle">Cash on Delivery across Bangladesh</span>}
        </div>
      </div>
    </section>
  )
}

function Facts() {
  const { delivery } = useSite()
  // The two standard zones get a tile each; with more zones, one honest range.
  const words = deliveryWords(delivery)
  const deliveryFacts =
    words?.kind === 'standard'
      ? [
          { title: `${formatTaka(words.insidePaisa)} inside Dhaka`, text: 'Delivery charge' },
          { title: `${formatTaka(words.outsidePaisa)} outside Dhaka`, text: 'Delivery charge' },
        ]
      : words
        ? [{ title: words.minPaisa === words.maxPaisa ? formatTaka(words.minPaisa) : `${formatTaka(words.minPaisa)}–${formatTaka(words.maxPaisa)}`, text: 'Delivery charge, by district' }]
        : []
  const facts = [
    { title: 'Cash on Delivery', text: 'Pay the courier when it arrives' },
    ...deliveryFacts,
    { title: 'No account needed', text: 'Order and track as a guest' },
  ]
  return (
    <section aria-label="How ordering works" className={container}>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 border-y border-line py-8 sm:gap-x-8 lg:grid-cols-4">
        {facts.map((f) => (
          <li key={f.title} className="flex flex-col gap-1">
            <span className="text-body font-medium text-ink-strong tabular-nums">{f.title}</span>
            <span className="text-caption text-ink-subtle">{f.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CurrentDrop() {
  const featured = useApi('featured', getFeatured)
  const products = featured.data?.products ?? []
  // No piece in the drop: leave the section out instead of an empty grid.
  if (featured.status === 'ready' && products.length === 0) return null
  return (
    <section id="featured" aria-labelledby="drop-title" className={sectionPadding}>
      <div className={container + ' flex flex-col gap-14'}>
        <SectionHeader
          id="drop-title"
          title="The current drop"
          intro={
            featured.status === 'ready'
              ? `${countOf(products.length, 'piece')} in this drop. Limited runs never come back once they sell out.`
              : 'Limited runs never come back once they sell out.'
          }
          action={
            <Link to="/shop" className={textLink + ' text-label text-ink-muted'}>
              All products
            </Link>
          }
        />
        <Loaded state={featured} loading={<ProductGridSkeleton />}>
          {(data) => <ProductGrid products={data.products} />}
        </Loaded>
      </div>
    </section>
  )
}

// The motto and the story, at the end of the page: the launch comes first.
function AboutDrakon() {
  return (
    <section aria-labelledby="about-title" className="border-t border-line">
      <div className={container + ' flex flex-col gap-14 ' + sectionPadding}>
        <h2 id="about-title" className="text-label text-ink-muted">
          About Drakon
        </h2>
        <div className="grid gap-14 lg:grid-cols-2 lg:gap-20">
          <div className="flex flex-col gap-6">
            <h3 className="text-label text-ink-subtle">Our motto</h3>
            <p className="flex flex-col text-heading-2 text-ink-strong sm:text-heading-1">
              <span>Made once.</span>
              <span>Never again.</span>
            </p>
            <p className="max-w-115 text-body-lg text-ink-muted">
              Each product is one run. When it sells out, it goes to the archive for good.
            </p>
          </div>
          <div className="flex flex-col gap-6">
            <h3 className="text-label text-ink-subtle">Our story</h3>
            <blockquote
              lang="bn"
              className="font-bengali text-heading-3 leading-[1.75] font-medium text-ink-strong"
            >
              রাত গভীর হলে যেসব মানুষ জেগে থেকে পৃথিবীর মানুষের জন্য অনেক কিছু করার চেষ্টা করে, তাদের জন্য আমাদের পক্ষ থেকে এই
              উপহার।
            </blockquote>
            <p className="text-body-lg text-ink">
              When the night gets deep, some people stay awake and keep working for everyone else. Drakon is our gift to
              them.
            </p>
            <p className="text-body text-ink-muted">
              The name comes from "dark". It is for night workers, dream chasers, gamers, coders, creative minds and the
              quiet people who work hard while others sleep.
            </p>
            <Link to="/about" className={textLink + ' self-start text-label text-ink-muted'}>
              Read our full story
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function Collections() {
  const cats = useApi('categories', getCategories)
  const shop = useApi(shopKey(), () => getShopFirstPage())
  const categories = cats.data ?? []
  // Pieces on sale per collection; undefined while the products load.
  const countIn = (slug: string) => shop.data?.products.filter((p) => p.categorySlug === slug).length
  return (
    <section id="collections" aria-labelledby="col-title" className={sectionPadding + ' scroll-mt-18'}>
      <div className={container + ' flex flex-col gap-14'}>
        <SectionHeader
          id="col-title"
          title="Shop by collection"
          intro={
            cats.status === 'ready' && categories.length > 1
              ? `Every piece belongs to one of ${categories.length} collections.`
              : 'Every piece belongs to one collection.'
          }
        />
        {cats.status !== 'ready' && <Loaded state={cats}>{() => null}</Loaded>}
        <ul className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
          {categories.map((c) => {
            const count = countIn(c.slug)
            return (
              <li key={c.slug}>
                <Link to={`/shop/${c.slug}`} className="group relative block overflow-hidden rounded-2xl">
                  <span className="block aspect-[4/5] bg-field">
                    <img
                      src={c.image}
                      alt=""
                      width={800}
                      height={1000}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-slow ease-out-drakon motion-safe:animate-fade-in motion-safe:group-hover:scale-[1.03]"
                    />
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-linear-to-b from-transparent to-surface/85"
                  />
                  <span className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 sm:inset-x-6 sm:bottom-6">
                    <span className="flex flex-col gap-1">
                      <span className="text-title font-semibold text-ink-strong sm:text-heading-3">{c.name}</span>
                      {count !== undefined && (
                        <span className="hidden text-caption text-ink-muted tabular-nums sm:block">
                          {count === 1 ? '1 piece on sale' : `${count} pieces on sale`}
                        </span>
                      )}
                    </span>
                    <ArrowUpRightIcon className="shrink-0 text-ink-muted" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

function ArchivePreview() {
  const archive = useApi('sold-out', getSoldOut)
  // Nothing has sold out yet: leave the section out instead of an empty box.
  if (archive.status === 'ready' && archive.data.length === 0) return null
  return (
    <section id="sold-out" aria-labelledby="arc-title" className={'border-t border-line ' + sectionPadding}>
      <div className={container + ' flex flex-col gap-14'}>
        <SectionHeader
          id="arc-title"
          title="Sold out. Never restocked."
          intro="When a limited piece sells out, it moves to the archive and stays there. It is the record of every DRAKON run."
          action={
            <Link to="/sold-out" className={secondaryButton}>
              See the archive
            </Link>
          }
        />
        <Loaded state={archive}>
          {(products) => (
            <ul className="grid border-t border-line md:grid-cols-3 md:gap-6 md:border-0 lg:gap-10">
              {products.slice(0, 3).map((p) => (
                <li key={p.id}>
                  <ArchiveCard product={p} />
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </div>
    </section>
  )
}
