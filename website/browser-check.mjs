import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const browser = await chromium.launch({ channel: 'chromium', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://spot-tab.test/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const path = resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
    const ext = path.split('.').pop();
    const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', png: 'image/png' };
    await route.fulfill({ contentType: types[ext], body: await readFile(path) });
  });
  await page.goto('https://spot-tab.test/');
  await page.getByRole('button', { name: 'Try Spot Tab' }).click();
  const search = page.getByRole('combobox');
  await search.fill(':tab Node');
  assert.equal(await page.locator('#demo-prefix').innerText(), ':tab');
  assert.deepEqual(await page.locator('#demo-results .row-title').allTextContents(), ['Node.js documentation']);
  await search.press('Enter');
  assert.match(await page.locator('#demo-status').innerText(), /Switched to Node.js documentation/);
  await search.fill(':ref TypeScript');
  await search.press('Enter');
  await search.fill('Close tab');
  await search.press('Enter');
  assert.equal(await page.locator('#demo-count').innerText(), '6 tabs');
  await search.fill(':act Reopen closed tab');
  await search.press('Enter');
  assert.equal(await page.locator('#demo-count').innerText(), '7 tabs');
  await page.locator('#demo-select').click();
  await search.fill('Node');
  await search.press('Enter');
  await search.fill('TypeScript');
  await search.press('Enter');
  await search.press('Shift+Enter');
  await search.fill('Close tabs');
  await search.press('Enter');
  assert.equal(await page.locator('#demo-count').innerText(), '5 tabs');
  await page.locator('#reset-demo').click();
  assert.equal(await page.locator('#demo-count').innerText(), '7 tabs');
  await search.press('Escape');
  assert.equal(await page.locator('#demo').isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('button', { name: 'Try Spot Tab' }).click();
  assert.equal(await page.locator('#demo').isVisible(), true);
  await page.locator('#close-demo').click();
  for (const path of ['guide/', 'changelog/', 'privacy/']) {
    await page.goto('https://spot-tab.test/' + path);
    assert.equal(await page.locator('h1').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.deepEqual(errors, []);
  console.log('Browser checks passed: demo, filters, batch actions, reset, mobile layout and documents.');
} finally {
  await browser.close();
}
