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
  for (const width of [1440, 716]) {
    await page.setViewportSize({ width, height: 900 });
    const positions = await page.locator('#features h3 + p').evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().left),
    );
    assert.ok(positions.length > 0 && positions.every((left) => left === positions[0]));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await page.getByRole('link', { name: 'Shakti Ranjan Debata' }).getAttribute('href'), 'https://shaktiranjan.dev/');
  const preview = page.frameLocator('#demo-preview');
  await preview.locator('.result.active').waitFor();
  const previewStyle = await preview.locator('.result.active').evaluate((row) => {
    const style = getComputedStyle(row);
    return { font: style.font, radius: style.borderRadius, height: style.minHeight, padding: style.padding, background: style.backgroundColor };
  });
  await page.getByRole('button', { name: 'Try Spot Tab' }).click();
  await page.locator('#demo[data-ready]').waitFor();
  const demo = page.frameLocator('#demo-frame');
  const search = demo.getByRole('combobox');
  await search.waitFor();
  const demoStyle = await demo.locator('.result.active').evaluate((row) => {
    const style = getComputedStyle(row);
    return { font: style.font, radius: style.borderRadius, height: style.minHeight, padding: style.padding, background: style.backgroundColor };
  });
  assert.deepEqual(demoStyle, previewStyle);
  await search.fill(':tab Node');
  assert.equal(await demo.locator('#path').innerText(), ':tab');
  assert.deepEqual(await demo.locator('#results .result-title').allTextContents(), ['Node.js documentation']);
  await search.press('Enter');
  assert.match(await demo.locator('#message').innerText(), /Switched to Node.js documentation/);
  await search.fill(':ref TypeScript');
  await search.press('Enter');
  await search.fill('Close tab');
  await search.press('Enter');
  assert.equal(await demo.locator('#tab-count').innerText(), '6 tabs');
  await search.fill(':act Reopen closed tab');
  await search.press('Enter');
  assert.equal(await demo.locator('#tab-count').innerText(), '7 tabs');
  await demo.locator('#batch-toggle').click();
  await search.fill('Node');
  await search.press('Enter');
  await search.fill('TypeScript');
  await search.press('Enter');
  assert.equal(await demo.locator('#batch-count').innerText(), '2 selected');
  assert.equal(await demo.locator('.result-check').count(), 1);
  await search.press('Shift+Enter');
  await search.fill('Close tabs');
  await search.press('Enter');
  assert.equal(await demo.locator('#tab-count').innerText(), '5 tabs');
  await search.fill(':act Reset demo');
  await search.press('Enter');
  assert.equal(await demo.locator('#tab-count').innerText(), '7 tabs');
  await search.press('Escape');
  await page.locator('#demo').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('button', { name: 'Try Spot Tab' }).click();
  await page.locator('#demo[data-ready]').waitFor();
  assert.equal(await demo.locator('#tab-count').innerText(), '7 tabs');
  await search.press('Escape');
  await page.locator('#demo').waitFor({ state: 'hidden' });
  for (const path of ['guide/', 'changelog/', 'contributors/', 'privacy/']) {
    await page.goto('https://spot-tab.test/' + path);
    assert.equal(await page.locator('h1').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await page.goto('https://spot-tab.test/contributors/');
  for (const [id, label, subject, body] of [
    ['testing', 'Join testing', 'Spot Tab – Testing contribution', 'Availability for testing:'],
    ['feedback', 'Send feedback', 'Spot Tab – Feedback', 'Feedback or suggestion:'],
  ]) {
    const section = page.locator('#' + id);
    const template = section.locator('details');
    const toggle = template.locator('summary');
    const email = new URL(await section.getByRole('link', { name: label }).getAttribute('href'));
    assert.equal(email.pathname, 'debatashaktiranjan@gmail.com');
    assert.equal(email.searchParams.get('subject'), subject);
    assert.ok(email.searchParams.get('body').includes(body));
    assert.equal(await template.locator('pre').isVisible(), false);
    await toggle.focus();
    await toggle.press('Enter');
    assert.equal(await template.locator('pre').isVisible(), true);
    assert.equal(await template.locator('pre').textContent(), email.searchParams.get('body'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await toggle.press('Space');
    assert.equal(await template.locator('pre').isVisible(), false);
  }
  assert.deepEqual(errors, []);
  console.log('Browser checks passed: demo, filters, batch actions, reset, mobile layout and documents.');
} finally {
  await browser.close();
}
