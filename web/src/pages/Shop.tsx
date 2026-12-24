import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ProductGrid } from '../components/product/ProductCard'
import { ChipLink } from '../components/ui/Chip'
import { Loaded, ProductGridSkeleton } from '../components/ui/LoadState'
import { useStagger } from '../components/ui/stagger'
import { PageIntro } from '../components/ui/PageIntro'
import { PageMeta } from '../components/ui/PageMeta'
import { button, container, textLink } from '../components/ui/styles'
import { ApiError, getCategories, getComingSoon, getProducts, getShopFirstPage, shopKey, shopPageSize } from '../lib/api'
import type { Product } from '../lib/types'
import { shopOpen } from '../lib/launch'
import { countOf } from '../lib/text'
import { wordsFromSlug } from '../lib/search'
import { useApi } from '../lib/useApi'
import NotFound from './NotFound'

// One load of the shop (the API's largest page). "Show more" adds the next.

// /shop shows everything on sale; /shop/:category shows one collection.
export default function Shop() {
  const { category: categorySlug } = useParams()
  const cats = useApi('categories', getCategories)
  const products = useApi(shopKey(categorySlug), () => getShopFirstPage(categorySlug))
  // Coming soon pieces of this collection (or all of them on /shop) are
  // shown first, with the heart: in the launch stage they are what the
  // collection is (he decided 2026-12-14). Same cache as the home page.
  const soon = useApi('coming-soon', getComingSoon)
  const soonHere = (soon.data ?? []).filter((p) => !categorySlug || p.categorySlug === categorySlug)

  const others = (soon.data ?? []).filter((p) => p.categorySlug !== categorySlug).slice(0, 4)

  const item = useStagger(products.status)
  const categories = cats.data ?? []
  const category = categorySlug ? categories.find((c) => c.slug === categorySlug) : undefined

  // A collection name in the URL that does not exist
  if (categorySlug && cats.status === 'ready' && !category) return <NotFound searchFor={wordsFromSlug(categorySlug)} />

  const title = category ? category.name : categorySlug ? '' : 'All products'

  return (
    <div className={container + ' flex flex-col gap-10 py-16 sm:py-20'}>
      <PageMeta
        title={title ? `${title}: Drakon` : 'Drakon'}
        description={
          category
            ? `${category.name} from DRAKON: limited runs, made once and never restocked. Cash on Delivery across Bangladesh.`
            : 'Every DRAKON piece on sale now: limited playcards, sports toys, tech toys and clothes. Cash on Delivery across Bangladesh.'
        }
      />
      <PageIntro title={title || 'Collection'}>
        <p>
          {!shopOpen
            ? 'Nothing is on sale yet. Tap the heart on the pieces you want us to make.'
            : category
            ? `Every piece in ${category.name}: coming soon and on sale now.`
            : 'Everything coming soon and on sale now. Limited runs never come back once they sell out.'}
        </p>
      </PageIntro>

      {/* py-1 leaves room for the focus outline inside the scrolling row */}
      <nav aria-label="Collections" className="-mx-4 -my-1 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1">
        <ul className="flex gap-2">
          <li>
            <ChipLink to="/shop" current={!categorySlug}>
              All
            </ChipLink>
          </li>
          {categories.map((c) => (
            <li key={c.slug}>
              <ChipLink to={`/shop/${c.slug}`} current={c.slug === categorySlug}>
                {c.name}
              </ChipLink>
            </li>
          ))}
        </ul>
      </nav>

      {soonHere.length > 0 && (
        <section aria-labelledby="shop-soon-title" className="flex flex-col gap-6">
          <h2 id="shop-soon-title" className="text-heading-3 text-ink-strong">
            Coming soon
          </h2>
          <ProductGrid products={soonHere} />
        </section>
      )}

      <Loaded
        state={products}
        loading={
          // The "N pieces" line's place too, so the grid does not move down
          // when the products arrive.
          <>
            <span aria-hidden="true" className="flex h-4.5 items-center">
              <span className="block h-3 w-16 rounded bg-field" />
            </span>
            <ProductGridSkeleton count={8} />
          </>
        }
      >
        {({ products: items, total }) =>
          // Only coming-soon pieces here: no "0 pieces" and no empty message.
          items.length === 0 && soonHere.length > 0 ? null : (
          <>
            {soonHere.length > 0 && <h2 className="text-heading-3 text-ink-strong">On sale now</h2>}
            {total > 0 && (
              <p className="text-caption text-ink-subtle tabular-nums" aria-live="polite">
                {countOf(total, 'piece')}
              </p>
            )}

            {soonHere.length === 0 && <h2 className="sr-only">Products</h2>}
            {items.length > 0 ? (
              // key: another collection starts again from its first page
              <MoreProducts key={categorySlug ?? 'all'} first={items} total={total} category={categorySlug} item={item} />
            ) : (
              <div className="flex flex-col gap-12">
                <div className="flex flex-col gap-4">
                  <p className="text-body-lg text-ink">
                    {shopOpen ? 'Nothing in this collection is on sale right now.' : 'The first piece of this collection is still on the drawing board.'}
                  </p>
                  {shopOpen && (
                    <Link to="/sold-out" className={textLink + ' self-start text-label text-ink-muted'}>
                      See what sold out
                    </Link>
                  )}
                </div>
                {others.length > 0 && (
                  <section aria-labelledby="others-title" className="flex flex-col gap-6">
                    <h2 id="others-title" className="text-heading-3 text-ink-strong">
                      Coming soon in other collections
                    </h2>
                    <ProductGrid products={others} />
                  </section>
                )}
              </div>
            )}
          </>
          )
        }
      </Loaded>
    </div>
  )
}

// The first page, then every page "Show more" fetched.
function MoreProducts({
  first,
  total,
  category,
  item,
}: {
  first: Product[]
  total: number
  category?: string
  item: ReturnType<typeof useStagger>
}) {
  const [extra, setExtra] = useState<Product[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const shown = first.concat(extra)

  async function showMore() {
    setBusy(true)
    setError('')
    try {
      const page = await getProducts({ category, limit: shopPageSize, offset: shown.length })
      setExtra((now) => now.concat(page.products))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ProductGrid products={shown} item={item} />
      {shown.length < total && (
        <div className="flex flex-col items-center gap-3">
          <p className="text-caption text-ink-subtle tabular-nums">
            Showing {shown.length} of {total}
          </p>
          <button type="button" disabled={busy} onClick={showMore} className={button('secondary', 'md')}>
            {busy ? 'Loading…' : 'Show more'}
          </button>
          {error && (
            <p role="alert" className="text-label font-normal text-danger-text">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  )
}
