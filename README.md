# Room Redesign

Turn a walkthrough of your home into an editable floor plan, then rearrange it before lifting anything.

This is **Phase 1** from the PRD: the plan editor. It ships with a hand-made sample ground floor so both hero journeys work today; video scanning (Phase 3) and an optional iPhone LiDAR import (Phase 2) will feed the same plan format later.

## What works

- Top-down plan with walls, doors (with swing arcs), windows and sliding doors; pan, pinch and scroll to zoom.
- Furniture: drag, rotate (15° snap, or free), resize, duplicate, delete, lock fixed pieces. Pieces snap flush to walls and to each other.
- Catalog with typical sizes, including Christmas trees (6.5, 7, 7.5 and 9 ft, slim and pencil) and dining tables; custom items (rectangle, round, L).
- **Swap**: replace a piece with another size or shape in the same spot. Dining chairs stay grouped with their table and re-space around it; the freed floor area is outlined in green.
- Clearance checks, live: overlaps, door swings, walkways under 30 in, chair pull-out room, tree within 3 ft of a heat source, tree taller than the ceiling.
- Layouts: duplicate "Current" into "Christmas" or "Smaller table", rename, delete; compare two side by side with a move list.
- Walls mode: drag corners and walls, split, set length, add doors and windows, draw new walls. **Set scale** from one real measurement.
- Measure tool, undo and redo, feet and inches by default with a metric toggle, PNG export, autosave in the browser.

## Running it

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests for geometry, clearance rules, chairs, units, compare
npm run build        # production build in dist/
npm run build:single # one self-contained index.html in dist-single/ (used for the shareable preview)
```

End-to-end check of both journeys on a phone-sized and desktop screen (needs Playwright):

```bash
npm run build && npx vite preview --port 4173 &
node tests/e2e/journeys.cjs
```

## Saving

Plans always save in the browser on the device. With a Firebase config in `src/cloud/config.ts`, a cloud button appears: sign in with Google and the plan syncs across devices (newest copy wins, works offline). Data lives in one Firestore document per user under `roomRedesign/{uid}`; `firestore.rules` holds the access rules (paste the `roomRedesign` block into an existing project's rules). Firebase must allow Google sign-in and list the site's domain under Authentication → Authorized domains.

Sync is tested against the Firebase emulators with `tests/e2e/cloud-sync.cjs` (instructions at the top of that file).

## How it's organised

- `src/model/` pure logic, no UI: plan format (`types.ts`), geometry, clearance rules, catalog, chair arrangement, layout diff, units, sample home.
- `src/cloud/` optional Firebase sign-in and sync, loaded only when configured.
- `src/state/` Zustand store with undo history and autosave, plus editing actions.
- `src/components/` the SVG plan canvas, inspector panel and sheets.

All lengths are stored in centimetres; the plan format in `src/model/types.ts` is the contract a future scanner or LiDAR importer writes.
