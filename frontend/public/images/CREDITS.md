# Image credits

All images in this folder come from the **NASA Image and Video Library**
(https://images.nasa.gov, API: https://images-api.nasa.gov/search, `media_type=image`).
They were downloaded on 2026-12-08 from the largest version NASA offers (`~orig`), then cropped where
noted and saved as WebP (quality 86) with a one-off script that is not part of the app.
No retouching, no added objects, and **nothing was enlarged**.

Every image is saved in several widths: 1280, 1920 and 2560 px, plus larger sizes only when the
original is big enough. When the original is narrower than a step, the largest file stops at the
original's width. The browser picks a width through `srcset` and `sizes`.

Since Stage A5 the site uses only **two** NASA images, and only where the image is the subject of
what is shown (the planet and the galaxy). Page and section backgrounds are plain black with a
drawn star layer, with no photos.

## Images used

| # | Used on | Title (as listed by NASA) | nasa_id | NASA page | Credit | Original resolution |
|---|---|---|---|---|---|---|
| 1 | Home hero: the rotating Jupiter (3D planet on laptops and tablets, CSS planet on phones) | Cassini Best Maps of Jupiter Cylindrical Map | `PIA07782` | https://images.nasa.gov/details/PIA07782 | NASA/JPL/Space Science Institute | 3601 × 1801 |
| 2 | Rotating galaxy (Home "Image Investigation" section and Image Investigation page); example upload in the Image Investigation illustration | The Two-faced Whirlpool Galaxy (visible-light image) | `GSFC_20171208_Archive_e001925` | https://images.nasa.gov/details/GSFC_20171208_Archive_e001925 | NASA, ESA, S. Beckwith (STScI), and the Hubble Heritage Team (STScI/AURA) | 2685 × 3617 |

## Files made from them

| # | What was done (crop box = left, top, right, bottom in original pixels) | Files (width × height, size) |
|---|---|---|
| 1 | Last pixel column dropped: it repeats the first (0° and 360°), and without it the map joins seamlessly when it wraps around. Rows re-spaced so each latitude lands where it would on a sphere seen from the side (see below). | `cassini-jupiter-map-1280.webp` (1280 × 640, 92 KB), `-1920.webp` (1920 × 960, 156 KB), `-2560.webp` (2560 × 1280, 230 KB), `-3600.webp` (3600 × 1800, 344 KB) |
| 2 | Square crop centred on the galaxy's core: 114, 2, 2614, 2502 (2500 × 2500, the largest square the photo allows) | `hubble-whirlpool-galaxy-1280.webp` (1280 × 1280, 469 KB), `-1920.webp` (1920 × 1920, 943 KB), `-2500.webp` (2500 × 2500, 1475 KB) |

All 7 files together: about 3.7 MB. A browser only downloads the one width it needs for each image.

Why the largest files are not 2560 px:
- **Whirlpool (#2):** the biggest square around the galaxy's core is 2500 px, so 2500 is the largest file.
- **Jupiter map (#1):** the original is 3601 px wide. Its largest file keeps the full 3600 px, because the map
  wraps all the way around the planet, so it needs more pixels than a normal photo.
  It is not enlarged, and it is still the original's own resolution.

### How the rotating Jupiter is made (Home hero)
There is no video. A NASA video of a rotating planet was looked for in the NASA Image and Video
Library (`media_type=video`), but no suitable NASA-credited clip turned up.

**3D planet (laptops and tablets).** The page draws a real 3D ball with the three.js library (MIT
licence) and wraps the Cassini map around it, like a label on a globe. A light from the upper left
gives a sunlit side and a dark night side, and a faint glow around the rim stands in for the
atmosphere. The ball has Jupiter's real small axial tilt (3.1°) and turns once every 60 s (the real
Jupiter turns once in about 10 hours, so this is sped up for effect). Large screens load the 3600 px
file, tablets the 1920 px file. The on-screen caption says "Cassini global map wrapped on a 3D sphere".

**CSS planet (phones, "reduce motion", or no WebGL).** The same map is placed inside a circle and
slides sideways, and dark gradients on top add a sunlit side, a night side and darker edges.

The map's rows were re-spaced when the file was made (row y shows latitude arcsin(y)), so on the flat
CSS planet the cloud bands bunch up near the poles as they do on a real sphere. The 3D planet uses
the same file and undoes this spacing when it wraps the map, so every band sits at its real latitude.
No colours or features were changed. The caption says it is a map wrapped on a sphere, not a photo.

### About the rotating galaxy (Home and Image Investigation)
The Hubble photo itself is not changed; the page rotates it slowly (one turn every 60 s) inside a
round mask with a soft edge. A real galaxy takes hundreds of millions of years to turn once, so the
caption says "rotated slowly for effect".

The credits above come from each item's NASA metadata (the "Credit:" line in the description, or the
creator field). The same credit is shown on screen with each image and links to its NASA page.

### Removed in Stage A5
These images were used as darkened backgrounds and page headers until Stage A5. Their files were
deleted from this folder when the backgrounds became plain black:
- Hubble Spies Spectacular Sombrero (`PIA15226`, NASA/STScI/AURA)
- Webb_first_deep_field_SMACS_0723 (`webb_first_deep_field`, NASA, ESA, CSA, STScI)
- Hubble Goes High Def to Revisit the Iconic 'Pillars of Creation' (`GSFC_20171208_Archive_e000842`, NASA, ESA, and the Hubble Heritage Team (STScI/AURA))
- The Greatest Saturn Portrait ...Yet (`PIA06193`, NASA/JPL/Space Science Institute)

### Considered but not used
- Cassini Jupiter Portrait (`PIA04866`, NASA/JPL/Space Science Institute, 1920 × 2400): was the static Home planet, replaced by the rotating map.
- Hubble Whirlpool Galaxy (`PIA04230`): only 648 × 809 px.
- Juno image of Jupiter (`PIA21376`): credited "CC BY" to a citizen scientist, which is third-party copyright.

## 3D models used

| Used on | Title (as listed by NASA) | NASA page | File | Credit |
|---|---|---|---|---|
| Home "Space Explorer" section | James Webb Space Telescope (B) | https://science.nasa.gov/3d-resources/james-webb-space-telescope-b/ | `../models/nasa-james-webb-space-telescope-b.glb` (1,004,248 bytes, unchanged) | NASA |
| Home "AI Scientist" section | International Space Station (ISS) (B) | https://science.nasa.gov/3d-resources/international-space-station-iss-b/ | `../models/nasa-international-space-station-b.glb` (476,992 bytes, unchanged) | NASA |

- Both downloaded on 2026-12-11 from NASA Science 3D Resources:
  https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/james-webb-space-telescope-%28b%29/James%20Webb%20Space%20Telescope%20%28B%29.glb
  https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/international-space-station-%28iss%29-%28b%29/International%20Space%20Station%20%28ISS%29%20%28B%29.glb
- Neither page shows a copyright or third-party notice, so the NASA media usage guidelines below apply.
- A more detailed ISS was tried first: "International Space Station (ISS) (D) (IGOAL)" (https://science.nasa.gov/3d-resources/international-space-station-iss-d-igoal/, NASA): a 64.8 MB .glb with about 3.0 million triangles and 114 textures. Compressing it to the 6 MB limit with glTF-Transform 4.5.1 (run once with npx, not installed) failed: the tool ran out of memory. ISS (A) is a 40 KB .glb (less detail than B) and ISS (C) (High Res) offers only a 37 MB zip.
- A Mars rover was looked for first for the AI Scientist section: "Mars 2020 Perseverance Rover" is 4.99 MB (over the 3 MB limit), and the Curiosity pages offer only 3D-printing files (STL) and zip archives, no .glb. So the ISS model is used.
- The larger "James Webb Space Telescope (A)" model (4.7 MB) was not used because of its size. No TESS or Kepler model was found in NASA's 3D Resources.
- Both files use Draco mesh compression. It is decoded by Google's Draco decoder (Apache-2.0), which ships with three.js; the build copies it in automatically (no extra install).
- On screen each model turns once every 60 s (a still pose on phones and with "reduce motion"). Only the lighting and how shiny the surfaces look are set in code; shapes are NASA's. Exceptions for the ISS: every part of NASA's ISS (B) file has the same plain grey, so the page colours it: the 16 solar array blankets (the only parts with material `lambert7SG`) dark blue, the radiators (`soyuz_blinn4SG`) off-white, everything else silver-grey. Also, the ISS file also contains a small stack of loose parts (the seven parts named `bendedtru*` and `pCylinder*`) floating far above the station, not attached to it. The page leaves them out so the station is centred; the file itself is unchanged. Each caption says "Illustration, not live data" and links to the NASA page.

## NASA media usage guidelines

Read at https://www.nasa.gov/nasa-brand-center/images-and-media/ on 2026-12-08. The key points for this project:

- NASA images are generally **not subject to copyright in the United States** and may be used for educational or informational purposes, including web pages.
- **NASA should be acknowledged as the source** of the material (done above, with every image on screen, and in the Home footer).
- Use must **not state or imply NASA endorsement**. AstroLens is a student hackathon project and is not affiliated with or endorsed by NASA. The Home footer says so.
- The **NASA insignia ("meatball"), logotype and identifiers are not in the public domain**. AstroLens does not use them.
- Some images in NASA's library are **third-party copyrighted** (marked with the copyright holder's name). Those need the holder's permission. Every image above is credited only to NASA and partner agencies/institutes (ESA, CSA, STScI, AURA, JPL, Space Science Institute).
- NASA asks that AI-generated content is not attributed to NASA. AstroLens labels Gemini's text as "AI INTERPRETATION" and never presents it as NASA's.

This is a summary, not legal advice. Check the guidelines page above for the full text.
