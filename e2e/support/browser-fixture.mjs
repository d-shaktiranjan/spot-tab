import assert from 'node:assert/strict';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

export let context, worker, page, base;
export const toolbarShortcutKey = process.platform === 'darwin' ? 'P' : 'Y';
let root;
export async function startBrowser() {
  root = await mkdtemp(join(tmpdir(), 'spot-tab-'));
  const extension = join(root, 'extension');
  await cp('src', join(extension, 'src'), { recursive: true });
  const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
  // Playwright cannot click a toolbar icon to grant activeTab. Only the disposable
  // copy gets fixture access and a way to invoke the same launcher directly.
  manifest.host_permissions = ['http://127.0.0.1/*'];
  // Chromium leaves Ctrl+Shift+P unassigned on Linux. Give the fixture a usable binding.
  manifest.commands['open-spot-tab'].suggested_key.default = 'Ctrl+Shift+Y';
  await writeFile(join(extension, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(
    join(extension, 'CHANGELOG.md'),
    `# Changelog\n\n## ${manifest.version}\n\n### Added\n\n- Try **Keyboard shortcuts**.\n\n## 0.0.0\n\n### Added\n\n- An earlier release.\n`,
  );
  await appendFile(
    join(extension, 'src/js/background.js'),
    `
globalThis.openForTest = openPalette;
globalThis.installForTest = (details) => {
  handleInstalled(details);
  return actionQueue;
};
`,
  );
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  context.setDefaultTimeout(5000);
  await context.route('http://127.0.0.1/**', (route) => {
    const title = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({
      contentType: 'text/html',
      body: `<title>${title}</title><button>Start</button><div style="height:4000px"></div>`,
    });
  });
  worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  base = new URL('../html/', worker.url()).href;
}

export async function stopBrowser() {
  await context?.close();
  if (root) await rm(root, { recursive: true, force: true });
}

export async function fixture(title) {
  const tab = await context.newPage();
  await tab.goto('http://127.0.0.1/' + title);
  return tab;
}

export async function resetBrowser() {
  const old = context.pages();
  page = await fixture('Alpha');
  for (const tab of old) await tab.close();
  await worker.evaluate(() => chrome.storage.local.clear());
}

export const tabs = () => worker.evaluate(() => chrome.tabs.query({}));
export const groups = () => worker.evaluate(() => chrome.tabGroups.query({}));

// Closing the overlay and Chromium propagating a tab update are separate events.
export const waitForTabs = (matches) => waitForState(tabs, matches);
export const waitForGroupState = (matches) => waitForState(groups, matches);

export async function waitForState(read, matches) {
  const deadline = Date.now() + 5000;
  let list;
  do {
    list = await read();
    if (matches(list)) return list;
    await delay(50);
  } while (Date.now() < deadline);
  assert.fail('Unexpected browser state: ' + JSON.stringify(list));
}

export async function open() {
  await page.bringToFront();
  const ready = page.waitForEvent('framenavigated', {
    predicate: (f) => f.url().startsWith(base + 'palette.html?'),
  });
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await globalThis.openForTest(tab);
  });
  const frame = await ready;
  const search = frame.locator('#search');
  await search.waitFor();
  // The host resizes the iframe asynchronously after filtering. Dispatch the
  // row click directly so a resize cannot redirect it to the backdrop.
  const choose = (title) =>
    frame.locator('#results').getByText(title, { exact: true }).dispatchEvent('click');
  const done = async () => {
    if (!frame.isDetached())
      await page.waitForEvent('framedetached', { predicate: (f) => f === frame });
  };
  return { frame, search, choose, done };
}

export async function action(title) {
  const ui = await open();
  await ui.search.fill(':act ' + title);
  await ui.choose(title);
  return ui;
}

export async function groupAction(title) {
  const ui = await open();
  await ui.search.fill(':gref Work');
  await ui.choose('Work');
  await ui.choose(title);
  return ui;
}

export async function groupBeta() {
  await fixture('Beta');
  await worker.evaluate(async () => {
    const [beta] = await chrome.tabs.query({ title: 'Beta' });
    const id = await chrome.tabs.group({ tabIds: [beta.id] });
    await chrome.tabGroups.update(id, { title: 'Work', color: 'blue' });
  });
}
