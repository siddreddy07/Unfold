// The vision runtime and the flags are served from our own origin, so copy them out of node_modules.
import { copyFileSync, cpSync, mkdirSync } from 'node:fs';

// Only the admin shows flags; vite.config.ts keeps them out of the offline copy.
cpSync('node_modules/flag-icons/flags/4x3', 'public/flags', { recursive: true });
mkdirSync('public/wasm', { recursive: true });
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/wasm/${f}`);
}
