import type { Product } from '../../lib/types'
import { HeartButton } from './HeartButton'
import { useInterest } from './useInterest'

// The heart on a coming-soon product card: one tap says "I'm interested",
// another takes it back. Only this browser counts (no name, email or phone);
// the product page still offers the optional details.
export function InterestButton({ product }: { product: Product }) {
  const { liked, sending, error, like, unlike } = useInterest(product.slug)

  // relative z-10: above the card's invisible link box, so the tap toggles
  // the heart instead of opening the product page.
  return (
    <div className="relative z-10 flex flex-col gap-2">
      <HeartButton liked={liked} sending={sending} onToggle={() => (liked ? unlike() : like())} name={product.name} />
      {error && (
        <p role="alert" className="text-caption text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
