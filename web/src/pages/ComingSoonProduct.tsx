import { useState } from 'react'
import { Link } from 'react-router'
import { InterestBox } from '../components/interest/InterestBox'
import { ShareButtons } from '../components/interest/ShareButtons'
import { ComingSoonBadge } from '../components/product/Badge'
import { ProductGrid } from '../components/product/ProductCard'
import { ProductName } from '../components/product/ProductName'
import { productPhotoName } from '../components/product/photoName'
import { TurningCard } from '../components/product/TurningCard'
import { ReviewSection } from '../components/review/ReviewSection'
import { Gallery } from '../components/product/Gallery'
import { PageMeta } from '../components/ui/PageMeta'
import { container, tapArea } from '../components/ui/styles'
import { getComingSoon } from '../lib/api'
import { metaLine } from '../lib/catalog'
import { shortDescription } from '../lib/text'
import type { Product } from '../lib/types'
import { useApi } from '../lib/useApi'

// Pieces with a card to turn over by hand, next to the story.
const turningCards: Record<string, { front: string; back: string; name: string }> = {
  'dragon-flame-playcard-deck': { front: '/dream/card-king.webp', back: '/dream/card-back.webp', name: 'the king of spades' },
}

// /product/:slug for a COMING_SOON demo: the photos, the story and the
// "I'm interested" heart in place of Add to cart. No price and no count
// (only the owner sees how many, in admin). Nothing can be bought here;
// the server refuses it too.
export function ComingSoonProduct({ product }: { product: Product }) {
  // The other demos: the server's "related" list only knows what is on sale.
  // The same collection first.
  const soon = useApi('coming-soon', getComingSoon)
  const others = (soon.data ?? []).filter((p) => p.slug !== product.slug)
  const near = (p: Product) => p.categorySlug === product.categorySlug
  const more = [...others.filter(near), ...others.filter((p) => !near(p))].slice(0, 4)
  const [imageIndex, setImageIndex] = useState(0)
  const turning = turningCards[product.slug]

  return (
    <>
      <PageMeta
        title={`${product.name} (coming soon): Drakon`}
        description={shortDescription(product.summary || `${product.name}, coming soon from DRAKON.`)}
      />

      <nav aria-label="Breadcrumb" className={container + ' pt-8 pb-6'}>
        <ol className="flex flex-wrap items-center gap-2 text-caption text-ink-subtle">
          <li>
            <Link
              to="/coming-soon"
              className={tapArea + ' text-ink-muted transition-colors duration-fast ease-out-drakon hover:text-ink-strong hover:underline'}
            >
              Coming soon
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">
            {product.name}
          </li>
        </ol>
      </nav>

      <section className={container + ' grid items-start gap-10 pb-20 sm:pb-24 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-20'}>
        <Gallery
          images={product.images}
          index={imageIndex}
          onIndex={setImageIndex}
          shareName={productPhotoName(product.slug)}
          badge={<ComingSoonBadge position="top-4 left-4" />}
        />

        <div className="flex flex-col gap-8 lg:pt-2">
          <div className="flex flex-col gap-2">
            <h1 className="text-heading-2 text-balance text-ink-strong sm:text-heading-1">
              <ProductName>{product.name}</ProductName>
            </h1>
            <span className="text-body text-ink-muted">{metaLine(product)}</span>
          </div>

          {product.summary && <p className="max-w-130 text-body-lg text-ink-muted">{product.summary}</p>}

          <InterestBox key={product.slug} product={product} />

          <ShareButtons title={`${product.name}, coming soon from DRAKON`} path={`/product/${product.slug}`} />
        </div>
      </section>

      <section id="details" aria-labelledby="details-title" className="scroll-mt-18 border-t border-line">
        <div className={container + ' grid gap-14 py-20 sm:py-24 lg:grid-cols-2 lg:gap-20'}>
          <div className="flex flex-col gap-10">
            <div className="flex max-w-130 flex-col gap-4">
              <h2 id="details-title" className="mb-2 text-heading-3 text-ink-strong sm:text-heading-2">
                About this piece
              </h2>
              {product.story.map((para) => (
                <p key={para} className="text-body text-ink-muted">
                  {para}
                </p>
              ))}
            </div>
            {product.details.length > 0 && (
              <dl className="grid content-start grid-cols-[minmax(96px,auto)_minmax(0,1fr)] gap-x-6 border-t border-line">
                {product.details.map((d) => (
                  <div key={d.term} className="col-span-2 grid grid-cols-subgrid border-b border-line py-4">
                    <dt className="text-label font-normal text-ink-subtle">{d.term}</dt>
                    <dd className="text-label font-normal text-ink">{d.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {turning && <HowItWorks />}
          </div>
          {turning ? <TurningCard {...turning} /> : <HowItWorks />}
        </div>
      </section>

      <ReviewSection product={product} />

      {more.length > 0 && (
        <section aria-labelledby="related-title" className="border-t border-line">
          <div className={container + ' flex flex-col gap-14 pt-20 pb-24 sm:pt-24 sm:pb-32'}>
            <h2 id="related-title" className="text-heading-3 text-ink-strong sm:text-heading-2">
              More coming soon
            </h2>
            <ProductGrid products={more} />
          </div>
        </section>
      )}
    </>
  )
}

// What happens after the heart, in three steps.
const steps = [
  { title: 'Tap the heart', text: 'It tells us you want this piece. You pay nothing.' },
  { title: 'We make a small first run', text: 'When enough people want it, we send it to be made.' },
  { title: 'It goes on sale here', text: 'Cash on Delivery across Bangladesh: you pay when it arrives.' },
]

function HowItWorks() {
  return (
    <div className="flex flex-col gap-6">
      <h3 className="text-title text-ink-strong">How it works</h3>
      <ol className="flex flex-col border-t border-line">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-5 border-b border-line py-4">
            <span aria-hidden="true" className="w-4 shrink-0 text-body font-medium text-ink-subtle tabular-nums">
              {i + 1}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-body font-medium text-ink-strong">{step.title}</span>
              <span className="text-caption text-ink-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
