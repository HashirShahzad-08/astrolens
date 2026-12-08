# AstroLens frontend

React + Vite + Tailwind CSS v4 + Motion. It talks to the FastAPI backend in `../backend`.

## Run it

```powershell
cd frontend
npm install        # first time only
npm run dev        # http://localhost:5173
```

Other commands: `npm run build` (production build into `dist/`), `npm run lint`.

The backend address comes from `VITE_API_BASE_URL` (default `http://127.0.0.1:8000`).
To change it, copy `.env.example` to `.env`. **Never put API keys in the frontend.**
Anything in a `VITE_` variable is visible to every visitor.

## Where things are

| Path | What it is |
|---|---|
| `src/index.css` | The theme: every colour, font, spacing and animation (black and white; amber only for warnings) |
| `src/api.js` | All calls to the backend |
| `src/components/layout/` | Top navigation bar (links on desktop, drop-down menu on phones), logo, backend status badge |
| `src/components/ui/` | Reusable pieces: `OutlineButton` (the white-outline button), `RetrievedChip`, `AIInterpretationChip`, `UnavailableChip`, `IllustrationFrame` (the box with the ILLUSTRATION tag), `FeatureSplit` (text on one side, media on the other; Home alternates the sides), `PageHeader` (big uppercase title and one line on black), `PageActions`, `PagePlaceholder` |
| `src/components/home/` | The sections of the Home page: hero, question box, `InvestigationShowcase` (galaxy + illustration), footer |
| `src/components/decor/` | `Planet3D` + `planetScene.js` (Home hero Jupiter in 3D, three.js), `RotatingPlanet` (the CSS Jupiter used as fallback), `RotatingGalaxy`, `ImageCredit`, still star layer, cursor sparkles |
| `src/components/illustrations/` | Looping animations that show how each feature works (labelled ILLUSTRATION, no real data): `InvestigationDemo`, `ExoplanetChartDemo`, `AgentTimelineDemo` |
| `src/components/explorer/` | Space Explorer pieces (for now: the empty table placeholder) |
| `src/hooks/` | `usePlayWhenVisible` (pause animations off-screen or in a hidden tab), `useLoopStep` (step-by-step loops), `useMediaQuery`, `useBackendHealth` |
| `src/lib/spaceImages.js` | The two NASA images, with their credits and widths |
| `src/lib/webgl.js` | Checks whether the browser can draw 3D (WebGL 2) |
| `src/pages/` | One file per page |
| `public/images/` | NASA images, with `CREDITS.md` |

## Third-party components

None. Every component is written in this project. The only UI packages are the ones in `package.json`
(React, React Router, Tailwind CSS, Motion, Recharts, lucide-react icons, and three.js for the 3D planet).

three.js (MIT licence, https://threejs.org) is loaded only when the 3D planet is shown, as a separate file,
so the other pages do not download it.

Fonts come from Google Fonts (Barlow, Barlow Semi Condensed, Geist Mono; all SIL Open Font License).

## Animations

- The Home hero Jupiter is a real-time 3D ball (three.js) wrapped in the real Cassini map, with soft sunlight, a dark night side and a faint rim glow. It turns once every 60 s and draws frames only while the hero is on screen and the tab is visible.
- On phones, with "reduce motion", or without WebGL, the hero shows the lighter CSS planet instead (same map, no 3D library).
- The galaxy (Home and Image Investigation) is a CSS animation on a real Hubble photo, one turn every 60 s. There's no video.
- The illustrations loop every 7 s; sections slide in over 0.5 s as they scroll into view.
- The Home page shows every animation: the planet in the hero, then one full-screen section per feature on black, alternating sides (galaxy + upload illustration, exoplanet chart, agent timeline). The feature pages reuse the same components.
- Every looping animation pauses when it is off screen or the browser tab is hidden (`usePlayWhenVisible`).
- Only one heavy animation plays at a time (the 3D planet or one of the three illustrations): the one most on screen (`usePlayWhenVisible({ exclusive: true })`).
- With "reduce motion" turned on in the system settings, everything stays still and the illustrations show their finished state.
- Phones get simpler versions (fewer dots, fades instead of slides and typing).

## Images

Two images from the NASA Image and Video Library, used only where they are the subject (the planet map and the galaxy). Backgrounds are plain black with a drawn star layer. Full credits and NASA's usage guidelines are in [`public/images/CREDITS.md`](public/images/CREDITS.md).
