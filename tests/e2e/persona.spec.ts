import { expect, test } from '@playwright/test';

const shots = 'test-results/shots';
const words = 'Okay so, here is the thing. You know how you stand in a queue at a shop? '.repeat(30);
const teacher = (id: string, name: string, style: 'bauhaus' | 'pixels') => ({
  id, name, face: { style, pick: 0 }, createdAt: 1, updatedAt: 1,
  video: { id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Queues explained with a coffee shop', channel: 'Sample channel', seconds: 754 },
  transcript: { text: words, language: 'en', how: 'auto' },
});

/** The teachers dialog, opened from the top bar. */
async function openCreases(page: import('@playwright/test').Page) {
  // The app asks whether the helper on this computer is running. None is, in tests, so one stands in.
  await page.route(/127\.0\.0\.1:505[01]\/health$/, (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { ok: true } }));
  await page.getByRole('button', { name: /^Creases/ }).click();
  await expect(page.getByRole('dialog', { name: 'Creases' })).toBeVisible();
}
async function reload(page: import('@playwright/test').Page) {
  await page.reload();
  await openCreases(page);
}

/** Puts teachers straight into storage, as the pipeline would have. */
async function seed(page: import('@playwright/test').Page, teachers: object[]) {
  // Reloading before the first board is saved would open the boards list over everything.
  await expect(page.locator('.save')).toHaveText('Saved');
  // "Saved" can show a moment before the app has noted which board was open.
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((done) => {
    const open = indexedDB.open('handboard');
    open.onsuccess = () => {
      const get = open.result.transaction('settings').objectStore('settings').get('lastBoard');
      get.onsuccess = () => { open.result.close(); done(!!get.result?.value); };
    };
  }))).toBe(true);
  await page.evaluate((list) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('handboard');
    open.onsuccess = () => {
      const tx = open.result.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({ key: 'teachers', value: { teachers: list, picked: (list[0] as { id: string }).id } });
      tx.oncomplete = () => { open.result.close(); done(); };
      tx.onerror = () => fail(tx.error);
    };
  }), teachers);
  await reload(page);
}

/** Saves the settings, which stay open, then closes them. */
async function saveAndClose(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Saved.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('teachers are chosen, edited and deleted, and stay after a reload', async ({ page }, info) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto('/canvas');
  await openCreases(page);
  await expect(page.getByRole('button', { name: 'Add a Crease' })).toBeVisible();
  await page.screenshot({ path: `${shots}/${info.project.name}-30-empty.png` });

  await page.getByRole('button', { name: 'Add a Crease' }).click();
  const dialog = page.getByRole('dialog', { name: 'New Crease' }), create = dialog.getByRole('button', { name: 'Create Crease' });
  await dialog.getByLabel('YouTube video').fill('https://example.com/x');
  await expect(dialog).toContainText('That is not a YouTube video address.');
  await expect(create).toBeDisabled();
  await dialog.getByLabel('YouTube video').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await dialog.getByLabel('Name').fill('Maya');
  await dialog.getByRole('button', { name: 'Pixels face 2' }).click();
  await expect(create).toBeEnabled();
  await page.screenshot({ path: `${shots}/${info.project.name}-31-new.png` });
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);

  await seed(page, [teacher('a', 'Maya', 'bauhaus'), teacher('b', 'Ravi', 'pixels')]);
  await expect(page.getByRole('region', { name: 'How Maya teaches' })).toBeVisible();
  await page.screenshot({ path: `${shots}/${info.project.name}-32-two.png` });
  await page.getByRole('button', { name: /Ravi/, pressed: false }).first().click();
  await reload(page);
  await expect(page.getByRole('region', { name: 'How Ravi teaches' })).toBeVisible();

  await page.getByRole('button', { name: 'Edit Ravi' }).click();
  await page.getByRole('dialog', { name: 'Edit Ravi' }).getByLabel('Name').fill('Ravi K');
  await page.getByRole('dialog', { name: 'Edit Ravi' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'How Ravi K teaches' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete Ravi K' }).click();
  await page.locator('.sure').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('region', { name: 'How Maya teaches' })).toBeVisible();

  // The style card, written by a stand-in AI.
  const card = { opening: 'Starts with a question.', address: 'Says "you know" a lot.', explaining: 'Uses a shop.', rhythm: 'Short.', closing: 'Sums up.', phrases: ['okay so', 'you know', 'never said'], samples: ['Okay so, here is the thing.'] };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  // Saving a key asks for the model list first, which is a plain reply, not a stream.
  await page.route('https://api.groq.com/**', (route) => route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: cors })
    : route.request().method() === 'GET'
    ? route.fulfill({ status: 200, headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } })
    : route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(card) } }] })}\n\ndata: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 3200, completion_tokens: 600 } })}\n\ndata: [DONE]\n\n` }));
  const style = page.getByRole('region', { name: 'How Maya teaches' });
  await style.getByRole('button', { name: 'Read their style' }).click();
  await expect(style).toContainText('Add a Groq key first.');
  await style.getByRole('button', { name: 'AI settings' }).click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  const keys = page.getByRole('dialog').last();
  await keys.getByRole('button', { name: 'Save' }).click();
  await expect(keys).toContainText('Saved.');
  await page.keyboard.press('Escape');
  // Closing the settings leaves the teachers open.
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await style.getByRole('button', { name: 'Read their style' }).click();
  // Closing the window leaves the reading going.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText("Maya's style is read.")).toBeVisible();
  await openCreases(page);
  await expect(style).toContainText('Starts with a question.');
  await expect(style).toContainText('3,800 tokens');
  await expect(style.getByRole('link', { name: 'Queues explained with a coffee shop' })).toBeVisible();
  await expect(style.getByRole('list', { name: 'Videos' })).toContainText('Sample channel');
  await expect(style).toContainText('510 words');
  await expect(page.getByRole('dialog')).not.toContainText('stand in a queue');
  await expect(style.locator('.phrases li')).toHaveCount(2, { timeout: 20_000 });
  await style.getByRole('button', { name: 'Remove “you know”' }).click();
  await expect(style.locator('.phrases li')).toHaveCount(1);
  await reload(page);
  await expect(style.locator('.phrases li')).toHaveCount(1);
  await style.screenshot({ path: `${shots}/${info.project.name}-34-style.png` });

  // One more video of theirs is learned from, listed, and can be taken out.
  const asked: string[] = [];
  await standIn(page, 600, asked);
  await reload(page);
  await style.getByLabel('Another video of theirs').fill('https://vimeo.com/123');
  await expect(style).toContainText('Only YouTube videos work here.');
  await style.getByLabel('Another video of theirs').fill('https://youtu.be/aaaaaaaaaaa');
  await style.getByLabel('Another video of theirs').press('Enter');
  const videos = style.getByRole('list', { name: 'Videos' }).getByRole('listitem');
  await expect(videos).toHaveCount(2);
  await expect(style.getByLabel('Another video of theirs')).toHaveAttribute('placeholder', /2 of 3/);
  expect(asked).toEqual(['aaaaaaaaaaa']);
  await expect(style.locator('.phrases li')).toHaveCount(2, { timeout: 20_000 });
  // Any part of a card opens its video; the bin keeps to itself, with a tooltip.
  expect(await videos.first().evaluate((li) => { const r = li.getBoundingClientRect(); return document.elementFromPoint(r.right - 20, r.bottom - 8)?.tagName; })).toBe('A');
  await videos.nth(1).getByRole('button', { name: /^Remove the video/ }).hover();
  await expect(videos.nth(1).locator('.tip', { hasText: 'Remove video' })).toBeVisible();
  await style.screenshot({ path: `${shots}/${info.project.name}-36-videos.png` });
  // Even the first can go; what the other taught stays.
  await videos.first().getByRole('button', { name: /^Remove the video/ }).click();
  await videos.first().getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(videos).toHaveCount(1);
  await expect(videos.first().getByRole('link', { name: 'Queues', exact: true })).toBeVisible();
  await expect(style.locator('.phrases li')).toHaveCount(2);
  // The card read from two videos is put back as it was, for the checks below.
  await style.getByRole('button', { name: 'Remove “you know”' }).click();

  // The user's own rules are kept with the teacher.
  const rules = page.getByRole('region', { name: 'Your rules for Maya' });
  for (const rule of ['Never say guys', 'Use short sentences', 'never say GUYS']) {
    await rules.getByLabel('New rule').fill(rule);
    await rules.getByLabel('New rule').press('Enter');
  }
  await expect(rules.locator('li')).toHaveCount(2);
  await rules.getByRole('button', { name: 'Remove “Use short sentences”' }).click();
  await reload(page);
  await expect(rules.locator('li')).toHaveText(['Never say guysRemove']);
  await expect(style.locator('.phrases li')).toHaveCount(1);
  await rules.screenshot({ path: `${shots}/${info.project.name}-35-rules.png` });

  // Three is the most: no seat asks for a fourth.
  await seed(page, [teacher('a', 'Maya', 'bauhaus'), teacher('b', 'Ravi', 'pixels'), teacher('c', 'Lena', 'bauhaus')]);
  await expect(page.locator('.seat')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Add a Crease' })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/${info.project.name}-33-three.png` });
  expect(problems).toEqual([]);
});

/** Stands in for YouTube (oEmbed and player) and the caption helper. */
async function standIn(page: import('@playwright/test').Page, seconds: number, asked: string[]) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('https://www.youtube.com/oembed**', (route) => route.fulfill({ headers: cors, json: { title: 'Queues', author_name: 'Sample' } }));
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><script>addEventListener('message', (e) => e.source.postMessage(JSON.stringify({ event: 'initialDelivery', info: { duration: ${seconds}, videoData: { isLive: false, isPlayable: true } } }), e.origin));</script>`,
  }));
  // fetch is replaced in the page: not every browser lets a preflighted request be routed.
  await page.exposeFunction('asked', (id: string) => asked.push(id));
  await page.addInitScript(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).startsWith('http://127.0.0.1:5051/')) return real(input, init);
      if (String(input).endsWith('/health')) return Response.json({ ok: true });
      // Slow enough to be seen working.
      await new Promise((ok) => setTimeout(ok, 2500));
      await (window as unknown as { asked(id: string): Promise<void> }).asked(JSON.parse(init!.body as string).id);
      return Response.json({ text: 'Okay so, um, here is the thing, you know? '.repeat(8), language: 'en', auto: false });
    };
  });
}

async function create(page: import('@playwright/test').Page) {
  await page.goto('/canvas');
  await openCreases(page);
  await page.getByRole('button', { name: 'Add a Crease' }).click();
  const dialog = page.getByRole('dialog', { name: 'New Crease' });
  await dialog.getByLabel('YouTube video').fill('https://youtu.be/dQw4w9WgXcQ');
  await dialog.getByLabel('Name').fill('Maya');
  await dialog.getByRole('button', { name: 'Create Crease' }).click();
  return dialog;
}

test('a teacher is learned from captions, with no key (YouTube and the helper stood in for)', async ({ page }, info) => {
  const asked: string[] = [];
  await standIn(page, 60, asked);
  const form = await create(page);
  // The form closes at once and the seat shows the work going on.
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Your Creases' }).getByRole('progressbar', { name: 'Learning Maya' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Getting their captions');
  await page.screenshot({ path: `${shots}/${info.project.name}-38-learning.png` });
  // Leaving does not stop it.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Creases: learning Maya' })).toBeVisible();
  await expect(page.locator('.toast')).toContainText('Maya is ready to teach.');
  await openCreases(page);
  const learned = page.getByRole('region', { name: 'How Maya teaches' });
  await expect(learned.getByRole('link', { name: 'Queues' })).toBeVisible();
  await expect(learned).toContainText('72 words');
  await expect(learned.getByRole('button', { name: 'Read their style' })).toBeVisible();
  expect(asked).toEqual(['dQw4w9WgXcQ']);
});

test('a video over 15 minutes is refused before its captions are asked for', async ({ page }) => {
  const asked: string[] = [];
  await standIn(page, 901, asked);
  await create(page);
  await expect(page.getByRole('dialog', { name: 'Creases' }).getByRole('alert')).toContainText('longer than 15 minutes');
  expect(asked).toEqual([]);
});

test('Explain on the board talks like the chosen teacher, and the usual way without one', async ({ page }, info) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const prompts: string[] = [];
  await page.route('https://api.groq.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().method() === 'GET') return route.fulfill({ headers: cors, json: { data: [{ id: 'openai/gpt-oss-120b' }] } });
    prompts.push(route.request().postDataJSON().messages[0].content);
    return route.fulfill({ headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ delta: { content: '= Okay so, look.\n' } }] })}\n\ndata: [DONE]\n\n` });
  });
  await page.goto('/canvas');
  await page.locator('.notch-gear').click();
  await page.getByLabel('Groq API key').fill('gsk-test-0123456789');
  await saveAndClose(page);
  const card = { opening: 'Starts with a question.', address: '', explaining: '', rhythm: '', closing: '', phrases: [{ text: 'okay so', count: 9 }], samples: [] };
  await seed(page, [{ ...teacher('a', 'Maya', 'bauhaus'), card, rules: ['Never say guys'] }]);
  // Let the dialog finish fading in.
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${shots}/${info.project.name}-36-room.png` });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.press('r');
  await page.mouse.move(300, 250);
  await page.mouse.down();
  await page.mouse.move(520, 340, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await page.keyboard.press('x');
  await expect(page.locator('.caption')).toContainText('Okay so');
  await expect(page.locator('.lesson-dock')).toContainText('Like Maya');
  expect(prompts[0]).toContain('Starts with a question.');
  expect(prompts[0]).toContain('"okay so"');
  expect(prompts[0]).toContain('- Never say guys');
  await page.screenshot({ path: `${shots}/${info.project.name}-37-like.png` });
  await page.keyboard.press('Escape');

  // A new rule does not pay for the script again, and nor does losing the saved copy: History has it.
  await openCreases(page);
  const rules = page.getByRole('region', { name: 'Your rules for Maya' });
  await rules.getByLabel('New rule').fill('Speak slowly');
  await rules.getByLabel('New rule').press('Enter');
  await expect(rules.locator('li')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => new Promise<void>((done) => {
    const open = indexedDB.open('handboard');
    open.onsuccess = () => {
      const tx = open.result.transaction('settings', 'readwrite'), store = tx.objectStore('settings');
      store.getAllKeys().onsuccess = (e) => { for (const key of (e.target as IDBRequest<string[]>).result) if (key.startsWith('script:')) store.delete(key); };
      tx.oncomplete = () => { open.result.close(); done(); };
    };
  }));
  await page.locator('.paper').focus();
  await page.keyboard.press('x');
  await expect(page.locator('.caption')).toContainText('Okay so');
  expect(prompts).toHaveLength(1);
  await page.keyboard.press('Escape');

  // Choosing the chosen one again means nobody: the usual prompt, and a new script.
  await openCreases(page);
  await page.getByRole('button', { name: /Maya/, pressed: true }).first().click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Creases', exact: true })).toBeVisible();
  // Scripts are spaced 8 seconds apart.
  await page.waitForTimeout(8200);
  await page.locator('.paper').focus();
  await page.keyboard.press('x');
  await expect.poll(() => prompts.length).toBe(2);
  expect(prompts[1]).not.toContain('Maya');
  expect(prompts[1]).not.toContain('manner of one particular teacher');
  await expect(page.locator('.lesson-dock')).not.toContainText('Like');
});

test('scrolled, the three teachers sit in the header and can be switched there', async ({ page }, info) => {
  const card = { opening: 'Starts with a question.', address: 'Says "you know" a lot.', explaining: 'Uses a shop.', rhythm: 'Short.', closing: 'Sums up.', phrases: [{ text: 'okay so', count: 9 }], samples: ['Okay so, here is the thing.'] };
  await page.goto('/canvas');
  await seed(page, [{ ...teacher('a', 'Maya', 'bauhaus'), card }, { ...teacher('b', 'Ravi', 'pixels'), card }, teacher('c', 'Lena', 'bauhaus')]);
  const dialog = page.getByRole('dialog', { name: 'Creases' });
  const bar = dialog.locator('.mini'), seats = dialog.locator('.seats > .seat');
  const scroll = async (to: number) => {
    await dialog.evaluate((d, y) => { d.scrollTop = y; }, to);
    await page.waitForTimeout(150);
  };
  const shot = (name: string) => page.screenshot({ path: `${shots}/${info.project.name}-${name}.png` });
  const mayaInBar = bar.getByRole('button', { name: 'Maya', exact: true }), raviInBar = bar.getByRole('button', { name: 'Ravi' });

  await page.waitForTimeout(600);
  await expect(bar.getByRole('button')).toHaveCount(0);
  await shot('40-rest');
  for (const [y, name] of [[130, '41-part'], [200, '42-mid'], [420, '43-compact']] as const) {
    await scroll(y);
    await shot(name);
  }
  await expect(bar.getByRole('button')).toHaveCount(3);
  await expect(seats.first()).toHaveAttribute('inert', '');

  // Switching shows that teacher's sections, still compact.
  await raviInBar.click();
  await expect(dialog.getByRole('region', { name: 'How Ravi teaches' })).toBeInViewport();
  await expect(bar.getByRole('button', { name: 'Ravi, teaching' })).toHaveAttribute('aria-current', 'true');
  // Clicking the chosen one again keeps them.
  await bar.getByRole('button', { name: 'Ravi, teaching' }).click();
  await expect(dialog.getByRole('region', { name: 'How Ravi teaches' })).toBeVisible();
  await page.waitForTimeout(700);
  await shot('44-switched');

  // Back at the top the large seats return, and the bar is out of reach.
  await scroll(0);
  await expect(bar.getByRole('button')).toHaveCount(0);
  await expect(seats.nth(1)).not.toHaveAttribute('inert');
  await expect(seats.nth(1).locator('.portrait')).toBeVisible();
  await shot('45-back');

  await page.setViewportSize({ width: 900, height: 560 });
  await page.waitForTimeout(300);
  await shot('46-narrow');
  await scroll(230);
  await shot('47-narrow-part');
  await scroll(1100);
  await expect(bar.getByRole('button')).toHaveCount(3);
  await shot('48-narrow-compact');
  await mayaInBar.focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('region', { name: 'How Maya teaches' })).toBeInViewport();
  await page.waitForTimeout(700);
  await shot('49-narrow-switched');
});

test('a deleted transcript is fetched again from Read again, and the rules stay', async ({ page }, info) => {
  const asked: string[] = [];
  await standIn(page, 60, asked);
  await page.goto('/canvas');
  const card = { opening: 'Starts with a question.', address: '', explaining: '', rhythm: '', closing: '', phrases: [], samples: [] };
  await seed(page, [{ ...teacher('a', 'Maya', 'bauhaus'), card, rules: ['Never say guys'] }]);
  const style = page.getByRole('region', { name: 'How Maya teaches' });
  await style.getByRole('button', { name: 'Delete transcript' }).click();
  await style.getByRole('button', { name: 'Keep' }).click();
  await expect(style).toContainText('510 words');
  await style.getByRole('button', { name: 'Delete transcript' }).click();
  await style.getByRole('button', { name: 'Delete', exact: true }).click();
  await reload(page);
  await expect(style).toContainText('Transcript deleted. Read again fetches it.');
  await expect(style).toContainText('Starts with a question.');
  await style.screenshot({ path: `${shots}/${info.project.name}-50-deleted.png` });

  await style.getByRole('button', { name: 'Read again' }).click();
  const form = page.getByRole('dialog', { name: 'Edit Maya' });
  await expect(form.getByLabel('Name')).toHaveValue('Maya');
  await expect(form.getByLabel('YouTube video')).toHaveValue('https://youtu.be/dQw4w9WgXcQ');
  await expect(form.getByLabel('YouTube video')).toBeFocused();
  await expect(form.getByRole('button', { name: 'Fetch transcript' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(form).toHaveCount(0);
  // The stand-in captions take 2.5 s on purpose, and Firefox late in a long run needs more than the rest.
  await expect(style).toContainText('72 words', { timeout: 20_000 });
  expect(asked).toEqual(['dQw4w9WgXcQ']);
  await expect(page.getByRole('region', { name: 'Your rules for Maya' }).locator('li')).toHaveCount(1);
  await style.screenshot({ path: `${shots}/${info.project.name}-51-fetched.png` });

  // The captions mark and the bin each explain themselves.
  const how = style.getByRole('img', { name: "Creator's captions" }), onHow = style.locator('.tip', { hasText: "Creator's captions" });
  await how.hover();
  await expect(onHow).toBeVisible();
  await expect(style.locator('.tip', { hasText: 'Delete transcript' })).toBeHidden();
  await page.screenshot({ path: `${shots}/${info.project.name}-53-captions.png` });
});
