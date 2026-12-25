import { useState, ViewTransition } from 'react'

// A product photo in a rounded frame. The empty frame shows the `field`
// colour until the image loads, then the image fades in once. A photo the
// browser already showed (same file) appears at once, without a new fade:
// that keeps the photo still when it moves from a card to its page.
const shownPhotos = new Set<string>() // absolute URLs (img.currentSrc)
const absolute = (src: string) => new URL(src, window.location.href).href

type ProductPhotoProps = {
  src: string
  alt: string
  // Tailwind aspect class: square for products, 4:3 for the archive.
  aspect?: string
  soldOut?: boolean
  zoomOnHover?: boolean
  eager?: boolean
  // The main photo of the page (its biggest image): load it before anything else.
  priority?: boolean
  // The small square crop (t-*.webp, 240px). With it the browser may pick
  // the small file for small cards; on sharp phone screens it takes src.
  thumb?: string
  // How wide the photo shows, for the browser's choice (the sizes attribute).
  sizes?: string
  // Tailwind radius class; photos use 2xl, small thumbnails lg.
  rounded?: string
  className?: string
  // productPhotoName(slug) (photoName.ts): this photo flies between the card and the page.
  shareName?: string
  // A second photo that fades in over the first while the pointer is on
  // the card (needs a `group` parent). Cards pass the product's 2nd photo.
  hover?: { src: string; thumb?: string }
}

export function ProductPhoto({
  src,
  alt,
  aspect = 'aspect-square',
  soldOut = false,
  zoomOnHover = true,
  eager = false,
  priority = false,
  thumb,
  sizes = '(min-width: 1024px) 25vw, 50vw',
  rounded = 'rounded-2xl',
  className = '',
  shareName,
  hover,
}: ProductPhotoProps) {
  // The page's main photo shows as soon as it arrives, without the fade: a
  // fade there only makes the page feel (and measure) slower.
  const [loaded, setLoaded] = useState(() => priority || (src !== '' && shownPhotos.has(absolute(src))))
  const photo = (
    <span className={`relative block overflow-hidden bg-field ${rounded} ${aspect} ${className}`}>
      <img
        src={src}
        srcSet={thumb && thumb !== src ? `${thumb} 240w, ${src} 1000w` : undefined}
        sizes={thumb && thumb !== src ? sizes : undefined}
        alt={alt}
        loading={eager || priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onLoad={(e) => {
          shownPhotos.add(e.currentTarget.currentSrc)
          setLoaded(true)
        }}
        className={
          'size-full object-cover transition-[opacity,scale] duration-slow ease-out-drakon motion-reduce:duration-fast ' +
          (zoomOnHover ? 'motion-safe:group-hover:scale-[1.03] ' : '') +
          (soldOut ? 'grayscale ' : '') +
          (!loaded ? 'opacity-0' : soldOut ? 'opacity-60' : '')
        }
      />
      {hover && (
        // Only opacity changes, so it stays a calm fade with reduced motion too.
        <img
          src={hover.src}
          srcSet={hover.thumb && hover.thumb !== hover.src ? `${hover.thumb} 240w, ${hover.src} 1000w` : undefined}
          sizes={hover.thumb && hover.thumb !== hover.src ? sizes : undefined}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className={
            // Phones have no hover: display none there, so they never download it.
            'absolute inset-0 hidden size-full object-cover opacity-0 pointer-fine:block transition-[opacity,scale] duration-slow ease-out-drakon group-hover:opacity-100 motion-reduce:duration-fast ' +
            (zoomOnHover ? 'motion-safe:group-hover:scale-[1.03]' : '')
          }
        />
      )}
    </span>
  )
  if (!shareName) return photo
  return (
    <ViewTransition name={shareName} share="photo-fly" default="none">
      {photo}
    </ViewTransition>
  )
}
