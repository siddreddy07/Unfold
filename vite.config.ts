import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** The CSP allows the dev server's inline preamble and socket only while developing. */
const csp = (): Plugin => ({
  name: 'csp',
  transformIndexHtml: (html, ctx) =>
    html.replace('__DEV_SCRIPT__', ctx.server ? "'unsafe-inline'" : '').replace('__DEV_CONNECT__', ctx.server ? 'ws:' : ''),
});

/** While developing, answer /api/* with the same files Vercel runs, using the database keys in .env. */
const api = (): Plugin => ({
  name: 'api',
  apply: 'serve',
  configureServer(server) {
    const env = loadEnv('development', server.config.root, '');
    for (const key of ['DB_URL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'ADMIN_SECRET', 'MY_IPS']) process.env[key] ??= env[key];
    server.middlewares.use(async (req, res, next) => {
      const name = /^\/api\/([a-z]+)(\?|$)/.exec(req.url ?? '')?.[1];
      if (!name) return next();
      try {
        const handler = (await server.ssrLoadModule(`/api/${name}.ts`))[req.method ?? 'GET'];
        if (!handler) return void res.writeHead(405).end();
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk);
        const reply: Response = await handler(new Request(`http://${req.headers.host}${req.url}`, {
          method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined,
        }));
        res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(await reply.text());
      } catch (error) {
        console.error('[api]', error);
        res.writeHead(500).end();
      }
    });
  },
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
      // Only the module build of the vision runtime is used. The camera's large files are not fetched up front:
      // they come when the camera is first turned on (src/camera/files.ts).
      const files = walk(out).map((p) => relative(out, p).replaceAll('\\', '/'))
        .filter((f) => f !== 'sw.js' && !/vision_wasm_internal\.|vision_wasm_module_internal\.wasm$|\.task$/.test(f));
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
  define: { __CAMERA_BYTES__: ['public/wasm/vision_wasm_module_internal.wasm', 'public/models/hand_landmarker.task'].reduce((sum, f) => sum + statSync(f).size, 0) },
  plugins: [react(), csp(), api(), offline()],
  worker: { format: 'es' },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
