---
name: drakon-motion
description: DRAKON motion rules (durations, easing, which properties may move, reduced motion, page and shared-image view transitions, sheets, stagger). Use when adding or changing any animation, transition, hover/press effect, loading state, sheet or page change in web/.
paths:
  - web/src/**/*.tsx
  - web/src/**/*.ts
  - web/src/index.css
---

# Motion in DRAKON

Calm, fast, soft. Better animation, not more. If unsure, leave it still.

These rules are for the page: text, buttons, sheets, lists. Two exceptions have their own section: "Soft motion" (he asked for it 2026-12-24: the site must never look flat) and the dream world. The 3D night on the home page has its own section below, "The dream world" (he approved it 2026-12-24).

## Tokens (web/src/index.css, `@theme`)
| Use | Class | Value |
|---|---|---|
| Press, hover, colour/border fades | `duration-fast` | `--duration-fast` 150 ms |
| Small UI: menus, chips, cart pop, check state | `duration-base` | `--duration-base` 250 ms |
| Page change, sheets, image fly, image fade-in, hero | `duration-slow` | `--duration-slow` 400 ms |
| Entering | `ease-out-drakon` | `cubic-bezier(.2,.7,.2,1)` |
| Leaving | `ease-in-drakon` | `cubic-bezier(.4,0,1,1)` |

- Never over 500 ms, except the classes of "Soft motion". No bounce, no elastic, no springs, nothing that loops (no `animate-pulse`, no shimmer). Only the 3D scene, `slow.css` and `stageDust.ts` may loop.
- Components use the classes above or `var(--duration-*)` / `var(--ease-*-drakon)` in CSS. Never `duration-300`, `ease-[cubic-bezier(...)]` or ms numbers in components.
- Keyframe animations live in `@theme` as `--animate-*` and use the tokens.

## What may move
- Only `transform` and `opacity` (plus `backdrop-filter`/`filter: blur` for the glass header). Colour and border fades are fine at `duration-fast`.
- Never animate `width`, `height`, `top`, `left`, `margin`, `padding` or `grid-template-rows`: they relayout every frame and stutter.
- Nothing may shift the layout: reserve space (fixed heights, aspect boxes, skeletons in the real shape).
- 3D buttons (`.btn-3d` in `web/src/depth.css`) also move their own short edge with `box-shadow`. That is the only shadow that may animate, and only on buttons.
- Press: inside `[data-depth]` a button sinks into its edge; in the admin it is still `active:scale-[.97]` with `transition-transform duration-fast` (already in `button()` in `components/ui/styles.ts`).
- Ember (`accent`) only for the logo and the one main action per screen. Motion never adds orange. (The stage of the ring may be orange when the product's own photo is: that light belongs to the photo. Keep it dim, the button stays the brightest orange.)

## Reduced motion (required for every animation)
- Prefix movement with `motion-safe:` or add a `@media (prefers-reduced-motion: reduce)` rule. Reduced = a short fade (`duration-fast`) or nothing.
- View transitions: the reduced-motion block in `index.css` turns them into a plain fade or instant change. Keep it working.

## Page changes and the shared photo
- React 19.3 `<ViewTransition>` (from `react`) + the router: `BrowserRouter` wraps every navigation in `startTransition`, so a keyed `<ViewTransition>` around the page in `RootLayout` animates route changes. Do not use react-router's `viewTransition` prop (framework/data mode only).
- Browsers without the View Transitions API change page instantly. Never polyfill.
- Shared element: `<ProductPhoto shareName={productPhotoName(slug)}>` (`components/product/photoName.ts`) on both sides; it wraps a named `<ViewTransition share="photo-fly">`. A name must be on the page **once** (ProductCard and the product page's main photo only).
- The receiving side must render the named element in the same commit. The card passes its photo in the link state (`ProductLinkState`) and the product page's skeleton shows it at once; keep that pattern for any new shared element. Never block navigation to make it fly.
- React does not animate: the browser Back/Forward buttons (popstate is finished synchronously for scroll restoration, so the change is instant) and shared elements that are off screen. Both are correct; do not work around them.
- Scroll changes that must be in the "new page" picture run in `useLayoutEffect` (see `ScrollManager`).

## Sheets (phone menu): `components/ui/Sheet.tsx`
- Enter: `translate` from the edge + backdrop `opacity`, `duration-slow ease-out-drakon`. Leave: `duration-base ease-in-drakon`.
- Dim backdrop (`bg-scrim`), Esc and tap outside close, focus moves in, Tab is trapped, focus returns to the button that opened it, page scroll is locked while open. Native `<dialog>` + `showModal()` with Tailwind `starting:` and `transition-discrete`; reuse it instead of building another overlay.

## Lists
- Stagger only on the first load of a list (shop grid, archive): at most the first 6 items, `--stagger-step` (40 ms) apart, `animate-rise`. Use `useStagger(state.status)` from `components/ui/stagger.ts`; it already skips cached lists, filter changes and reduced motion. Never on scroll (for that: `reveal`).

## Depth: 3D buttons and tilting cards (`web/src/depth.css`, `web/src/lib/tilt.ts`)
- `button()` always adds `btn-3d`, but the depth shows only inside `[data-depth="full"]` (tilt + press) or `[data-depth="press"]` (press only: checkout, cart, account, tracking). The admin has no `data-depth`, so it stays flat.
- `data-tilt="<degrees>"` on an element makes it lean toward the pointer. One listener (`useTilt` in `RootLayout`) sets `--tilt-x`, `--tilt-y`, `--light-x`, `--light-y`; CSS does the rest. Never add a pointer listener per card.
- Buttons tilt at most 6 degrees, cards 8. Text must stay readable and inside the tap area.

## Soft motion (`web/src/slow.css`, `web/src/lib/slow.ts`)
Only on shop pages (`data-depth="full"`), never in checkout, cart, account, tracking or admin. He found 1.2 s too slow (2026-12-24: "first, smooth, elegant, interactive"). So: anything that answers the visitor or shows content takes at most about 0.7 s with `--ease-slow`; only decoration that never makes anyone wait may be a slow loop (4 s and longer).
- `<li ref={reveal} style={{ '--turn-in': i }}>`: comes up out of the depth, once, when it is scrolled into view. For section headers, cards and tiles; not for text a visitor waits for.
- `<SlowWords text="..." />`: a headline that turns up word by word. Headlines only.
- `slow-float`: product photos hang in the air (a few pixels). The heart and the text under them stay still, so they are easy to tap.
- `Showcase` (`components/home/`): the ring of Coming soon photos, the first thing on the front page (`Opening`). It turns in once when it appears. On wide screens the pieces stand further apart (`spreadOf`). The script writes to the slides directly and its loop stops when nothing moves. From three products on it shows one photo each; before that, several photos of each.
- The stage of the ring follows the piece in the middle (he asked 2026-12-26). `Stage`: air in the colours of its photo (`lib/photoColours.ts`), small lights on a canvas (`stageDust.ts`; stops off screen, in a hidden tab, with reduced motion). `Piece`: a slow loop and a photo change for each kind of product (`piece-*` in `slow.css`; the kind comes from `lib/productLook.ts`). The other photos show once, 3.4 s each, then it rests; it waits while the visitor points at it, and never runs with reduced motion or a data saver.
- `SlowSky`: two soft lights and dust behind the page. No orange in it.
- `glideTo(top)`: smooth travel (1.2 s) after a tap. A wheel, touch or key must always end it.

## The dream world (`web/src/dream/`, home page only)
- Slow, endless movement (water, rain, floating islands, the dragon) is allowed inside the canvas only. It must stop when the walk is off screen or the tab is hidden.
- The scroll belongs to the visitor: the camera follows the page, the page never waits for the camera. Never cancel a wheel or touch event.
- Three versions (`quality.ts`): `full` (live 3D), `light` (a slow-motion video of each world over its picture), `still` (reduced motion: pictures that only fade). Everything a visitor can read, tap or find must work in all three.
- Each world has its own light inside the canvas. Page text and buttons stay bone, steel and ember.
- Free everything in `dispose()` when the page closes. No shadow maps, no post-processing, at most 3 moving lights near the camera.

## Check before you commit
1. `cd web && npm run build && npm run lint && npm test`.
2. Playwright at 390 and 1440: accessibility snapshot, console has no errors, and nothing shifts (compare element boxes before/after).
3. Emulate `prefers-reduced-motion: reduce` and check the change is a fade or instant.
4. No new npm package (`three` is allowed, only in `web/src/dream/scene/`, which is downloaded when the visitor scrolls). If something truly needs one (springs, gestures), stop and add it to `docs/open-questions.md` with the reason.
