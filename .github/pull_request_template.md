## What this changes

<!-- One or two sentences. Link the issue it closes: "Closes #12". -->

## Which tabs

- [ ] Link (Budget, Noise)
- [ ] Path (Free space, Ground & clutter, Terrain, Fading, Measured)
- [ ] Sky (Skywave, Beacons, Moonbounce)
- [ ] Systems (Coverage, Systems)
- [ ] Shell, About page or docs

## Checks

- [ ] `npm test` passes (and new numerics have a check in `bench/tests/` against a closed form or a textbook number)
- [ ] If `bench/golden.json` changed, the reason is in the description
- [ ] `npm run smoke` passes
- [ ] Every new control is in the tab's `getState()`, so share links still reproduce the view
- [ ] About page updated if an equation or method changed
- [ ] Any regulatory, station or data-sheet number carries its region and the year it was checked
