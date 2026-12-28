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
    const types = {
      html: 'text/html',
      css: 'text/css',
      js: 'text/javascript',
      mjs: 'text/javascript',
      png: 'image/png',
    };
    await route.fulfill({ contentType: types[ext], body: await readFile(path) });
  });
  const contributorsApi =
    'https://api.github.com/repos/d-shaktiranjan/spot-tab/contributors?per_page=100';
  await page.route(contributorsApi, (route) =>
    route.fulfill({
      json: [
        { login: 'test-contributor', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
      ],
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      path: resolve(root, 'assets/spot-48.png'),
    }),
  );
  await page.goto('https://spot-tab.test/');
  for (const width of [1440, 716]) {
    await page.setViewportSize({ width, height: 900 });
    const positions = await page
      .locator('#features h3 + p')
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().left));
    assert.ok(positions.length > 0 && positions.every((left) => left === positions[0]));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const header = page.getByRole('banner');
  const navigation = header.getByRole('navigation', { name: 'Main navigation' });
  const menu = header.locator('summary');
  assert.equal(await menu.isVisible(), false);
  assert.equal(await navigation.getByRole('link', { name: 'Support' }).isVisible(), true);
  assert.equal(
    await page.getByRole('link', { name: 'Shakti Ranjan Debata' }).getAttribute('href'),
    'https://shaktiranjan.dev/',
  );
  const preview = page.frameLocator('#demo-preview');
  await preview.locator('.result.active').waitFor();
  assert.equal(await preview.locator('.palette').evaluate((palette) => palette.inert), true);
  await page.locator('.demo-preview').click();
  assert.equal(await page.locator('#demo').evaluate((dialog) => dialog.open), false);
  assert.equal(await preview.locator('#tab-count').innerText(), '7 tabs');
  assert.equal(await preview.locator('#search').inputValue(), '');
  const previewStyle = await preview.locator('.result.active').evaluate((row) => {
    const style = getComputedStyle(row);
    return {
      font: style.font,
      radius: style.borderRadius,
      height: style.minHeight,
      padding: style.padding,
      background: style.backgroundColor,
    };
  });
  await page.getByRole('button', { name: 'Try Spot Tab' }).click();
  await page.locator('#demo[data-ready]').waitFor();
  assert.equal(
    await page
      .locator('#demo')
      .evaluate((dialog) => getComputedStyle(dialog, '::backdrop').backdropFilter),
    'blur(3px)',
  );
  const demo = page.frameLocator('#demo-frame');
  const search = demo.getByRole('combobox');
  await search.waitFor();
  assert.equal(await demo.locator('.palette').evaluate((palette) => palette.inert), false);
  const demoStyle = await demo.locator('.result.active').evaluate((row) => {
    const style = getComputedStyle(row);
    return {
      font: style.font,
      radius: style.borderRadius,
      height: style.minHeight,
      padding: style.padding,
      background: style.backgroundColor,
    };
  });
  assert.deepEqual(demoStyle, previewStyle);
  await search.fill(':tab Node');
  assert.equal(await demo.locator('#path').innerText(), ':tab');
  assert.deepEqual(await demo.locator('#results .result-title').allTextContents(), [
    'Node.js documentation',
  ]);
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
  const dialog = page.locator('#demo');
  await dialog.evaluate((element) => {
    const observer = new MutationObserver(() => {
      if (element.open) return;
      observer.disconnect();
      const frame = element.querySelector('iframe');
      element.dataset.resetOnDismissal = String(!frame.hasAttribute('src'));
    });
    observer.observe(element, { attributeFilter: ['open'] });
  });
  await search.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await dialog.getAttribute('data-reset-on-dismissal'), 'true');
  await page.setViewportSize({ width: 320, height: 844 });
  assert.equal(await menu.isVisible(), true);
  assert.equal(await navigation.count(), 0);
  const main = page.getByRole('main');
  const mainPosition = await main.boundingBox();
  await menu.focus();
  await menu.press('Enter');
  assert.equal(await navigation.getByRole('link').count(), 7);
  assert.deepEqual(await main.boundingBox(), mainPosition);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const homeLink = navigation.getByRole('link', { name: 'Home' });
  await homeLink.press('Escape');
  assert.equal(await navigation.count(), 0);
  assert.equal(await menu.evaluate((summary) => summary === document.activeElement), true);
  await menu.click();
  await page.getByRole('heading', { level: 1 }).click({ position: { x: 1, y: 1 } });
  assert.equal(await navigation.count(), 0);
  await menu.click();
  await menu.press('Space');
  assert.equal(await navigation.count(), 0);
  await menu.click();
  await navigation.getByRole('link', { name: 'Support' }).click();
  await page.waitForURL('**/support/');
  assert.equal(await navigation.count(), 0);
  const faq = page.getByRole('region', { name: 'Frequently asked questions' });
  const blurQuestion = faq
    .locator('summary')
    .filter({ hasText: 'How do I turn off the page blur?' });
  assert.equal(await faq.locator('details[open]').count(), 0);
  await blurQuestion.press('Enter');
  assert.equal(await faq.getByText('Blur page background', { exact: true }).isVisible(), true);
  assert.equal(await faq.locator('details[open]').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await blurQuestion.press('Space');
  assert.equal(await faq.locator('details[open]').count(), 0);
  await menu.click();
  assert.equal(
    await navigation.getByRole('link', { name: 'Support' }).getAttribute('aria-current'),
    'page',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['guide/', 'support/', 'changelog/', 'contributors/', 'privacy/']) {
    await page.goto('https://spot-tab.test/' + path);
    assert.equal(await page.locator('h1').isVisible(), true);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  }
  await page.goto('https://spot-tab.test/contributors/');
  const avatars = page.locator('#github-contributors');
  await avatars.getByRole('link', { name: 'test-contributor' }).waitFor();
  assert.equal(await avatars.getByRole('link').count(), 1);
  assert.equal(
    await avatars.getByRole('link').getAttribute('href'),
    'https://github.com/test-contributor',
  );
  assert.equal(
    await page.getByRole('link', { name: 'View contributors on GitHub' }).getAttribute('href'),
    'https://github.com/d-shaktiranjan/spot-tab/graphs/contributors',
  );
  await page.unroute(contributorsApi);
  await page.route(contributorsApi, (route) =>
    route.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' } }),
  );
  const failedRequest = page.waitForResponse(contributorsApi);
  await page.reload();
  await failedRequest;
  assert.deepEqual(
    await avatars.locator('img').evaluateAll((images) => images.map((image) => image.alt)),
    ['d-shaktiranjan', 'rahul-choudhury'],
  );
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
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await toggle.press('Space');
    assert.equal(await template.locator('pre').isVisible(), false);
  }
  assert.deepEqual(errors, []);
  console.log(
    'Browser checks passed: demo, filters, batch actions, reset, mobile layout and documents.',
  );
} finally {
  await browser.close();
}
