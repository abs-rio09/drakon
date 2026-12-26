import { useState } from 'react'
import type { Motion } from '../../lib/productLook'
import type { ProductImage } from '../../lib/types'

// One piece in the ring. A photo with a dark backdrop has no frame: its edges
// melt into the air behind it, so the product itself seems to stand there. A
// photo on white keeps its frame.
//
// When the photo changes, the old one leaves and the new one arrives the way
// this kind of product moves (slow.css: piece-cards, piece-glow, ...).

type Props = {
  photo: ProductImage
  motion: Motion
  framed: boolean
  inMiddle: boolean
  full: boolean // the full photo, not only the small version
  first: boolean // the first photo of the page: before everything else
  onReady?: () => void
}

export function Piece({ photo, motion, framed, inMiddle, full, first, onReady }: Props) {
  // The photo before this one, while it leaves. n makes each change new, also
  // when the same photo comes back.
  const [faces, setFaces] = useState<{ now: ProductImage; before?: ProductImage; n: number }>({ now: photo, n: 0 })
  if (faces.now.src !== photo.src) setFaces({ now: photo, before: inMiddle ? faces.now : undefined, n: faces.n + 1 })

  const face = (p: ProductImage, className: string, key: number, leaving = false) => (
    <img
      key={key}
      src={full ? p.src : p.thumb || p.src}
      // The small version is behind it, so a slow photo is never a hole
      style={p.thumb ? { backgroundImage: `url("${p.thumb}")`, backgroundSize: 'cover' } : undefined}
      onLoad={leaving ? undefined : onReady}
      onError={leaving ? undefined : onReady}
      alt=""
      width={1000}
      height={1000}
      className={className}
      // All eager: lazy photos at the sides would pop in while the ring turns
      fetchPriority={first ? 'high' : 'low'}
      decoding="async"
      draggable={false}
    />
  )

  return (
    <span data-tilt={inMiddle ? '9' : undefined} className="piece-lean">
      <span className={`piece piece-${motion}` + (framed ? ' piece-framed' : '')} data-live={inMiddle ? '' : undefined}>
        {faces.before && inMiddle && face(faces.before, 'piece-out', faces.n - 1, true)}
        {face(faces.now, faces.n > 0 && inMiddle ? 'piece-in' : '', faces.n)}
        <i className="piece-shade" />
      </span>
    </span>
  )
}
