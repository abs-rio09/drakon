import { Link } from 'react-router'
import { Showcase } from '../components/home/Showcase'
import { slidesOf } from '../components/home/showcaseMath'
import { ProductGrid } from '../components/product/ProductCard'
import { Loaded, ProductGridSkeleton } from '../components/ui/LoadState'
import { PageMeta } from '../components/ui/PageMeta'
import { SectionHeader } from '../components/ui/SectionHeader'
import { container, textLink } from '../components/ui/styles'
import { getComingSoon } from '../lib/api'
import type { Product } from '../lib/types'
import { useApi } from '../lib/useApi'

const intro =
  'Pieces we want to make next. Tap the heart on the ones you love: when enough people want one, we make a small first run.'

// /coming-soon — every demo people can sign up for.
export default function ComingSoon() {
  const state = useApi('coming-soon', getComingSoon)
  return (
    <div className="flex flex-col">
      <PageMeta
        title="Coming soon: Drakon"
        description="Coming soon from DRAKON: playcards, toys and keyrings we make only when enough people want them. Tap the heart."
      />
      <section className={container + ' flex flex-col gap-5 pt-16 pb-12 sm:pt-24'}>
        <h1 className="text-heading-1 text-ink-strong sm:text-display-md">Coming soon</h1>
        <p className="max-w-text text-body-lg text-ink-muted">{intro}</p>
      </section>
      <section aria-label="Coming soon products" className={container + ' pb-20 sm:pb-32'}>
        <Loaded state={state} loading={<ProductGridSkeleton />}>
          {(products) =>
            products.length > 0 ? (
              <ProductGrid products={products} />
            ) : (
              <p className="text-body text-ink-muted">
                Nothing new to show right now.{' '}
                <Link to="/shop" className={textLink}>
                  See what is on sale
                </Link>
              </p>
            )
          }
        </Loaded>
      </section>
    </div>
  )
}

// The home page section. Left out when there is no demo.
export function ComingSoonSection({ className }: { className: string }) {
  const state = useApi('coming-soon', getComingSoon)
  const products: Product[] = state.data ?? []
  if (state.status === 'ready' && products.length === 0) return null
  return (
    <section id="coming-soon" aria-labelledby="soon-title" className={className + ' scroll-mt-18'}>
      <div className={container + ' flex flex-col gap-8 overflow-x-clip'}>
        <SectionHeader
          id="soon-title"
          title="Coming soon"
          intro={intro}
          action={
            <Link to="/coming-soon" className={textLink + ' text-label text-ink-muted'}>
              See all
            </Link>
          }
        />
        <Loaded state={state} loading={<ProductGridSkeleton />}>
          {(items) => (slidesOf(items).length >= 3 ? <Showcase products={items} /> : <ProductGrid products={items.slice(0, 8)} />)}
        </Loaded>
      </div>
    </section>
  )
}
