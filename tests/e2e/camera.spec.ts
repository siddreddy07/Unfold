import { expect, test } from '@playwright/test';

const shots = 'test-results/shots';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

test('a big diagram is looked at closer while it is explained, and the view comes back after', async ({ page }, info) => {
  const reply = '= This shows how a request moves.\nn1: The API takes the request.\n= That is the whole idea.\n';
  const sse = [{ choices: [{ delta: { content: reply } }] }, { choices: [], usage: { prompt_tokens: 20, completion_tokens: 30 } }];
  await page.route('https://api.groq.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n' });
  });
  // No voice server: the captions play by themselves.
  await page.route('http://127.0.0.1:5050/**', (route) => route.abort());
  await page.goto('/canvas');
  await expect(page.locator('.title')).toHaveText('Untitled board');
  await page.locator('.notch-gear').click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Saved')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const paper = (await page.locator('.paper').boundingBox())!;
  const drag = async (a: [number, number], b: [number, number]) => {
    await page.mouse.move(paper.x + a[0], paper.y + a[1]); await page.mouse.down();
    await page.mouse.move(paper.x + b[0], paper.y + b[1], { steps: 8 }); await page.mouse.up();
  };
  // Zoomed out, so two boxes far apart on the screen make a diagram too big to read at full size.
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+-');
  for (const [word, x] of [['API', 80], ['Model', 900]] as const) {
    await page.keyboard.press('r');
    await drag([x, 220], [x + 140, 290]);
    await page.keyboard.press('Enter');
    await page.keyboard.type(word);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('a');
  await drag([222, 255], [898, 255]);
  await page.keyboard.press('Escape');
  await page.mouse.click(paper.x + 640, paper.y + 450);
  await page.screenshot({ path: `${shots}/${info.project.name}-18-drawn.png` });

  const zoom = () => page.evaluate(() => new Promise<number>((done) => {
    const open = indexedDB.open('handboard');
    open.onsuccess = () => {
      const get = open.result.transaction('boards').objectStore('boards').getAll();
      get.onsuccess = () => { open.result.close(); done(Math.round(get.result[0].view.zoom * 1000) / 1000); };
    };
  }));
  const drawn = Math.round((1 / 1.2 ** 4) * 1000) / 1000;
  await expect.poll(zoom).toBe(drawn);

  await page.getByRole('button', { name: 'Explain', exact: true }).click();
  await expect(page.locator('.count')).toHaveText('Step 1 of 3');
  // It opens paused, so each step stays until it is moved on by hand.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.count')).toHaveText('Step 2 of 3');
  // The box was 140px wide. The whole diagram would show it a little smaller; the lesson comes 60% closer.
  const spot = page.locator('.spot.lesson');
  await expect.poll(async () => Math.round((await spot.boundingBox())?.width ?? 0)).toBeGreaterThan(240);
  await page.waitForTimeout(900);
  const at = (await spot.boundingBox())!;
  expect(at.width).toBeLessThan(310);
  expect(Math.abs(at.x + at.width / 2 - (paper.x + paper.width / 2))).toBeLessThan(6);
  await page.screenshot({ path: `${shots}/${info.project.name}-18-closer.png` });
  // The view is saved a moment after it moves.
  await expect.poll(zoom).toBeGreaterThan(drawn * 1.4);
  const close = await zoom();

  await page.keyboard.press('ArrowRight');
  await expect.poll(zoom).toBeLessThan(close / 1.5);
  await page.screenshot({ path: `${shots}/${info.project.name}-19-whole.png` });
  await page.keyboard.press('ArrowLeft');
  await expect.poll(zoom).toBe(close);
  await page.keyboard.press('Escape');
  await expect(page.locator('.captions')).toHaveCount(0);
  await expect.poll(zoom).toBe(drawn);
});
