# References

Looked at before designing Tidemark. Ideas taken, never layouts or assets.

## 1. Ōmbia Studio: ombiastudio.com
Awwwards Site of the Day, 14 May 2021. Hand-built sculptural ceramics, Los Angeles.
- The home page is a scattered plate of black-and-white photos on warm grey, each captioned "Fig. 1", "Fig. 2". It reads like a museum specimen sheet, not a shop.
- Almost no colour in the interface, so the objects carry the page.
- Tiny uppercase type at the edges; the work fills the middle.
- **Take:** the "Fig." specimen-plate idea for the keepsake card and the studio photos. Quiet interface, loud object.

## 2. Oryzo AI by Lusion: oryzo.ai
Awwwards Site of the Month, April 2026. A satirical launch for a fictional cork coaster.
- Opens on a construction drawing (circles and Bézier handles) that becomes the photoreal object. You watch the thing being designed before you see it.
- One humble object treated with total seriousness: macro material detail, a cutting mat and real tools around it, then the object alone on black.
- Huge geometric wordmark, small supporting copy, a lot of empty space.
- **Take:** start the pot as a drawn profile line with handles that turns into clay. Show the profile drawing again on the card. One object, shown with care.

## 3. Charlotte Dann: "Realistic ceramic materials with three.js" (charlottedann.com, 15 March 2023)
The write-up behind her Art Blocks project *Ceramics*.
- One light from above plus low ambient reads as real; light from below makes carved forms look embossed.
- Three clay states with their own material settings: raw, bisque, glazed. MeshPhysicalMaterial roughness is tuned by hand per state.
- Speckle from many tiny low-opacity polygons gives clay body without heavy textures.
- Glaze pools in grooves and thins on edges. She masks the glaze with the difference between a blurred and a sharp depth map.
- **Take:** a single warm key light from above; distinct wet, leather-hard, raw-glaze and fired states; speckle in the clay; glaze that pools in the throwing rings and breaks thin on the rim, driven by the curvature of the lathe profile instead of a blur.

## 4. Little Workshop: WebVR Showroom (littleworkshop.fr/projects/showroom)
FWA Site of the Day, Awwwards Honourable Mention, three.js featured project.
- Real-time physically based objects you orbit and re-material in the browser. Customising is the fun, not a settings panel.
- Studio credits show 3D, texturing and WebGL done as one craft.
- **Take:** picking a glaze should feel like trying it on the actual pot, instantly, not like choosing from a form.

## 5. Einar Öberg: Lathe (Chrome Experiment, 2012; described at inear.se/lathe)
A virtual lathe: pick wood, metal or stone, spin with the space bar, cut with the mouse.
- Each material behaves differently under the tool; procedural GLSL shaders, no textures.
- The whole interaction is one gesture on one object.
- **Take:** one gesture shapes the pot. Clay keeps its volume, so pushing in makes it taller, as on a real wheel. Surfaces are procedural, so nothing to download.

## 6. three.js LatheGeometry (threejs.org/docs)
- A 2D profile swept around the Y axis. The base technique, but the built-in class rebuilds everything.
- **Take:** build my own lathe buffer once and rewrite positions every frame from the profile, with extra per-vertex data (height along the profile, inside or outside, curvature) for the glaze shader.

## What Tidemark does with all this
- **Concept:** a tidemark is the line where the glaze stops and bare clay begins. It becomes the brand mark, a line across the page, and a control: you choose where your glaze line sits.
- **Art direction:** studio notes and specimen plates. Warm bisque paper, iron-oxide ink, one ember accent for the kiln. A pencil profile line turns into wet clay.
- **Interaction:** throw (shape), glaze (dip line and four glazes), fire (kiln glow, glaze maturing, crazing as it cools), keep (a specimen card saved as a PNG), then book the real class.
