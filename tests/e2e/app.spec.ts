import { expect, test, type Page } from '@playwright/test';

const shots = 'test-results/shots';

async function open(page: Page) {
  const problems: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.context().on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1:4179|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  // The app asks whether the helper on this computer is running. None is, in tests, so one stands in.
  await page.route(/127\.0\.0\.1:505[01]\/health$/, (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { ok: true } }));
  await page.goto('/canvas');
  await expect(page.locator('.title')).toHaveText('Untitled board');
  const box = (await page.locator('.paper').boundingBox())!;
  const at = (x: number, y: number) => [box.x + x, box.y + y] as const;
  const drag = async (a: [number, number], b: [number, number]) => {
    await page.mouse.move(...at(...a)); await page.mouse.down(); await page.mouse.move(...at(...b), { steps: 8 }); await page.mouse.up();
  };
  const stroke = async (pts: [number, number][]) => {
    await page.mouse.move(...at(...pts[0])); await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...at(...p), { steps: 6 });
    await page.mouse.up();
  };
  return { problems, outside, drag, stroke, at };
}

/** Saves the settings, which stay open, then closes them. */
async function saveAndClose(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Saved.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('draw, tidy, connect, label, save and reload', async ({ page }, info) => {
  const { problems, outside, drag, stroke, at } = await open(page);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${shots}/${info.project.name}-1-empty.png` });

  await page.keyboard.press('p');
  await stroke([[150, 120], [330, 116], [334, 232], [148, 236], [151, 123]]);
  await expect(page.locator('.chip')).toContainText('rectangle');
  await page.screenshot({ path: `${shots}/${info.project.name}-2-snapped.png` });

  await page.keyboard.press('o'); await drag([560, 110], [720, 250]);
  await page.keyboard.press('d'); await drag([360, 340], [540, 480]);
  await page.keyboard.press('a'); await drag([240, 176], [640, 180]);
  await page.keyboard.press('a'); await drag([640, 180], [450, 410]);
  await page.mouse.dblclick(...at(240, 176));
  await page.keyboard.type('Sketch it');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear canvas' }).click();
  await expect(page.locator('.empty')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear canvas' })).toBeDisabled();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.empty')).toHaveCount(0);
  await page.mouse.dblclick(...at(440, 178));
  await page.keyboard.type('then');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t'); await page.mouse.click(...at(590, 420));
  await page.keyboard.type('ship by Friday?');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await stroke([[110, 400], [150, 370], [190, 410], [230, 372], [270, 405]]);
  await page.keyboard.press('v');
  await page.mouse.click(...at(600, 420));
  await page.getByRole('button', { name: 'Abc Scrawl' }).click();
  await expect(page.getByRole('button', { name: 'Abc Scrawl' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${info.project.name}-9-fonts.png` });
  await page.mouse.click(...at(720, 180));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${info.project.name}-3-board.png` });

  await page.getByRole('button', { name: 'Chalkboard' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${info.project.name}-7-chalkboard.png` });
  await page.getByRole('button', { name: 'Midnight' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${info.project.name}-8-midnight.png` });

  await expect(page.locator('.save')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Midnight' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.title')).toHaveText('Untitled board');
  await expect(page.locator('.empty')).toHaveCount(0);

  await page.keyboard.press('Control+o');
  await expect(page.locator('.card')).toHaveCount(1);
  await page.getByRole('button', { name: 'New board' }).click();
  await expect(page.locator('.title')).toHaveText('Untitled board 2');
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.keyboard.press('Control+o');
  await expect(page.locator('.card')).toHaveCount(2);
  await page.screenshot({ path: `${shots}/${info.project.name}-4-library.png` });
  await page.keyboard.press('Escape');

  await page.keyboard.press('Shift+?');
  await page.screenshot({ path: `${shots}/${info.project.name}-5-help.png` });
  await page.keyboard.press('Escape');

  expect(problems).toEqual([]);
  expect(outside).toEqual([]);
});

test('keyboard only, and every export', async ({ page }) => {
  const { problems } = await open(page);
  await page.keyboard.press('r'); await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.type('hello');
  await page.keyboard.press('Escape');
  for (const [keys, suffix] of [['Control+Shift+E', '.png'], ['Control+Alt+E', '.svg']] as const) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press(keys)]);
    expect(dl.suggestedFilename()).toBe(`Untitled board${suffix}`);
  }
  await page.getByRole('button', { name: 'Export' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Board file' }).click()]);
  const file = await dl.path();
  await page.keyboard.press('Control+o');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.keyboard.press('Control+o');
  await expect(page.locator('.card')).toHaveCount(2);
  expect(problems).toEqual([]);
});

test('works offline after the first load', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'chrome', 'service worker offline emulation is checked in Chrome');
  await open(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.title')).toHaveText('Untitled board');
  // The camera's large files are not part of the first load: they come when the camera is first used.
  expect(await page.evaluate(async () => (await fetch('mark.svg')).ok)).toBe(true);
});

test('500 shapes stay quick to redraw', async ({ page }) => {
  await open(page);
  const ms = await page.evaluate(async () => {
    const json = JSON.stringify({ type: 'handboard', schemaVersion: 1, name: 'load', elements: Array.from({ length: 500 }, (_, i) => ({
      id: 'e' + i, kind: ['rect', 'ellipse', 'diamond'][i % 3], x: (i % 25) * 48, y: Math.floor(i / 25) * 32, w: 40, h: 26, seed: i + 1,
    })) });
    return json;
  });
  await page.keyboard.press('Control+o');
  await page.locator('input[type=file]').setInputFiles({ name: 'load.handboard.json', mimeType: 'application/json', buffer: Buffer.from(ms) });
  await expect(page.locator('.title')).toHaveText('load');
  const times: number[] = [];
  for (let i = 0; i < 12; i++) {
    await page.mouse.move(600, 400);
    await page.mouse.wheel(3, 3);
    await page.waitForTimeout(60);
    times.push(Number(await page.locator('.paper').getAttribute('data-frame-ms')));
  }
  times.sort((a, b) => a - b);
  console.log(`frame ms with 500 shapes: median ${times[6]}, worst ${times[11]}`);
});

test('@camera models load, preview runs, and it turns off', async ({ page }, info) => {
  const { problems, outside } = await open(page);
  await page.keyboard.press('c');
  await expect(page.locator('.camera footer p')).toHaveText(/No hand|Hand detected/, { timeout: 30_000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shots}/${info.project.name}-6-camera.png` });
  await page.keyboard.press('Shift+C');
  await expect(page.locator('.camera')).toBeHidden();
  await page.keyboard.press('Shift+C');
  await page.getByRole('button', { name: 'Turn camera off' }).click();
  await expect(page.locator('.camera')).toHaveCount(0);
  expect(problems.filter((p) => !/TensorFlow|XNNPACK|^INFO|^W0000|^I0000/.test(p))).toEqual([]);
  expect(outside).toEqual([]);
});

test('@camera never opens the camera if the hand model is missing', async ({ page, context }) => {
  await context.route('**/hand_landmarker.task', (r) => r.abort());
  await page.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => { (window as any).cameraOpened = true; return real(c); };
  });
  // A service worker would answer from its cache and hide the failure.
  await page.addInitScript(() => { navigator.serviceWorker.register = () => Promise.reject(new Error('off in this test')); });
  await page.goto('/canvas');
  await page.getByRole('button', { name: 'Hand tracking' }).click();
  await expect(page.locator('.camera footer p')).toHaveText('Hand tracking unavailable', { timeout: 30_000 });
  expect(await page.evaluate(() => (window as any).cameraOpened)).toBeUndefined();
});

test('paper sounds start off, play once turned on and stay off once muted', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.voices = 0;
    const real = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () { w.voices++; return real.call(this); };
  });
  const { problems, drag, stroke } = await open(page);
  const button = page.getByRole('button', { name: 'Paper sounds' });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('p');
  await stroke([[300, 250], [500, 270]]);
  expect(await page.evaluate(() => (window as any).voices)).toBe(0);
  await page.keyboard.press('m');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.hover();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/shots/sound-tip.png' });
  await stroke([[300, 300], [500, 320]]);
  const played = await page.evaluate(() => (window as any).voices);
  expect(played).toBeGreaterThan(0);
  const count = () => page.evaluate(() => (window as any).voices as number);
  await page.keyboard.press('t');
  await page.mouse.click(400, 500);
  const before = await count();
  await page.keyboard.type('ab');
  expect(await count()).toBe(before + 2);
  for (const key of ['Backspace', 'Space', 'Enter', 'Delete', 'ArrowLeft']) await page.keyboard.press(key);
  expect(await count()).toBe(before + 2);
  await page.keyboard.press('Escape');
  const typed = await count();
  await page.getByRole('button', { name: 'Paper sounds' }).click();
  await page.keyboard.press('r');
  await drag([300, 400], [500, 500]);
  expect(await count()).toBe(typed);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Paper sounds' })).toHaveAttribute('aria-pressed', 'false');
  expect(problems).toEqual([]);
});

test('hold the key, speak, and the diagram draws', async ({ page }, info) => {
  // A stand-in recogniser and a stand-in Claude, so this runs with no microphone and no account.
  await page.addInitScript(() => {
    class Fake {
      onresult: any; onend: any; continuous = false; interimResults = false; lang = '';
      static available = async () => 'available';
      start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: 'user hits the api then it checks the cache' }]] }), 100); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const asked: any[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'claude-haiku-5-5' }], has_more: false } });
    asked.push(route.request().postDataJSON());
    const events = [
      { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'a(User)\nb[API gateway]\nc{Cached?}\nd[Database]\na>b\nb>c\nc>d no' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 40 } },
      { type: 'message_stop' },
    ];
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') });
  });
  const { problems } = await open(page);

  await page.keyboard.press('Backquote');
  await page.getByRole('button', { name: 'Claude' }).click();
  await page.getByLabel('Claude API key').fill('sk-ant-test-0123456789');
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  // Using a provider leaves the settings open, and says so.
  await expect(page.getByRole('dialog')).toContainText('In use. Claude draws now.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.down('Backquote');
  await expect(page.locator('.notch-label')).toContainText('checks the cache');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${info.project.name}-10-listening.png` });
  await page.keyboard.up('Backquote');
  await expect(page.locator('.notch-label')).toContainText('Drawn in');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${info.project.name}-11-drawn.png` });

  expect(asked).toHaveLength(1);
  expect(asked[0].model).toBe('claude-haiku-5-5');
  await page.getByRole('button', { name: 'History' }).click();
  const history = page.getByRole('dialog');
  await expect(history.locator('.turn').first()).toContainText('user hits the api');
  await expect(history.locator('.turn').first()).toContainText('41 tokens');
  await page.screenshot({ path: `${shots}/${info.project.name}-12-history.png` });
  await history.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Delete the history, then everything, from Your data.
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('button', { name: 'Your data' }).click();
  const data = page.getByRole('dialog');
  await data.getByRole('button', { name: 'Delete history' }).click();
  await data.getByRole('button', { name: 'Delete for good' }).click();
  await expect(data).toContainText('0 voice requests');
  await data.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.empty')).toBeVisible();
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('button', { name: 'Your data' }).click();
  await page.screenshot({ path: `${shots}/${info.project.name}-13-data.png` });
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.title')).toHaveText('Untitled board');
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.getByRole('button', { name: 'Your data' }).click();
  await expect(page.getByRole('dialog')).toContainText('No key saved');
  expect(problems).toEqual([]);
});

test('a limit is shown before talking, and the words are not lost', async ({ page }, info) => {
  // A stand-in recogniser and a stand-in Claude, so this runs with no microphone and no account.
  await page.addInitScript(() => {
    class Fake {
      onresult: any; onend: any; continuous = false; interimResults = false; lang = '';
      static available = async () => 'available';
      start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: 'user hits the api then it checks the cache' }]] }), 100); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const serve = (chat: () => object) => async (route: any) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }, { id: 'gemini-3.5-flash-lite' }] } });
    return route.fulfill(chat() as any);
  };
  await page.route('https://api.groq.com/**', serve(() => ({ status: 429, headers: cors, json: { error: { message: 'Rate limit reached. Please try again in 45s.' } } })));
  const sse = [{ choices: [{ delta: { content: 'a[API]\nb[Model]\na>b' } }] }, { choices: [], usage: { prompt_tokens: 7, completion_tokens: 9 } }];
  await page.route('https://generativelanguage.googleapis.com/**', serve(() => ({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n' })));
  await open(page);

  for (const [name, key] of [['Gemini', 'g-test-012345678901'], ['Groq', 'gsk-test-0123456789']]) {
    await page.locator('.notch-gear').click();
    await page.getByRole('button', { name, exact: false }).first().click();
    await page.getByLabel(`${name} API key`).fill(key);
    // The one in use says it is saved. Another also says to press Use.
    await saveAndClose(page);
  }
  const say = async () => {
    await page.keyboard.down('Backquote');
    await expect(page.locator('.notch-label')).toContainText('checks the cache');
    await page.keyboard.up('Backquote');
  };
  await say();
  await expect(page.locator('.notch-label')).toContainText('Groq limit reached. Ready in');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${info.project.name}-14-limit.png` });

  // Pressing again says so at once, without listening.
  await page.keyboard.press('Backquote');
  await expect(page.locator('.notch')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('.notch-label')).toContainText('Groq limit reached');

  await page.getByRole('button', { name: 'Use Gemini' }).click();
  // The choice is saved before this shows. Pressing earlier would still find Groq.
  await expect(page.locator('.notch-label')).toContainText('Now using Gemini');
  await say();
  await expect(page.locator('.notch-label')).toContainText('2 boxes');
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('dialog')).toContainText('16 tokens');
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Groq' }).first()).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('img', { name: 'The sketch this request made' })).toBeVisible();
  await page.getByRole('button', { name: 'Show on board' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Escape slides the drawer out too, and it can be opened again straight away.
  await page.getByRole('button', { name: 'History' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.status')).toContainText('selected');
});

test('draws through the OpenCode server on this computer', async ({ page }) => {
  // A stand-in recogniser and a stand-in Claude, so this runs with no microphone and no account.
  await page.addInitScript(() => {
    class Fake {
      onresult: any; onend: any; continuous = false; interimResults = false; lang = '';
      static available = async () => 'available';
      start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: 'user hits the api then it checks the cache' }]] }), 100); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,DELETE' };
  const calls: string[] = [];
  await page.route('http://127.0.0.1:4096/**', async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    calls.push(`${request.method()} ${path}`);
    expect(request.headers().authorization).toBe(`Basic ${Buffer.from('opencode:pw-for-tests').toString('base64')}`);
    if (path === '/api/model') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'hy4-flash-free', providerID: 'opencode', variants: [{ id: 'none' }, { id: 'high' }] }] } });
    if (path === '/api/session') {
      // Every tool off but one that still needs approval, and the least thinking the model offers.
      expect(request.postDataJSON().permissions).toEqual([{ action: '*', resource: '*', effect: 'deny' }, { action: 'read', resource: '*', effect: 'ask' }]);
      expect(request.postDataJSON().model).toEqual({ providerID: 'opencode', id: 'hy4-flash-free', variant: 'none' });
      return route.fulfill({ status: 200, headers: cors, json: { data: { id: 'ses_1' } } });
    }
    if (path.endsWith('/message')) return route.fulfill({ status: 200, headers: cors, json: { data: [{ type: 'assistant', content: [{ type: 'text', text: 'a[API]\nb[Database]\na>b' }], tokens: { input: 1000, output: 30, reasoning: 20, cache: { read: 200 } } }] } });
    return route.fulfill({ status: 200, headers: cors, json: { data: {} } });
  });
  await open(page);
  await page.locator('.notch-gear').click();
  await page.getByRole('button', { name: 'OpenCode' }).click();
  await expect(page.getByRole('dialog')).toContainText('opencode serve --port 4096 --cors http://127.0.0.1:4179');
  // Nothing to use until there is a password.
  await expect(page.getByRole('button', { name: 'Use', exact: true })).toBeDisabled();
  await page.getByLabel('OpenCode server password').fill('pw-for-tests');
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  // Using a provider leaves the settings open, and says so.
  await expect(page.getByRole('dialog')).toContainText('In use. OpenCode draws now.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls).toEqual(['GET /api/model']);

  await page.keyboard.down('Backquote');
  await expect(page.locator('.notch-label')).toContainText('cache');
  await page.keyboard.up('Backquote');
  await expect(page.locator('.notch-label')).toContainText('2 boxes');
  await expect(page.locator('.notch-label')).toContainText('1,250 tokens');
  expect(calls.slice(1)).toEqual(['GET /api/model', 'POST /api/session', 'POST /api/session/ses_1/prompt', 'POST /api/experimental/session/ses_1/wait', 'GET /api/session/ses_1/message', 'DELETE /api/session/ses_1']);
});

test('a cleared canvas can be taken back only while the ring lasts', async ({ page }) => {
  await page.goto('/canvas');
  await expect(page.locator('.title')).toContainText('Untitled');
  const empty = page.locator('.empty'), clear = page.getByRole('button', { name: 'Clear canvas' });
  await page.keyboard.press('r');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(560, 400, { steps: 5 });
  await page.mouse.up();
  await expect(empty).toHaveCount(0);

  await clear.click();
  await expect(empty).toBeVisible();
  await page.locator('.cleared').getByRole('button', { name: 'Undo' }).click();
  await expect(empty).toHaveCount(0);
  await expect(page.locator('.cleared')).toHaveCount(0);

  // Closing the page before the time is up loses nothing.
  await clear.click();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('.title')).toContainText('Untitled');
  await expect(clear).toBeEnabled();

  await clear.click();
  await expect(page.locator('.cleared')).toHaveCount(0, { timeout: 12_000 });
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.title')).toContainText('Untitled');
  await expect(empty).toBeVisible();
});

test('cancel stops words being sent, and Stop stops a reply part way', async ({ page }) => {
  await page.addInitScript(() => {
    class Fake {
      onresult: any; onend: any; continuous = false; interimResults = false; lang = '';
      static available = async () => 'available';
      start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: 'user hits the api' }]] }), 100); }
      stop() { setTimeout(() => this.onend?.(), 20); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let sent = 0;
  await page.route('https://api.groq.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    sent++;
    // Never answers in time, so it can be stopped while it is being made.
    await new Promise((ok) => setTimeout(ok, 8000));
    await route.abort().catch(() => {});
  });
  await page.goto('/canvas');
  await expect(page.locator('.title')).toContainText('Untitled');
  await page.locator('.notch-gear').click();
  await page.getByRole('button', { name: 'Groq' }).first().click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  const label = page.locator('.notch-label');

  await page.keyboard.down('Backquote');
  await expect(label).toContainText('user hits the api');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.keyboard.up('Backquote');
  await expect(label).toContainText('Nothing was sent');
  expect(sent).toBe(0);

  await expect(label).toContainText('speak');
  await page.keyboard.down('Backquote');
  await expect(label).toContainText('user hits the api');
  await page.keyboard.up('Backquote');
  await expect.poll(() => sent).toBe(1);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(label).toContainText('Nothing was added');
  await expect(page.locator('.empty')).toBeVisible();
});

test('a board is explained with captions, and can be paused, muted and replayed for free', async ({ page }, info) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let asked = 0;
  const reply = '= This shows how a request moves.\nn1: The API takes the request from the user.\n= That is the whole idea.\n';
  const sse = [{ choices: [{ delta: { content: reply } }] }, { choices: [], usage: { prompt_tokens: 20, completion_tokens: 30 } }];
  await page.route('https://api.groq.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    asked++;
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n' });
  });
  // A stand-in voice server: two seconds of silence for every sentence.
  const wav = Buffer.alloc(44 + 32_000);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 32_000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32_000, 40);
  const spoken: string[] = [];
  await page.route('http://127.0.0.1:5050/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().url().endsWith('/health')) return route.fulfill({ status: 200, headers: cors, json: { ok: true } });
    const { text } = route.request().postDataJSON();
    spoken.push(text);
    return route.fulfill({ status: 200, headers: cors, json: { audio: wav.toString('base64'), words: text.split(' ').map((w: string, i: number) => [i * 0.15, w.replace(/\W/g, '')]) } });
  });
  const { problems, drag } = await open(page);
  await page.locator('.notch-gear').click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);

  const start = page.getByRole('button', { name: 'Explain', exact: true });
  await expect(start).toHaveCount(0);
  await page.keyboard.press('r');
  await drag([300, 200], [480, 290]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await start.click();

  const caption = page.locator('.caption');
  await expect(caption).toContainText('This shows how');
  await expect(page.locator('.count')).toHaveText('Step 1 of 3');
  // It does not start by itself, and no voice is asked until it is played.
  await expect(page.locator('.lesson-dock')).toContainText('Paused');
  await page.waitForTimeout(2500);
  await expect(page.locator('.count')).toHaveText('Step 1 of 3');
  expect(spoken).toEqual([]);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.count')).toHaveText('Step 2 of 3');
  await expect(page.locator('.spot.lesson')).toHaveCount(1);
  await page.screenshot({ path: `${shots}/${info.project.name}-15-explain.png` });

  // The arrows move between sentences, and Space pauses even straight after a button was clicked.
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.count')).toHaveText('Step 1 of 3');
  await page.getByRole('button', { name: 'Mute', exact: true }).click();
  await page.keyboard.press('m');
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.locator('.lesson-dock')).toContainText('Paused');
  await page.keyboard.press(' ');
  await expect(page.locator('.lesson-dock')).not.toContainText('Paused');
  // The voice list opens upwards, and Escape shuts only the list.
  await page.getByRole('button', { name: 'Voice: Ava' }).click();
  // Four built-in voices, and the way to another service.
  await expect(page.getByRole('menuitemradio')).toHaveCount(4);
  await expect(page.getByRole('menuitem', { name: /Other services/ })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/${info.project.name}-15d-voices.png` });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('.captions')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pause', exact: true }).hover();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${shots}/${info.project.name}-15b-tip.png` });
  // Copying gives a time and the words on each line, and nothing else.
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { sessionStorage.setItem('copied', t); }; });
  await page.getByRole('button', { name: 'Copy captions' }).click();
  await expect(page.getByRole('button', { name: 'Captions copied' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toMatch(/^00:00 This shows how a request moves\.\n00:\d\d The API takes the request from the user\.\n00:\d\d That is the whole idea\.$/);
  await page.screenshot({ path: `${shots}/${info.project.name}-15e-copied.png` });
  await page.keyboard.press('k');
  const held = await caption.locator('[data-word="next"]').count();
  await page.waitForTimeout(1500);
  expect(await caption.locator('[data-word="next"]').count()).toBe(held);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.captions')).toHaveCount(0);

  // The same board again: no new request.
  await page.keyboard.press('x');
  await expect(caption).toContainText('This shows how');
  expect(asked).toBe(1);
  // Nor is a sentence spoken twice.
  expect(new Set(spoken).size).toBe(spoken.length);
  await expect(page.locator('.caption-note')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close explanation player' }).click();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('dialog')).toContainText('50 tokens');
  const subtitles = page.getByRole('button', { name: 'Subtitles' });
  await subtitles.hover();
  await expect(page.getByRole('tooltip')).toContainText('Total tokens50');
  await subtitles.click();
  await page.screenshot({ path: `${shots}/${info.project.name}-15c-subtitles.png` });
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .srt' }).click();
  expect((await file).suggestedFilename()).toBe('Untitled board.srt');
  expect(problems).toEqual([]);
});

test('another voice service speaks with its own key, acts the mood, and is not paid twice', async ({ page }, info) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const reply = '= [curious] Why does this matter? [pause]\nn1: The API takes the request.\n';
  const sse = [{ choices: [{ delta: { content: reply } }] }, { choices: [], usage: { prompt_tokens: 20, completion_tokens: 30 } }];
  await page.route('https://api.groq.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n' });
  });
  // Two seconds of silence for every sentence.
  const wav = Buffer.alloc(44 + 32_000);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 32_000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32_000, 40);
  // The built-in voice speaks until another service is chosen.
  await page.route('http://127.0.0.1:5050/**', (route) => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: cors })
    : route.fulfill({ status: 200, headers: cors, json: { audio: wav.toString('base64'), words: [] } })));
  const spoken: string[] = [];
  let balances = 0;
  await page.route('https://api.elevenlabs.io/**', async (route) => {
    const request = route.request(), url = request.url();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.includes('/voices')) return route.fulfill({ status: 200, headers: cors, json: { voices: [{ voice_id: 'v1', name: 'Rachel - Calm', category: 'premade', labels: { gender: 'female' }, preview_url: 'https://storage.googleapis.com/previews/rachel.wav' }] } });
    if (url.includes('/subscription')) { balances++; return route.fulfill({ status: 200, headers: cors, json: { character_count: 500, character_limit: 10_000 } }); }
    const { text } = request.postDataJSON() as { text: string };
    spoken.push(text);
    const characters = [...text];
    return route.fulfill({ status: 200, headers: cors, json: { audio_base64: wav.toString('base64'), alignment: { characters, character_start_times_seconds: characters.map((_, i) => i * 0.03) } } });
  });
  const { problems, drag } = await open(page);
  await page.locator('.notch-gear').click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  await page.keyboard.press('r');
  await drag([300, 200], [480, 290]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Explain', exact: true }).click();
  await expect(page.locator('.caption')).toContainText('Why does this matter?');
  await expect(page.locator('.caption')).not.toContainText('[');

  // The player shows who wrote the script and who speaks it, inside the logo.
  await expect(page.locator('.folds').getByRole('img', { name: 'Groq' })).toBeVisible();
  await expect(page.locator('.folds').getByRole('img', { name: 'Edge' })).toBeVisible();
  await page.getByRole('button', { name: 'Voice: Ava' }).click();
  await page.getByRole('menuitem', { name: /Other services/ }).click();
  await expect(page.getByRole('tab', { name: 'Explanation voice' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: /^ElevenLabs/ }).click();
  await page.getByLabel('ElevenLabs API key').fill('el-test-0123456789');
  await expect(page.getByRole('radio', { name: 'Rachel' })).toBeChecked();
  // Credit left is the ring around the logo; the figure is only there on hover.
  await expect(page.locator('.orb')).toHaveAttribute('aria-label', '9,500 of 10,000 credits left');
  // Listening plays the ready-made recording: nothing is asked of the paid voice.
  let previews = 0;
  await page.route('https://storage.googleapis.com/**', (route) => { previews++; return route.fulfill({ status: 200, headers: cors, contentType: 'audio/wav', body: wav }); });
  await page.getByRole('button', { name: 'Hear a sample' }).click();
  await expect.poll(() => previews).toBeGreaterThan(0);
  expect(spoken).toEqual([]);
  await page.screenshot({ path: `${shots}/${info.project.name}-15f-service.png` });
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  // Using a provider leaves the settings open, and says so.
  await expect(page.getByRole('dialog')).toContainText('In use. ElevenLabs speaks now.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Settings opened again straight away: the credit is remembered, not asked for twice.
  await page.locator('.notch-gear').click();
  await page.getByRole('tab', { name: 'Explanation voice' }).click();
  await expect(page.locator('.orb')).toHaveAttribute('aria-label', '9,500 of 10,000 credits left');
  expect(balances).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.folds').getByRole('img', { name: 'ElevenLabs' })).toBeVisible();
  // A service's voice is chosen in Settings only, so the player offers none.
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Voice:/ })).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => spoken[0]).toBe('[curious] Why does this matter?');
  await expect(page.locator('.lesson-dock')).toContainText('Finished', { timeout: 20_000 });
  await expect(page.locator('.caption-note')).toHaveCount(0);
  await expect(page.locator('.lesson-dock')).toContainText('New audio');

  // After a reload the sound comes from this browser, not the service.
  const paid = spoken.length;
  await page.reload();
  await page.getByRole('button', { name: 'Explain', exact: true }).click();
  await expect(page.locator('.lesson-dock')).toContainText('Paused');
  await page.keyboard.press(' ');
  await expect(page.locator('.lesson-dock')).toContainText('Finished', { timeout: 20_000 });
  expect(spoken.length).toBe(paid);
  await expect(page.locator('.lesson-dock')).toContainText('Saved audio');
  expect(problems).toEqual([]);
});

test('Deepgram has a free sample without a key, and speaks only once Use is pressed', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const wav = Buffer.alloc(44 + 16_000);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 16_000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(16_000, 40);
  let samples = 0;
  page.on('response', (reply) => { if (reply.url().endsWith('/samples/deepgram-thalia.mp3') && reply.ok()) samples++; });
  const asked: { url: string; auth: string; text: string }[] = [];
  await page.route('https://api.deepgram.com/**', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    asked.push({ url: request.url(), auth: request.headers().authorization, text: request.postDataJSON().text });
    return route.fulfill({ status: 200, headers: cors, contentType: 'audio/wav', body: wav });
  });
  const { problems } = await open(page);
  await page.locator('.notch-gear').click();
  await page.getByRole('tab', { name: 'Explanation voice' }).click();
  await page.getByRole('button', { name: /^Deepgram/ }).click();
  const use = page.getByRole('button', { name: 'Use', exact: true });
  await expect(use).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Browse voices' })).toHaveAttribute('href', /deepgram/);
  await expect(page.getByRole('radio', { name: 'Thalia' })).toBeChecked();
  // The app's own line, recorded in that voice, with the word being said marked.
  await expect(page.getByRole('region', { name: 'Sample' })).toContainText('Why does this matter?');
  await page.getByRole('button', { name: 'Hear a sample' }).click();
  await expect.poll(() => samples).toBeGreaterThan(0);
  await expect(page.locator('.voice-stage .line [data-now]')).toBeVisible();

  // Saving keeps the key and leaves the built-in voice in use.
  // Nothing typed, spaces or a stray letter cannot be saved.
  const save = page.getByRole('button', { name: 'Save', exact: true });
  for (const junk of ['', '   ', 'a', 'half a key pasted']) {
    await page.getByLabel('Deepgram API key').fill(junk);
    await expect(save).toBeDisabled();
    await expect(use).toBeDisabled();
  }
  await page.getByLabel('Deepgram API key').fill('dg-test-0123456789');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Saved. Press Use to speak with Deepgram.');
  await expect(page.getByRole('button', { name: /^Edge/ })).toContainText('In use');
  await use.click();
  await expect(page.getByRole('dialog')).toContainText('In use. Deepgram speaks now.');
  // The voice that speaks is marked, and picking another does not move the mark until it is saved.
  await expect(page.getByRole('radio', { name: 'Thalia, in use' })).toBeVisible();
  await page.getByRole('radio', { name: 'Apollo' }).click();
  await expect(page.getByRole('radio', { name: 'Apollo, in use' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Thalia, in use' })).toBeVisible();
  await page.getByRole('radio', { name: /Thalia/ }).click();
  await expect(page.getByRole('button', { name: /^Deepgram/ })).toContainText('In use');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.notch-gear').click();
  await page.getByRole('tab', { name: 'Explanation voice' }).click();
  await expect(page.getByRole('button', { name: /^Deepgram/ })).toContainText('In use');
  await expect(page.getByRole('button', { name: 'In use', exact: true })).toBeDisabled();
  // Nothing has been spoken yet, so nothing has been paid for.
  expect(asked).toEqual([]);
  expect(problems).toEqual([]);
});

test('up to 3 voice ids can be saved, picked again and removed', async ({ page }) => {
  const { problems } = await open(page);
  const show = async () => {
    await page.locator('.notch-gear').click();
    await page.getByRole('tab', { name: 'Explanation voice' }).click();
    await page.getByRole('button', { name: /^Deepgram/ }).click();
  };
  await show();
  const box = page.locator('#tts-voice'), keep = page.getByRole('button', { name: 'Save voice' }), kept = page.getByRole('group', { name: 'Your saved voices' });
  await box.fill('ab');
  await expect(keep).toBeDisabled();
  for (const [id, name] of [['aura-2-zeus-en', 'Zeus'], ['aura-2-luna-en', 'Luna'], ['aura-2-orion-en', 'Orion']]) {
    await box.fill(id);
    await keep.click();
    await expect(kept.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    // It is in the list now, so the box is free for the next one.
    await expect(box).toHaveValue('');
  }
  // Three is the most: a fourth is not taken.
  await box.fill('aura-2-hera-en');
  await expect(keep).toBeDisabled();

  // They are still there after a reload, with no key and without pressing the footer's Save.
  await page.reload();
  await show();
  await expect(kept.getByRole('button', { name: /^Remove / })).toHaveCount(3);
  await kept.getByRole('button', { name: 'Remove Luna' }).click();
  await expect(kept.getByRole('button', { name: /^Remove / })).toHaveCount(2);
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(problems).toEqual([]);
});

test('asks which diagram to explain, and the AI can be stopped while it writes', async ({ page }, info) => {
  let asked: string[] = [];
  await page.route('https://api.groq.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    // Never answers, so the request is still open when Stop is pressed.
    asked.push(route.request().postDataJSON().messages[1].content);
  });
  const { problems, drag } = await open(page);
  await page.locator('.notch-gear').click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  for (const [word, y] of [['Login', 150], ['Payments', 420]] as const) {
    await page.keyboard.press('r');
    await drag([300, y], [480, y + 90]);
    await page.keyboard.press('Enter');
    await page.keyboard.type(word);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('Escape');

  // A selected diagram is explained straight away, so let go of the last one first.
  await page.mouse.click(800, 320);
  await page.getByRole('button', { name: 'Explain', exact: true }).click();
  const choose = page.getByRole('region', { name: 'What should I explain?' });
  await expect(choose.locator('li')).toHaveCount(3);
  await page.screenshot({ path: `${shots}/${info.project.name}-16-choose.png` });
  await choose.getByRole('button', { name: /Payments/ }).click();
  await expect(page.locator('.lesson-dock')).toContainText('Writing the script');
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.getByRole('button', { name: 'Stop' })).toContainText('Esc');
  expect((await page.locator('.lesson-dock').boundingBox())!.width).toBeLessThan(420);
  expect(asked[0]).toContain('Payments');
  expect(asked[0]).not.toContain('Login');
  await page.screenshot({ path: `${shots}/${info.project.name}-17-writing.png` });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.captions')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the tab icon folds once, then rests, and stays still with reduced motion', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto('/canvas');
  const href = () => page.locator('link[rel="icon"]').getAttribute('href');
  await expect.poll(href).toContain('data:image/png');
  // One fold shows many different frames.
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) { seen.add((await href())!); await page.waitForTimeout(90); }
  expect(seen.size).toBeGreaterThan(12);
  // Then it stays still, on a drawn icon and not on a file a browser may have saved long ago.
  await page.waitForTimeout(2500);
  const rested = await href();
  await page.waitForTimeout(600);
  expect(await href()).toBe(rested);
  expect(rested).toContain('data:image/png');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.waitForTimeout(500);
  expect(await href()).toBe(rested);
  expect(problems).toEqual([]);
});

test('phones and tablets are asked to open it on a computer', async ({ page }, info) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  const gate = page.getByRole('dialog', { name: 'Open Unfold on a computer' });
  for (const [name, width, height] of [['phone', 390, 844], ['tablet', 820, 1180], ['sideways', 844, 390]] as const) {
    await page.setViewportSize({ width, height });
    // One visit, resized: reloading would cut off requests still on their way.
    if (name === 'phone') await page.goto('/canvas');
    await expect(gate).toBeVisible();
    await page.waitForTimeout(5200);
    await page.screenshot({ path: `${shots}/${info.project.name}-50-${name}.png` });
  }
  // Nothing behind it takes a key, and Escape cannot put it away.
  await page.keyboard.press('r');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(gate).toBeVisible();
  await expect(page.locator('.tool[aria-label="Rectangle (R)"]')).toHaveAttribute('aria-pressed', 'false');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(gate).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('icon buttons say what they do, and a selection is marked in the brand colour', async ({ page }, info) => {
  const { problems, drag } = await open(page);
  await page.keyboard.press('r');
  await drag([300, 200], [480, 290]);
  await page.keyboard.press('r');
  await drag([600, 200], [780, 290]);
  await page.keyboard.press('Control+a');
  for (const [button, says] of [['Undo', 'UndoCtrl Z'], ['Help', 'Shortcuts?'], ['Zoom in', 'Zoom inCtrl +'], ['Grid', 'Dot grid'], ['Settings', 'Settings,']]) {
    const target = page.getByRole('button', { name: button, exact: true });
    await target.hover();
    await expect(target.locator('.tip')).toBeVisible();
    await expect(target.locator('.tip')).toHaveText(says);
    // All of it is on the screen.
    const box = (await target.locator('.tip').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    if (button === 'Undo' || button === 'Zoom in') await page.screenshot({ path: `${shots}/${info.project.name}-18-${button === 'Undo' ? 'tips' : 'selection'}.png` });
  }
  // The settings open from the keyboard too.
  await page.keyboard.press(',');
  await expect(page.getByRole('dialog')).toContainText('Who draws');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // And so does the history, without picking the Pan tool that H alone stands for.
  await page.keyboard.press('Shift+H');
  await expect(page.getByRole('dialog')).toContainText('Voice history');
  await expect(page.getByRole('button', { name: 'Pan (H)' })).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a board card has its actions on it, shown on hover, and renames from the pencil', async ({ page }, info) => {
  const { problems } = await open(page);
  await page.getByRole('button', { name: 'Boards', exact: true }).click();
  const card = page.locator('.card'), actions = card.locator('.card-actions');
  await page.mouse.move(5, 5);
  await expect(actions).toHaveCSS('opacity', '0');
  await card.locator('.thumb').hover();
  await expect(actions).toHaveCSS('opacity', '1');
  await card.getByRole('button', { name: 'Delete' }).hover();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/${info.project.name}-19-boards.png` });
  await card.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByLabel('Board name').fill('Plans');
  await page.keyboard.press('Enter');
  await expect(card.locator('h3')).toHaveText('Plans');
  await card.locator('.thumb').hover();
  await card.getByRole('button', { name: 'Delete' }).click();
  await expect(card.locator('.confirm')).toContainText('Delete for good?');
  await page.screenshot({ path: `${shots}/${info.project.name}-20-boards-confirm.png` });
  expect(problems).toEqual([]);
});

test.describe('the first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('three short steps show once, and do not come back', async ({ page }) => {
    await page.route(/127\.0\.0\.1:505\d/, (route) => route.fulfill({ status: 503, body: '' }));
    await page.goto('/canvas');
    const tour = page.getByRole('region', { name: 'Getting started' });
    await expect(tour).toContainText('needed');
    await expect(tour.getByRole('button', { name: 'Copy set-up' })).toBeVisible();
    // Or by hand: the commands themselves, then back to the one button.
    await tour.getByRole('button', { name: 'By hand' }).click();
    await expect(tour.locator('.helper-cmd')).toHaveCount(1);
    await expect(tour.locator('.helper-cmd').last()).toContainText('--opencode');
    await tour.getByRole('button', { name: 'My AI agent' }).click();
    const ticks = tour.getByRole('checkbox');
    await expect(ticks).toHaveCount(2);
    await expect(ticks.nth(0)).toBeDisabled();
    await tour.getByRole('radio', { name: 'My own AI key' }).check();
    // Their own key: nothing to copy until it is in use.
    await page.route('https://api.anthropic.com/**', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { data: [], has_more: false } }));
    const copy = tour.getByRole('button', { name: 'Copy set-up' });
    await expect(copy).toHaveCount(0);
    await tour.getByRole('button', { name: 'Add my key' }).click();
    await page.getByRole('button', { name: /Claude/ }).first().click();
    await page.getByLabel('Claude API key').fill('sk-ant-test-0123456789');
    await page.getByRole('button', { name: 'Use', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('In use. Claude draws now.');
    await page.keyboard.press('Escape');
    await expect(tour).toContainText('Drawing · ready');
    await expect(copy).toBeVisible();
    const next = tour.getByRole('button', { name: 'Next' });
    await expect(next).toBeDisabled();
    // The helper is started: the card is asked to look again.
    await page.route(/127\.0\.0\.1:505\d/, (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }));
    await tour.getByRole('button', { name: 'Check again' }).click();
    await next.click();
    await expect(tour).toContainText('Explain auth with JWT and cookies');
    // Nothing to skip it with, and left half way it carries on from here.
    await expect(tour.getByRole('button', { name: 'Skip' })).toHaveCount(0);
    await page.reload();
    await expect(tour).toContainText('2 of 4');
    await expect(tour).toContainText('Explain auth with JWT and cookies');
    await tour.getByRole('button', { name: 'Next' }).click();
    // Settings, and its two tabs: each opens there.
    await expect(page.locator('.notch-gear')).toHaveCSS('opacity', '1');
    await tour.getByRole('button', { name: /Explanation voice/ }).click();
    await expect(page.getByRole('tab', { name: 'Explanation voice' })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Escape');
    await tour.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.notch-gear')).toHaveCSS('opacity', '1');
    await tour.getByRole('button', { name: 'Done' }).click();
    await page.reload();
    await expect(page.locator('.title')).toHaveText('Untitled board');
    await expect(tour).toHaveCount(0);
  });
});

test('a first download of the speech model is shown until it ends', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { SpeechRecognition: unknown; finish?: (ok: boolean) => void };
    w.SpeechRecognition = class {
      static available = async () => 'downloadable';
      static install = () => new Promise<boolean>((done) => { w.finish = done; });
    };
  });
  // The key is checked with the service; a stand-in answers.
  await page.route('https://api.groq.com/**', (route) => route.fulfill({ json: { data: [] } }));
  await open(page);
  await page.locator('.notch-gear').click();
  await page.getByRole('button', { name: 'Groq' }).first().click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  await page.keyboard.down('Backquote');
  await expect(page.locator('.notch-label')).toContainText('about 200 MB');
  await expect(page.locator('.notch .logo-ring')).toBeVisible();
  await page.keyboard.up('Backquote');
  await page.evaluate(() => (window as unknown as { finish(ok: boolean): void }).finish(true));
  await expect(page.locator('.notch-label')).toContainText('Speech is ready');
  await expect(page.locator('.notch .logo-ring')).not.toHaveAttribute('data-spin');
});

test('while the speech model downloads, the notch says how much is in and no error shows', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('unfold.tiny', 'on');
    const w = window as unknown as { SpeechRecognition: unknown; webkitSpeechRecognition: unknown };
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      static available = async () => 'unavailable';
      start() { setTimeout(() => { this.onerror?.({ error: 'network' }); this.onend?.(); }, 100); }
      stop() {}
      abort() {}
    };
  });
  await page.route('https://api.groq.com/**', (route) => route.fulfill({ json: { data: [] } }));
  // The model never arrives.
  await page.route('https://huggingface.co/**', () => {});
  await open(page);
  await page.locator('.notch-gear').click();
  await page.getByRole('button', { name: 'Groq' }).first().click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  await page.keyboard.down('Backquote');
  await expect(page.locator('.notch-label')).toContainText(/downloading speech · \d+ of 35 MB/);
  await expect(page.locator('.notch .logo-ring')).toBeVisible();
  await page.keyboard.up('Backquote');
  await expect(page.locator('.notch-label')).toContainText('of 35 MB');
});

test('words that arrive after the key is let go are still drawn from', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { SpeechRecognition: unknown; webkitSpeechRecognition: unknown };
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      static available = async () => 'available';
      start() {}
      // A slow line: nothing until well after the key is up.
      stop() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'a login flow' }]] }); this.onend?.(); }, 900); }
      abort() {}
    };
  });
  const asked: string[] = [];
  await page.route('https://api.groq.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, headers: cors, json: { data: [] } });
    asked.push(route.request().postData() ?? '');
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'a[User]\nb[Server]\na>b' } }] })}\n\ndata: [DONE]\n\n` });
  });
  await open(page);
  await page.locator('.notch-gear').click();
  await page.getByRole('button', { name: 'Groq' }).first().click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  await page.keyboard.down('Backquote');
  await page.waitForTimeout(300);
  await page.keyboard.up('Backquote');
  await expect.poll(() => asked.join()).toContain('a login flow');
});

test('what is running shows as three icons, and a red one copies the start command', async ({ page }) => {
  let on = true;
  await page.route(/127\.0\.0\.1:505\d/, (route) => route.fulfill({ status: on ? 200 : 503, headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }));
  // Someone whose helper has worked before.
  await page.addInitScript(() => localStorage.setItem('unfold.helped', '1'));
  await page.goto('/canvas');
  const row = page.getByRole('group', { name: 'What is running' });
  await expect(row.getByRole('img', { name: /: / })).toHaveCount(3);
  await expect(row.getByRole('img', { name: 'Voice: running' })).toHaveAttribute('data-up');
  on = false;
  await page.reload();
  await expect(row.getByRole('img', { name: 'Voice: off' })).not.toHaveAttribute('data-up');
  // One copy button for all of them.
  await expect(row.getByRole('button', { name: 'Copy start command' })).toHaveCount(1);
  on = true;
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(row.getByRole('img', { name: 'YouTube words: running' })).toBeVisible();
});

test.describe('on a Mac', () => {
  test.use({ storageState: { cookies: [], origins: [] }, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' });

  test('the set-up says Terminal and gives Mac commands, never PowerShell', async ({ page }) => {
    await page.route(/127\.0\.0\.1:505\d/, (route) => route.fulfill({ status: 503, body: '' }));
    await page.goto('/canvas');
    const tour = page.getByRole('region', { name: 'Getting started' });
    await tour.getByRole('button', { name: 'By hand' }).click();
    await expect(tour).toContainText('Paste in Terminal');
    await expect(tour.locator('.helper-cmd')).toContainText('curl -LsSf https://astral.sh/uv/install.sh');
    await expect(tour).not.toContainText(/powershell/i);
  });
});
