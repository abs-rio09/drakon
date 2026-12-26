# The dream world (home page)

One night, walked by scrolling: four worlds, one for each suit. It comes after the products (`components/home/Opening.tsx`) and takes about three screens. The 3D is downloaded only when the visitor starts to scroll.

| File | What it does |
| --- | --- |
| `Walk.tsx` | The words, buttons and pictures; loads the 3D when the page is scrolled |
| `worlds.ts` | The four worlds and their lines of text |
| `walk.ts` | Scroll position to "place" (1 to 4, the worlds); how long the walk is (`worldScreens`) |
| `quality.ts` | Which version a device gets; lowers sharpness when slow, shows the videos when hopeless |
| `nights.ts` | Night 1 to 30, Bangladesh time |
| `progress.ts` | Embers found, kept in the browser only |
| `scene/engine.ts` | Camera, cards, lights, drawing loop |
| `scene/historical.ts`, `present.ts`, `tech.ts`, `dream.ts` | One file for each world |
| `scene/carvings/` | The drawings in the terracotta frames, one file for each subject (Boishakh, river, animals, plants, winter, village, monuments, kantha patterns) |
| `scene/framePlan.ts` | Which drawing hangs in which frame: no design twice in the river hall |
| `scene/frames.ts` | Cuts the drawings into the clay |
| `scene/dreamItems.ts` | What appears on each of the 30 nights |
| `scene/pieces.ts` | The live products as playing cards: the giant cards between the worlds (first three products) and the circle under the dragon (up to eight). Tap one to open its page |
| `scene/dragon.ts` | The dragon of light |

The products come from the API (`pieces` in `startNight()`), painted from their first photo and name. With fewer than three, the faces of our own deck fill in. The pictures and videos in `public/dream/` do not show products: call `startNight()` with `pieces: []` when you take them again. Visitors without the 3D see the products as small photos under "See the pieces".

## Change or add a carving

Each carving is a few lines with the small set of tools in `scene/carvings/pen.ts` (raised shapes, cut lines, leaves). Add one to a subject file and it takes part in the plan by itself; there is room for 195, and the 170 frames of the hall need at least 170 (`frames.test.ts`). It is code, not pictures: 25 KB to download, sharp on every screen.

## Look at one version

`/?dream=full`, `/?dream=light`, `/?dream=still`

## Files in `public/dream/`

- `card-*.webp`: 512 x 720, cut straight from our own product photos (`card-ace` is our own drawing).
- `dragon.bin`: 6,500 points picked from the card back. Four signed bytes each: x, y, depth, brightness.
- `world-*.webm`: ten-second loops of the same views for the light version (no sound, VP9, 960 x 600 and 480 x 960). `film()` in `scene/engine.ts` draws them frame by frame with the pointer going round once, so the last frame meets the first; ffmpeg blends the last 20 frames into the first 20. Take them again after changing a world.
- `world-*.webp`: pictures of the scene for visitors without 3D. After changing a world, take them again: open the dev site, call `startNight()` with a canvas of 1600 x 1000 (wide) or 780 x 1560 (tall), then `still(place, 4)` at places 1, 2, 3 and 4.1 (nights 1, 15 and 30 for the last), and save the canvas.
