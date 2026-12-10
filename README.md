# Tidemark Clay Studio

A Yuki Works concept: the website and booking app for a fictional ceramics studio, where you throw your own pot in the browser before you book a class.

**Live demo:** https://yuki638.github.io/tidemark-clay/

![Tidemark: a thrown pot on the wheel, beside the shaping panel](case/cover.jpg)

Case study: [case/CASE.md](case/CASE.md)

1. **Throw.** Drag on the wet clay (or touch it on a phone) to pull the wall in or out. The clay keeps its volume, so squeezing it makes it taller. Arrow keys work too, and there are four starting shapes.
2. **Glaze.** Pick celadon, tenmoku, shino or jun, then drag the tidemark to set how far the pot is dipped. The raw glaze is chalky, as it is before firing.
3. **Fire.** The kiln climbs to 1285 °C, soaks and cools. The glaze melts, drips, pools in the throwing rings and, for celadon, crazes as it cools.
4. **Keep.** Your pot becomes a specimen card with its section drawing, glaze and date. Sign it and save it as a PNG.
5. **Book.** Pick a class, a date and a time, and get a confirmation with an `.ics` calendar file.

Everything runs in the browser. Nothing is sent anywhere. The studio, its address, classes, prices and open slots are sample data for a business that does not exist.

## Develop

```bash
npm install
npm run dev     # http://localhost:5191
npm test        # clay volume, slots, booking refs and .ics output
npm run build
```

Stack: Vite, TypeScript (no framework), three.js with a custom lathe mesh and a patched `MeshPhysicalMaterial` shader, Canvas 2D for the card.

The studio photographs are AI-generated images of a place that does not exist.

A Yuki Works concept. See more at https://yuki638.github.io/yuki-works/
