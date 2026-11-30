# Notes for Claude

- Owner is a product designer, not a coder: own changes end to end, verify with tests and screenshots, explain results in plain language.
- Plan format (`src/model/types.ts`) is the contract between editor, LiDAR import and video scanner. Lengths in cm, rotation in degrees clockwise, y down. Walls/openings belong to the plan; furniture belongs to each layout. Duplicated layouts keep item ids so they can be compared.
- Clearance rules live in `src/model/clearance.ts` as small pure functions with tests in `tests/model.test.ts`. The sample plan must stay warning-free (there's a test).
- Must work well on Android Chrome on a phone. Run `node tests/e2e/journeys.cjs` against `vite preview` after UI changes; it drives both hero journeys on a Pixel 7 viewport and desktop.
- `window.__roomStore` exposes the store for e2e tests.
