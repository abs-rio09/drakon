import { useState } from 'react'
import { Link } from 'react-router'
import { InterestBox } from '../components/interest/InterestBox'
import { ShareButtons } from '../components/interest/ShareButtons'
import { ComingSoonBadge } from '../components/product/Badge'
import { ProductGrid } from '../components/product/ProductCard'
import { productPhotoName } from '../components/product/photoName'
import { TurningCard } from '../components/product/TurningCard'
import { ProductPhoto } from '../components/product/ProductPhoto'
import { ReviewSection } from '../components/review/ReviewSection'
import { PageMeta } from '../components/ui/PageMeta'
import { container, tapArea } from '../components/ui/styles'
import { metaLine } from '../lib/catalog'
import { shortDescription } from '../lib/text'
import type { Product } from '../lib/types'

// Pieces with a card to turn over by hand, above the photos.
const turningCards: Record<string, { front: string; back: string; name: string }> = {
  'dragon-flame-playcard-deck': { front: '/dream/card-king.webp', back: '/dream/card-back.webp', name: 'the king of spades' },
}

// /product/:slug for a COMING_SOON demo: the photos, the story and the
// "I'm interested" heart in place of Add to cart. No price and no count
// (only the owner sees how many, in admin). Nothing can be bought here;
// the server refuses it too.
export function ComingSoonProduct({ product, related }: { product: Product; related: Product[] }) {
  const [imageIndex, setImageIndex] = useState(0)
  const image = product.images[imageIndex] ?? product.images[0]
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
        <div className="flex flex-col gap-3">
          {turning && <TurningCard {...turning} />}
          <div className="relative">
            {image ? (
              <ProductPhoto
                key={image.src}
                src={image.src}
                alt={image.alt}
                zoomOnHover={false}
                priority
                shareName={productPhotoName(product.slug)}
              />
            ) : (
              <span className="block aspect-square rounded-2xl bg-field" />
            )}
            <ComingSoonBadge position="top-4 left-4" />
          </div>
          {product.images.length > 1 && (
            <div role="group" aria-label="Product photos" className={'grid gap-2 sm:gap-3 ' + (product.images.length > 4 ? 'grid-cols-5' : 'grid-cols-4')}>
              {product.images.map((img, i) => (
                <button
                  key={img.src}
                  type="button"
                  aria-label={`Show photo: ${img.name}`}
                  aria-pressed={i === imageIndex}
                  onClick={() => setImageIndex(i)}
                  className={
                    'aspect-square overflow-hidden rounded-xl border bg-field transition-[border-color,opacity] duration-fast ease-out-drakon hover:opacity-100 ' +
                    (i === imageIndex ? 'border-ink-strong opacity-100' : 'border-line opacity-60')
                  }
                >
                  <img src={img.thumb} alt="" width={240} height={240} decoding="async" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-8 lg:pt-2">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <h1 className="text-heading-2 text-ink-strong sm:text-heading-1">{product.name}</h1>
              <span className="text-body text-ink-muted">{metaLine(product)}</span>
            </div>
            <div className="border-t border-line pt-4">
              <span className="text-figure text-ink-muted">Coming soon, not on sale yet</span>
            </div>
          </div>

          {product.summary && <p className="max-w-130 text-body-lg text-ink-muted">{product.summary}</p>}

          <InterestBox key={product.slug} product={product} />

          <ShareButtons title={`${product.name}, coming soon from DRAKON`} path={`/product/${product.slug}`} />

          <ul className="flex flex-col border-t border-line">
            <li className="flex flex-col border-b border-line py-4">
              <span className="text-body font-medium text-ink-strong">How it works</span>
              <span className="text-caption text-ink-subtle">
                When enough people are interested, we make a small first run. It then goes on sale here with Cash on
                Delivery across Bangladesh.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {(product.story.length > 0 || product.details.length > 0) && (
        <section id="details" aria-labelledby="details-title" className="scroll-mt-18 border-t border-line">
          <div className={container + ' grid gap-10 py-20 sm:py-24 lg:grid-cols-2 lg:gap-20'}>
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
          </div>
        </section>
      )}

      <ReviewSection product={product} />

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="border-t border-line">
          <div className={container + ' flex flex-col gap-14 pt-20 pb-24 sm:pt-24 sm:pb-32'}>
            <h2 id="related-title" className="text-heading-3 text-ink-strong sm:text-heading-2">
              More from DRAKON
            </h2>
            <ProductGrid products={related} />
          </div>
        </section>
      )}
    </>
  )
}
