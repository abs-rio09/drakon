# Button

Buttons start an action: `dk-btn` plus one variant class. Labels are sentence case and start with a verb.

- **Primary** (`dk-btn--primary`): `accent` fill, `on-accent` text, weight 600. One per screen, for the thing the page is for: "Add to cart", "Place order", "Shop the drop".
- **Secondary** (`dk-btn--secondary`): a `line-strong` outline with `ink-strong` text. The second choice: "See the archive", "Track order".
- **Ghost** (`dk-btn--ghost`): text only, underlined on hover. Cancel, Back and low-stakes actions.
- **Icon** (`dk-btn--icon`): a round 44px button for search, cart and menu. It always needs an `aria-label`.
- **Sizes:** default is 44px tall (14px label). `dk-btn--lg` is 52px (16px label) for the hero and the product page. `dk-btn--block` fills its container in forms and panels.

What you provide: a `<button>` (or an `<a>` for navigation), the label, and an optional 16px icon before it.

**Depth (2026-12-24):** in the shop every filled or outlined button is a tile with a visible lower edge, lit from the upper left. Pointer over it: it leans up to 6 degrees and a soft light follows the pointer. Pressed: it sinks until the edge is gone. Checkout, cart, account and tracking pages have the press only. Disabled buttons and the admin are flat. Code: `web/src/depth.css`.

**Do:**
- Use a verb first: "Add to cart", not "Cart".
- Show the loading state as disabled with the same label.

**Don't:**
- Put two primary buttons on one screen.
- Append arrows to the label, use gradients, or white text on orange.

Hand-written from `src/components/home/Hero.tsx` and `FeaturedProducts.tsx`, with the gradient replaced by a flat `accent` fill; refreshed for the Ember Gallery direction.
