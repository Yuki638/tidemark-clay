# Tidemark Clay Studio: case study

**Live:** https://yuki638.github.io/tidemark-clay/
**Code:** https://github.com/Yuki638/tidemark-clay

**In one line:** a pottery studio website where you throw, glaze and fire your own pot in the browser, keep it as a signed specimen card, and then book a real class to make it for real.

A Yuki Works concept. Tidemark Clay Studio, Saltmere, is fictional: its address, classes, prices and open slots are sample data and are labelled as such on the page. It is not client work, and there are no users, bookings or results to report.

![Cover: the hero, with wet clay on the wheel beside the headline](cover.jpg)

## The problem it solves for a studio owner

A small ceramics studio sells mostly through taster classes. The people who might book are usually on a phone, late in the evening, unsure whether they would enjoy it or be any good. A typical studio site gives them a list of classes and a third-party booking widget. Nothing about it feels like clay.

Tidemark gives that visitor two minutes on a wheel first. They centre and pull a pot, dip it in one of the studio's glazes, fire it and get a card of the pot they made. The booking form sits directly below, already carrying that card: "pin my thrown pot card to my wheel". The demo shows the studio's craft and glazes, and it leaves the visitor with something of their own, which is a reason to come in. For the owner, the booking side covers the everyday job: class types, a calendar of open slots, seats left, a confirmation and a calendar file.

## What was built

1. **Throw.** A three.js potter's wheel. Drag on the spinning clay (touch on a phone, arrow keys on a keyboard) to pull the wall in or out. The clay conserves volume, so squeezing it makes it rise. Wet slip has a clear-coat sheen and the throwing rings catch the light. Four starting shapes (cup, bowl, vase, bottle) ease the clay into form.
2. **Glaze.** Four procedural glazes: sea-glass celadon, hare's-fur tenmoku, carbon-trap shino and moonlight jun. Drag the *tidemark* handle to set how far the pot is dipped. Before firing the glaze looks chalky and pale, as raw glaze does.
3. **Fire.** The kiln climbs to cone 10 (1,285 °C), soaks and cools in ten seconds. There is a heat glow, embers, a live temperature curve and phase notes. The glaze melts, runs into drips at the dip line, pools in the rings and the foot, and celadon crazes as it cools.
4. **Keep.** The pot becomes a specimen card: the rendered pot, its real cross-section drawn from the profile with the tidemark and dimensions, clay, glaze, firing, date and signature. Save it as a PNG.
5. **Book.** Class cards (First Throw, Wheel Foundations, Glaze Lab, Pair Throw), a month calendar of open slots, start times with seats left, a guest stepper, a sticky summary, validation, and a confirmation with a booking reference, the card thumbnail and an RFC 5545 `.ics` file.

The studio's photographs (studio, kiln, test tiles, wheel) are AI-generated images of a place that does not exist.

## Three details worth a closer look

1. **Clay that behaves like clay.** The pot is one lathe mesh rebuilt every frame from a 64-point profile. A finger is a Gaussian brush on that profile. After every stroke the height is recomputed as volume over mean radius, so pushing in makes it taller and opening it out makes it squat. Smoothing and a slope limit keep the wall throwable. The throwing rings are not geometry: they are a height field turned into a bump in the fragment shader using screen-space derivatives.
2. **Glaze from the shape, not from a texture.** The glaze shader knows where it is on the pot: height, inside or outside, rim, and curvature. Glaze thickness comes from that: it pools where the profile is concave and in the rings, thins on the rim and edges, and runs into drips below the dip line. Each glaze maps thickness to colour its own way, from jade to deep green for celadon and from rust to black for tenmoku. Crazing, iron specks and carbon-trap spots use a Voronoi pattern wrapped around the pot so it has no seam. The raw and fired looks blend as the kiln matures the glaze.
3. **A heavy 3D hero that does not cost the booking page.** three.js, the WebGL context and the shaders are loaded only after the page is up, on the visitor's first move or after a short idle wait. Every shader compiles in parallel (`compileAsync` with `KHR_parallel_shader_compile`) instead of freezing the page, and the noise loops use a run-time bound so the Windows shader compiler does not unroll them. Lighthouse mobile on the live site, measured 10 December 2026: **Performance 100, Accessibility 100, Best Practices 100, SEO 100** (LCP 1.2 s, total blocking time 10 ms, CLS 0).

## Accessibility and motion

Everything on the wheel has a keyboard path: arrow keys shape, the glaze picker is a radio group with roving focus, and the tidemark is a slider with arrow keys. Stage changes are announced in a live region. With reduced motion turned on, the intro drawing is skipped, the wheel doesn't spin, the kiln takes three seconds, and scroll reveals and smooth scrolling are off. The layout was checked at 1440 px, 1600 px, 375 px and 390 px.

## Stack

Vite 8, TypeScript (no UI framework), three.js 0.187 (custom lathe `BufferGeometry`, `MeshPhysicalMaterial` patched with `onBeforeCompile`, PMREM room environment, shadows, `Points` and sprites for embers, glow and slip spray), Canvas 2D for the card, Fraunces and Instrument Sans (self-hosted through Fontsource), Vitest, GitHub Actions and GitHub Pages.

## Honest limitations

- On Windows, the first shader compile takes one to three seconds after the wheel starts. The page stays responsive during it, but "Warming the wheel…" shows for that long.
- The clay is a surface of revolution, so it can't collapse, go off-centre, or be trimmed or handled.
- The glazes are art-directed approximations of how those glazes look. They are not a glaze chemistry simulation.
- The booking is a front-end demo: nothing is sent or stored, the slots are generated from a seed, and the studio does not exist. The calendar file says so.
- The wheel needs WebGL. Without it, the page says so, and the studio pages and booking still work.

## Files in this folder

| File | What it shows |
| --- | --- |
| `cover.jpg` | Desktop, 1600×1000: the hero, with the clay on the wheel beside the pitch |
| `01-throw-desktop.jpg` | Desktop: shaping the clay, with the throwing panel and live dimensions |
| `02-kiln-desktop.jpg` | Desktop: the kiln at full heat |
| `03-card-desktop.jpg` | Desktop: the signed specimen card after firing |
| `04-phone-wheel.jpg` | Phone, 390 px: hero, throwing and glazing |
| `05-phone-kiln-book.jpg` | Phone, 390 px: fired pot, card and booking confirmation |
| `06-booking-desktop.jpg` | Desktop: choosing a class, date, time and guests |
| `loop.mp4`, `loop.jpg` | A 14-second loop: throw, glaze, fire and keep (H.264), with its poster frame |

All images and the video were captured from the live build in headless Chrome.

---

A Yuki Works concept. Fictional studio, made to show what the studio builds.
