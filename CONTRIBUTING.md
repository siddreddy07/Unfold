# Contributing

Setup is in the [README](README.md).

- Elements are immutable. Replace an object to change it; the render cache and undo depend on this.
- Mouse, keyboard and gestures all go through `Editor`. Do not add a second editing path.
- `src/recognize/` and `src/input/gestures.ts` stay free of DOM and camera code.
- No analytics, tracking or third-party scripts. A new network host must be added to `connect-src` in `index.html`.
- Report failures with `report(feature, step, error)` from `src/ai/trace.ts`. Do not swallow errors the user is waiting on.
- Keep the storage names that say `handboard`. Renaming them loses people's boards.
- Never commit API keys.

Before a pull request:

```sh
npx tsc --noEmit
npm test
npm run build
npm run e2e -- --workers=1
```

By contributing you agree that your work is under the [MIT licence](LICENSE).
