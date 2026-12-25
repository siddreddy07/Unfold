// Every feature but the camera, checked against what the board actually holds.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function start(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/canvas');
  await expect(page.locator('.title')).toHaveText('Untitled board');
  const box = (await page.locator('.paper').boundingBox())!;
  const xy = (x: number, y: number) => [box.x + x, box.y + y] as const;
  const drag = async (a: [number, number], b: [number, number], keys: string[] = []) => {
    await page.mouse.move(...xy(...a));
    for (const k of keys) await page.keyboard.down(k);
    await page.mouse.down(); await page.mouse.move(...xy(...b), { steps: 8 }); await page.mouse.up();
    for (const k of keys) await page.keyboard.up(k);
  };
  const click = (x: number, y: number) => page.mouse.click(...xy(x, y));
  const double = (x: number, y: number) => page.mouse.dblclick(...xy(x, y));
  const key = (k: string) => page.keyboard.press(k);
  /** The board as its own export writes it. */
  const board = async () => {
    await page.getByRole('button', { name: 'Export' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Board file' }).click()]);
    return JSON.parse(readFileSync(await dl.path(), 'utf8'));
  };
  const els = async (): Promise<any[]> => (await board()).elements;
  return { problems, xy, drag, click, double, key, board, els };
}
const kinds = (list: any[]) => list.map((e) => e.kind);

test('every tool draws what it says', async ({ page }) => {
  const t = await start(page);
  await t.key('r'); await t.drag([120, 100], [260, 180]);
  await t.key('o'); await t.drag([320, 100], [440, 190], ['Shift']);
  await t.key('d'); await t.drag([520, 100], [640, 220]);
  await t.key('l'); await t.drag([120, 260], [300, 268], ['Shift']);
  await t.key('a'); await t.drag([340, 260], [480, 320]);
  await t.key('p'); await t.drag([520, 280], [700, 330]);
  await t.key('p'); await t.drag([120, 380], [330, 383], ['Alt']);
  await t.key('t'); await t.click(420, 420); await page.keyboard.type('two'); await t.key('Enter'); await page.keyboard.type('lines'); await t.key('Escape');
  await t.key('t'); await t.click(600, 420); await t.key('Escape');
  const all = await t.els();
  expect(kinds(all)).toEqual(['rect', 'ellipse', 'diamond', 'line', 'arrow', expect.any(String), 'free', 'text']);
  expect(Math.abs(all[1].w)).toBeCloseTo(Math.abs(all[1].h), 0);
  expect(Math.abs(all[3].h)).toBeLessThan(1);
  expect(all[7].text).toBe('two\nlines');
  expect(t.problems).toEqual([]);
});

test('select, move, resize, rotate, copy, delete, undo', async ({ page }) => {
  const t = await start(page);
  await t.key('r'); await t.drag([200, 200], [320, 280]);
  await t.key('v'); await t.drag([200, 215], [260, 215]);
  let [r] = await t.els();
  const moved = r.x;
  await t.key('ArrowRight'); await t.key('Shift+ArrowDown');
  const y = r.y; [r] = await t.els();
  expect([r.x - moved, r.y - y]).toEqual([1, 10]);

  // Corner handle, just outside the shape.
  await t.key('v'); await t.click(261, 250);
  const w = r.w;
  await page.mouse.move(...t.xy(385, 296));
  await t.drag([386, 295], [446, 335]);
  [r] = await t.els();
  expect(r.w).toBeGreaterThan(w + 30);

  await t.key('Control+c'); await t.key('Control+v'); await t.key('Control+d');
  expect(await t.els()).toHaveLength(3);
  await t.key('Control+a'); await t.key('Control+x');
  expect(await t.els()).toHaveLength(0);
  await t.key('Control+v');
  expect(await t.els()).toHaveLength(3);
  await t.key('Control+a'); await t.key('Backspace');
  expect(await t.els()).toHaveLength(0);
  await t.key('Control+z');
  expect(await t.els()).toHaveLength(3);
  await t.key('Control+Shift+z');
  expect(await t.els()).toHaveLength(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await t.key('Control+y');
  expect(await t.els()).toHaveLength(0);
  expect(t.problems).toEqual([]);
});

test('attached arrows follow, the eraser erases, styles stick', async ({ page }) => {
  const t = await start(page);
  await t.key('r'); await t.drag([150, 150], [270, 230]);
  await t.key('r'); await t.drag([500, 150], [620, 230]);
  await t.key('a'); await t.drag([265, 190], [505, 190]);
  let all = await t.els();
  expect([all[2].start, all[2].end]).toEqual([all[0].id, all[1].id]);
  const before = all[2];
  await t.key('v'); await t.click(10, 500); await t.drag([500, 210], [500, 400]);
  all = await t.els();
  expect([all[2].w, all[2].h]).not.toEqual([before.w, before.h]);

  await t.click(150, 190);
  const panel = page.getByRole('complementary', { name: 'Style' });
  await panel.getByRole('button', { name: 'Bold' }).click();
  const colours = panel.locator('.swatches').first().getByRole('button');
  await colours.nth(2).click();
  await panel.locator('.swatches').nth(1).getByRole('button').nth(2).click();
  await panel.locator('input[type=range]').fill('50');
  all = await t.els();
  expect(all[0]).toMatchObject({ strokeWidth: 5, opacity: 0.5 });
  expect(all[0].stroke).not.toBe(all[1].stroke);
  expect(all[0].fill).not.toBe('none');

  await t.key('e'); await t.drag([120, 190], [180, 190]);
  expect(kinds(await t.els())).not.toContain(undefined);
  expect((await t.els()).map((e) => e.id)).not.toContain(all[0].id);
  expect(t.problems).toEqual([]);
});

test('words in shapes and on arrows, and editing them', async ({ page }) => {
  const t = await start(page);
  await t.key('r'); await t.drag([200, 200], [380, 300]);
  await t.key('v'); await t.double(200, 250); await page.keyboard.type('Server'); await t.key('Escape');
  expect((await t.els())[0].text).toBe('Server');
  await t.double(200, 250); await t.key('Control+a'); await page.keyboard.type('API'); await t.key('Escape');
  expect((await t.els())[0].text).toBe('API');
  await t.double(200, 250); await t.key('Control+a'); await t.key('Delete'); await t.key('Escape');
  expect((await t.els())[0].text ?? '').toBe('');
  await t.click(200, 250); await t.key('Enter'); await page.keyboard.type('<img src=x onerror=alert(1)>'); await t.key('Escape');
  expect((await t.els())[0].text).toBe('<img src=x onerror=alert(1)>');
  expect(t.problems).toEqual([]);
});

test('view, sheet and settings controls, kept after a reload', async ({ page }) => {
  const t = await start(page);
  await t.key('r'); await t.drag([200, 200], [380, 300]);
  const zoom = page.locator('.level');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(zoom).toHaveText(/^120%/);
  await t.key('Control+-'); await expect(zoom).toHaveText(/^100%/);
  await t.key('Control+='); await zoom.click(); await expect(zoom).toHaveText(/^100%/);
  await t.key('Shift+1'); await expect(zoom).not.toHaveText(/^100%/);
  await t.key('Control+0');
  const view = async () => (await t.board()).view;
  const a = await view();
  await page.mouse.move(...t.xy(600, 400)); await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await view()).y).not.toBe(a.y);
  const b = await view();
  await t.key('h'); await t.drag([600, 400], [500, 400]);
  expect((await view()).x).toBeGreaterThan(b.x);
  await t.key('v'); await page.keyboard.down(' '); await t.drag([600, 400], [700, 400]); await page.keyboard.up(' ');
  expect((await view()).x).toBeCloseTo(b.x, 0);

  const grid = (await view()).grid;
  await page.getByRole('button', { name: 'Grid' }).click();
  expect((await view()).grid).toBe(!grid);
  const menu = page.getByRole('button', { name: 'Board', exact: true });
  await menu.click();
  for (const name of ['Hand-drawn style', 'Tidy up pencil shapes', 'Rulers', 'Paper sounds']) await page.getByLabel(name, { exact: false }).first().click();
  await t.key('Escape');
  await page.getByRole('button', { name: 'Chalkboard' }).click();
  await t.key('p'); await t.drag([600, 200], [700, 205]);
  await expect(page.locator('.chip')).toHaveCount(0);
  await expect(page.locator('.save')).toHaveText('Saved');

  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-rulers', 'true');
  await expect(page.getByRole('button', { name: 'Chalkboard' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.status').getByRole('button', { name: 'Paper sounds' })).toHaveAttribute('aria-pressed', 'true');
  await menu.click();
  await expect(page.getByLabel('Hand-drawn style')).not.toBeChecked();
  await expect(page.getByLabel('Tidy up pencil shapes')).not.toBeChecked();
  expect(t.problems).toEqual([]);
});

test('boards: rename, search, duplicate, delete, import', async ({ page }) => {
  const t = await start(page);
  await page.locator('.title').dblclick(); await page.keyboard.type('Plan A'); await t.key('Enter');
  await expect(page.locator('.title')).toHaveText('Plan A');
  await page.locator('.title').dblclick(); await page.keyboard.type('nope'); await t.key('Escape');
  await expect(page.locator('.title')).toHaveText('Plan A');
  await t.key('r'); await t.drag([200, 200], [300, 260]);

  await t.key('Control+o');
  const dialog = page.getByRole('dialog'), cards = page.locator('.card');
  await dialog.getByRole('button', { name: 'Duplicate' }).click();
  await expect(cards).toHaveCount(2);
  await dialog.getByRole('searchbox').fill('copy');
  await expect(cards).toHaveCount(1);
  await dialog.getByRole('searchbox').fill('zzz');
  await expect(dialog).toContainText('No board is called');
  await dialog.getByRole('searchbox').fill('');
  await cards.filter({ hasText: 'copy' }).getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Keep' }).click();
  await expect(cards).toHaveCount(2);
  await cards.filter({ hasText: 'Open now' }).getByRole('button', { name: 'Delete' }).click();
  await dialog.locator('.confirm').getByRole('button', { name: 'Delete' }).click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('.title')).toHaveText('Plan A copy');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await dialog.locator('.confirm').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.title')).toHaveText('Untitled board');

  for (const [body, message] of [['not json', 'not valid JSON'], ['{"a":1}', 'not an Unfold board']]) {
    await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) });
    await expect(page.locator('.toast, [role=alert]').filter({ hasText: message })).toHaveCount(1);
  }
  await expect(cards).toHaveCount(1);
  expect(t.problems).toEqual([]);
});

test('exports are real files', async ({ page }) => {
  const t = await start(page);
  await t.key('Control+Shift+E');
  await expect(page.locator('.toast')).toContainText('Draw something first');
  await t.key('t'); await t.click(300, 300); await page.keyboard.type('hello'); await t.key('Escape');
  const save = async (k: string) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), t.key(k)]);
    return readFileSync(await dl.path());
  };
  const png = await save('Control+Shift+E');
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  const svg = (await save('Control+Alt+E')).toString();
  expect(svg).toContain('<svg');
  expect(svg).toContain('hello');
  expect((await t.board()).type).toBe('handboard');
  await t.key('Control+s');
  await expect(page.locator('.toast')).toHaveText('Saved');
  await t.key('Shift+?');
  await expect(page.getByRole('dialog')).toContainText('Speak a diagram');
  await t.key('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(t.problems).toEqual([]);
});

test('voice: everything that can go wrong says so', async ({ page, context }) => {
  await page.addInitScript(() => {
    const w = window as any;
    navigator.mediaDevices.getUserMedia = async () => { throw new Error('no mic'); };
    w.heard = 'draw the login flow';
    w.SpeechRecognition = class {
      static available = async () => 'available';
      static install = async () => true;
      onresult: any; onend: any; onerror: any;
      start() { setTimeout(() => (w.micError ? this.onerror?.({ error: w.micError }) : w.heard && this.onresult?.({ results: [Object.assign([{ transcript: w.heard }], { isFinal: true })] })), 100); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    };
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let mode = '401', posts = 0;
  await page.route('https://api.groq.com/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() === 'GET') return route.fulfill({ status: mode === 'badkey' ? 401 : 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-20b' }] } });
    posts++;
    if (mode === 'hang') return;
    if (mode === 'down') return route.abort();
    const sse = (text: string) => ({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n` });
    if (mode === 'junk') return route.fulfill(sse('I am sorry, I cannot help.'));
    if (mode === 'ok') return route.fulfill(sse('a[Login]\nb[Home]\na>b'));
    return route.fulfill({ status: Number(mode), headers: cors, json: { error: { message: 'nope' } } });
  });
  const t = await start(page);
  const label = page.locator('.notch-label'), dialog = page.getByRole('dialog');
  const gear = () => page.locator('.notch-gear').click();
  const save = () => page.getByRole('button', { name: 'Save', exact: true }).click();
  const say = async () => { await page.keyboard.down('Backquote'); await page.waitForTimeout(350); await page.keyboard.up('Backquote'); };

  // No key yet: the key press opens the setup.
  await t.key('Backquote');
  await expect(dialog).toContainText('Who draws');
  await t.key('Escape');

  mode = 'badkey';
  await gear(); await page.getByLabel('Groq API key').fill('gsk-bad-01234567890'); await save();
  await expect(dialog).toContainText('refused the API key');
  mode = 'ok';
  await save();
  // Saving leaves the settings open.
  await expect(dialog).toContainText('Saved.');
  await t.key('Escape');
  await expect(dialog).toHaveCount(0);

  const clear = async () => { await gear(); await save(); await expect(dialog).toContainText('Saved.'); await t.key('Escape'); await expect(dialog).toHaveCount(0); };
  for (const [next, message] of [['500', 'having trouble'], ['404', 'does not offer'], ['413', 'too much'], ['down', 'Could not reach Groq'], ['junk', 'Nothing to draw']]) {
    mode = next; await say();
    await expect(label).toContainText(message);
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  }
  // Retry sends the same words without speaking again.
  mode = 'ok';
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(label).toContainText('2 boxes in');
  expect(await t.els()).toHaveLength(3);

  for (const [next, message] of [['401', 'refused the API key'], ['402', 'no credit']]) {
    mode = next; await say();
    await expect(label).toContainText(message);
    const sent = posts;
    await say();
    await expect(label).toContainText(message);
    expect(posts).toBe(sent);
    await clear();
  }

  mode = 'hang'; await say();
  await expect(page.locator('.notch')).toHaveAttribute('data-state', 'thinking');
  await t.key('Escape');
  await expect(page.locator('.notch')).toHaveAttribute('data-state', 'idle');
  expect(await t.els()).toHaveLength(3);

  await page.evaluate(() => { (window as any).heard = ''; });
  await say();
  await expect(label).toContainText('did not catch that');
  await page.evaluate(() => { (window as any).micError = 'not-allowed'; });
  await say();
  await expect(label).toContainText('Microphone access was blocked');
  await page.evaluate(() => { (window as any).micError = ''; });

  // Escape while still listening sends nothing.
  const sent = posts;
  await page.keyboard.down('Backquote'); await page.waitForTimeout(250); await t.key('Escape'); await page.keyboard.up('Backquote');
  await expect(page.locator('.notch')).toHaveAttribute('data-state', 'idle');
  expect(posts).toBe(sent);

  await context.setOffline(true);
  await say();
  await expect(label).toContainText('You are offline');
  await context.setOffline(false);

  await page.getByRole('button', { name: 'History' }).click();
  await expect(dialog.getByRole('img', { name: 'Groq' }).first()).toBeVisible();
  expect(t.problems).toEqual([]);
});

test('nothing overlaps or spills in a small window', async ({ page }, info) => {
  await page.setViewportSize({ width: 960, height: 600 });
  const t = await start(page);
  await t.key('r'); await t.drag([200, 200], [380, 300]);
  await t.key('v'); await t.click(200, 250);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-15-small.png` });
  const spill = await page.evaluate(() => {
    const parts = ['.logo', '.title', '.notch', '.top .btn.primary', '.tray', '.style-panel', '.dock'];
    const boxes = parts.map((s) => [s, document.querySelector(s)!.getBoundingClientRect()] as const);
    const out: string[] = boxes.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map(([s]) => `${s} is off screen`);
    boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => {
      if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} overlaps ${b}`);
    }));
    return out;
  });
  expect(spill).toEqual([]);
  expect(t.problems).toEqual([]);
});
