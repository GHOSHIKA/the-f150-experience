# The F-150 Experience

A shareable React + Three.js interactive pickup configurator prototype.

## Run locally
1. Install Node.js (LTS).
2. Open this folder in a terminal.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open the local URL printed by Vite.

## Build for hosting
Run `npm run build`. The deployable site is in `dist/`.
You can publish `dist/` with a static host such as Netlify, Vercel, or GitHub Pages.

## Personalise before sharing
In `src/App.jsx`, edit:
- `recipient` initial state in `App()`
- `dedication` initial state in `App()`

## Important model note
The included truck is a procedural concept prototype, not a dimensionally accurate or officially licensed Ford model. Replace its geometry with a properly licensed detailed 3D asset for a production-quality experience. The page labels the project as an unofficial fan-made concept.
