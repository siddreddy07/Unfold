import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** The CSP allows the dev server's inline preamble and socket only while developing. */
const csp = (): Plugin => ({
  name: 'csp',
  transformIndexHtml: (html, ctx) =>
    html.replace('__DEV_SCRIPT__', ctx.server ? "'unsafe-inline'" : '').replace('__DEV_CONNECT__', ctx.server ? 'ws:' : ''),
});

/** Write a service worker that precaches every built file, models included. */
function offline(): Plugin {
  let out = 'dist';
  return {
    name: 'offline',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
      // Only the module build of the vision runtime is used.
      const files = walk(out).map((p) => relative(out, p).replaceAll('\\', '/'))
        .filter((f) => f !== 'sw.js' && !/vision_wasm_internal\./.test(f));
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(join(out, 'sw.js'), readFileSync('src/sw.template.js', 'utf8')
        .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...files])));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), csp(), offline()],
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
