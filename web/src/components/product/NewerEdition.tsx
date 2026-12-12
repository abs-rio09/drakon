import { Link } from 'react-router'
import { getProduct } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { textLink } from '../ui/styles'

// The newer edition of an archived run (the admin's "newer edition" field),
// linked only while it is on sale: "See Ember Night Hoodie · Edition 02, on
// sale now". It loads that product by its address, with the same cache key
// as its own page, so the tap opens at once. Nothing shows while it loads or
// if it cannot be found.
export function NewerEdition({ slug, className = '' }: { slug: string; className?: string }) {
  const next = useApi(`product:${slug}`, () => getProduct(slug))
  const product = next.data?.product
  if (!product || product.status !== 'ACTIVE') return null
  return (
    <Link to={`/product/${product.slug}`} className={textLink + ' self-start text-ink-strong ' + className}>
      See {product.name}, on sale now
    </Link>
  )
}
