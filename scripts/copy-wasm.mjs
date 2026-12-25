// The vision runtime is served from our own origin, so copy it out of node_modules.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/wasm', { recursive: true });
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/wasm/${f}`);
}
