// Search engines and link previews (WhatsApp, Messenger, Google).
// DRAKON is a website-only business (no Facebook or Instagram page), so the
// site must be found and shared on its own:
// - /product/<slug>: the same index.html, but with the product's own title,
//   description and photo in <head>. WhatsApp and Google do not run our
//   React code, so without this every shared link would say just "DRAKON".
// - /sitemap.xml: every page Google should know, built from the API.
// - /robots.txt: points to the sitemap on whatever address the site has.
// Everything uses the address of the request, so a real domain later needs
// no code change.

export interface ProductMeta {
  slug: string
  name: string
  kind: string
  summary: string
  status: string
  images: { src: string; alt: string }[]
  variants: { pricePaisa: number }[]
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// ৳1,490 from 149000 paisa (whole taka; the shop never prices in poisha).
export function taka(paisa: number): string {
  return '৳' + Math.round(paisa / 100).toLocaleString('en-US')
}

export function productDescription(p: ProductMeta): string {
  const prices = p.variants.map((v) => v.pricePaisa).filter((n) => n > 0)
  const from = prices.length > 0 ? Math.min(...prices) : 0
  const lead =
    p.status === 'COMING_SOON'
      ? `Coming soon from DRAKON. Tap the heart if you want one: we make it when enough people want it.`
      : `${p.kind} from DRAKON. Cash on Delivery across Bangladesh.`
  // A coming-soon demo shows no price (decided 2026-12-14).
  const price = from > 0 && p.status !== 'COMING_SOON' ? ` From ${taka(from)}.` : ''
  const text = `${p.summary ? p.summary.trim() + ' ' : ''}${lead}${price}`
  return text.length > 300 ? text.slice(0, 297) + '…' : text
}

// withProductMeta puts the product's title, description and Open Graph /
// Twitter tags into index.html. No canonical link here: the page adds its
// own (PageMeta), and two would disagree. The old <title> and description
// are replaced, not repeated.
export function withProductMeta(html: string, p: ProductMeta, origin: string): string {
  const url = `${origin}/product/${encodeURIComponent(p.slug)}`
  const title = `${p.name}${p.status === 'COMING_SOON' ? ' (coming soon)' : ''} | DRAKON`
  const description = productDescription(p)
  const image = p.images[0] ? new URL(p.images[0].src, origin).toString() : ''
  const tags = [
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:site_name" content="DRAKON" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : '',
    image && p.images[0].alt ? `<meta property="og:image:alt" content="${escapeHtml(p.images[0].alt)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    // The first photo is the biggest thing on the page: start it now, at the
    // same time as the scripts, instead of after the product data arrives.
    p.images[0] ? `<link rel="preload" as="image" href="${escapeHtml(p.images[0].src)}" fetchpriority="high" />` : '',
  ]
    .filter(Boolean)
    .join('\n    ')
  // The new text is given as a function: in a plain string, replace() would
  // read "$&" or "$'" in a product's words as a command.
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, '')
    .replace('</head>', () => `    ${tags}\n  </head>`)
}

export interface SitemapProduct {
  slug: string
}

export interface SitemapCategory {
  slug: string
}

// The pages a visitor can open without a login. Cart, checkout, track and
// order pages are left out on purpose: they show nothing to a search engine.
const staticPaths = ['/', '/shop', '/sold-out', '/about', '/contact', '/policies/returns', '/policies/terms', '/policies/privacy']

export function sitemapXml(origin: string, products: SitemapProduct[], categories: SitemapCategory[]): string {
  const paths = [
    ...staticPaths,
    ...categories.map((c) => `/shop/${encodeURIComponent(c.slug)}`),
    ...products.map((p) => `/product/${encodeURIComponent(p.slug)}`),
  ]
  const unique = [...new Set(paths)]
  const urls = unique.map((path) => `  <url><loc>${escapeHtml(origin + path)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
}

export function robotsTxt(origin: string): string {
  return [
    '# DRAKON: search engines may read the shop, not the admin or the API.',
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /cart',
    'Disallow: /checkout',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
}
