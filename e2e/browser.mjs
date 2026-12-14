import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

let context, worker, root, page, base;
before(async () => {
  root = await mkdtemp(join(tmpdir(), 'spot-tab-'));
  const extension = join(root, 'extension');
  await cp('src', join(extension, 'src'), { recursive: true });
  const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
  // Playwright cannot click a toolbar icon to grant activeTab. Only the disposable
  // copy gets fixture access and a way to invoke the same launcher directly.
  manifest.host_permissions = ['http://127.0.0.1/*'];
  await writeFile(join(extension, 'manifest.json'), JSON.stringify(manifest));
  await appendFile(
    join(extension, 'src/js/background.js'),
    '\nglobalThis.openForTest = openPalette;\n',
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
});
after(async () => {
  await context?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

async function fixture(title) {
  const tab = await context.newPage();
  await tab.goto('http://127.0.0.1/' + title);
  return tab;
}

beforeEach(async () => {
  const old = context.pages();
  page = await fixture('Alpha');
  for (const tab of old) await tab.close();
  await worker.evaluate(() => chrome.storage.local.clear());
});

const tabs = () => worker.evaluate(() => chrome.tabs.query({}));
const groups = () => worker.evaluate(() => chrome.tabGroups.query({}));

// Closing the overlay and Chromium propagating a tab update are separate events.
const waitForTabs = (matches) => waitForState(tabs, matches);
const waitForGroupState = (matches) => waitForState(groups, matches);

async function waitForState(read, matches) {
  const deadline = Date.now() + 5000;
  let list;
  do {
    list = await read();
    if (matches(list)) return list;
    await delay(50);
  } while (Date.now() < deadline);
  assert.fail('Unexpected browser state: ' + JSON.stringify(list));
}

async function open() {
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

test('overlay renders tab status, filters and accessible keyboard selection, then restores focus', async () => {
  await fixture('Beta');
  await page.bringToFront();
  await page.locator('button').focus();
  const { frame, search, done } = await open();
  assert.equal(await frame.locator('#tab-count').textContent(), '2 tabs');
  assert.deepEqual(await frame.locator('.result-tab-status').allTextContents(), [
    'Current',
    'Prev',
  ]);
  await search.fill(':');
  assert.deepEqual(await frame.locator('.filter-suggestion code').allTextContents(), [
    ':tab',
    ':act',
    ':ref',
    ':gref',
    ':prev',
  ]);
  await search.fill(':tab');
  for (const [key, index] of [
    ['ArrowUp', 1],
    ['ArrowDown', 0],
    ['Control+n', 1],
    ['Control+p', 0],
  ]) {
    await search.press(key);
    assert.equal(await search.getAttribute('aria-activedescendant'), 'result-' + index);
  }
  await search.fill(':tab missing');
  assert.equal(await frame.locator('#message').textContent(), 'No matching tabs');
  await search.fill(':tab Alpha');
  await search.press('Shift+Enter');
  await frame.locator('#path').waitFor();
  await search.press('Backspace');
  assert.equal(await search.inputValue(), ':tab Alpha');
  await search.press('Escape');
  await done();
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');
});

test('batch selection survives filtering and mutes only the chosen tabs', async () => {
  await fixture('Beta');
  await fixture('Gamma');
  const { frame, search, choose, done } = await open();
  await frame.locator('#batch-toggle').click();
  assert.ok(await frame.locator('#batch-actions').isDisabled());
  for (const name of ['Beta', 'Gamma']) {
    await search.fill(name);
    await search.press('Enter');
  }
  await search.fill('');
  assert.equal(await frame.locator('[aria-selected=true]').count(), 2);
  await search.press('Shift+Enter');
  await choose('Mute tabs');
  await done();
  const list = await waitForTabs((list) => list.filter((t) => t.mutedInfo.muted).length === 2);
  assert.deepEqual(
    list
      .filter((t) => t.mutedInfo.muted)
      .map((t) => t.title)
      .sort(),
    ['Beta', 'Gamma'],
  );
});

test('settings persist, validate keywords, and affect the next launcher', async () => {
  const settings = await context.newPage();
  await settings.goto(base + 'settings.html');
  for (const id of [
    'always-top-right',
    'show-tab-count',
    'show-group-tag',
    'enable-batch-actions',
  ]) {
    const box = settings.locator('#' + id);
    await box.click();
    await settings.waitForFunction((id) => !document.getElementById(id).disabled, id);
  }
  await settings.locator('#add-keyword').click();
  const row = settings.locator('.keyword-row').last();
  const key = row.locator('input').first();
  const url = row.locator('input').last();
  const save = () => settings.locator('button[type=submit]').click();
  for (const name of ['NEW', 'YT', 'bad key']) {
    await key.fill(name);
    await save();
    assert.match(await settings.locator('#settings-status').textContent(), /unique keyword/);
  }
  await key.fill('LOCAL');
  await url.fill('javascript:void(0)');
  await save();
  assert.match(await settings.locator('#settings-status').textContent(), /valid URL/);
  await url.fill('http://127.0.0.1/{query}');
  await save();
  await settings.getByText('Keywords saved.').waitFor();
  await settings.reload();
  await settings.locator('#always-top-right:checked').waitFor();
  assert.equal(await key.inputValue(), 'local');
  await settings.locator('#always-top-right').click();
  await settings.waitForFunction(() => !document.querySelector('#always-top-right').disabled);
  await settings.close();
  const { frame, search } = await open();
  assert.ok(await frame.locator('#batch-toggle').isHidden());
  assert.ok(await frame.locator('#tab-count').isHidden());
  await search.fill('local Destination');
  const opened = context.waitForEvent('page');
  await search.press('Enter');
  await (await opened).waitForURL('http://127.0.0.1/Destination');
});

async function action(title) {
  const ui = await open();
  await ui.search.fill(':act ' + title);
  await ui.choose(title);
  return ui;
}

async function groupAction(title) {
  const ui = await open();
  await ui.search.fill(':gref Work');
  await ui.choose('Work');
  await ui.choose(title);
  return ui;
}

async function groupBeta() {
  await fixture('Beta');
  await worker.evaluate(async () => {
    const [beta] = await chrome.tabs.query({ title: 'Beta' });
    const id = await chrome.tabs.group({ tabIds: [beta.id] });
    await chrome.tabGroups.update(id, { title: 'Work', color: 'blue' });
  });
}

test('create, rename and recolor the current group', async () => {
  const create = await action('Add tab to group');
  await create.choose('New group');
  await create.search.fill('Work');
  await create.choose('Create group');
  await create.done();
  assert.equal((await groups())[0].title, 'Work');
  const color = await groupAction('Change group color');
  await color.choose('Red');
  await color.done();
  assert.equal((await groups())[0].color, 'red');
  const rename = await groupAction('Rename group');
  await rename.frame.getByText('Save group name', { exact: true }).waitFor();
  await rename.search.fill('Personal');
  await rename.choose('Save group name');
  await rename.done();
  assert.equal((await groups())[0].title, 'Personal');
});

test('group tags, folding, adding to existing group and ungrouping preserve tabs', async () => {
  await groupBeta();
  await worker.evaluate(() => chrome.storage.local.set({ showGroupTag: true }));
  for (const [title, collapsed] of [
    ['Fold group', true],
    ['Unfold group', false],
  ]) {
    const ui = await groupAction(title);
    await ui.done();
    await waitForGroupState((list) => list[0]?.collapsed === collapsed);
  }
  const add = await action('Add tab to group');
  await add.choose('Work');
  await add.done();
  const ui = await open();
  assert.deepEqual(await ui.frame.locator('.result-group').allTextContents(), ['Work', 'Work']);
  await ui.search.fill(':act Ungroup tabs');
  await ui.choose('Ungroup tabs');
  await ui.done();
  assert.equal((await groups()).length, 0);
  assert.equal((await tabs()).length, 2);
});

test('delete group closes only group members', async () => {
  await groupBeta();
  const ui = await groupAction('Delete group');
  await ui.done();
  assert.deepEqual(
    (await waitForTabs((list) => list.length === 1)).map((t) => t.title),
    ['Alpha'],
  );
});

test('referred pin, unpin all and close leave source active', async () => {
  await fixture('Beta');
  for (const title of ['Pin tab', 'Unpin all tabs', 'Close tab']) {
    const ui = await open();
    if (title === 'Unpin all tabs') {
      assert.equal(await ui.frame.locator('.result-pin').count(), 1);
      await ui.search.fill(':act unpin');
    } else {
      await ui.search.fill(':ref Beta');
      await ui.choose('Beta');
    }
    await ui.choose(title);
    await ui.done();
    const list = await waitForTabs((list) =>
      title === 'Close tab'
        ? list.length === 1
        : list.some((t) => t.pinned) === (title === 'Pin tab'),
    );
    assert.equal(list.find((t) => t.active).title, 'Alpha');
    assert.equal(list.filter((t) => t.pinned).length, Number(title === 'Pin tab'));
  }
  assert.equal((await tabs()).length, 1);
});

test('scroll commands move the underlying page', async () => {
  for (const title of ['Scroll to bottom', 'Scroll to top']) {
    const ui = await action(title);
    await ui.done();
    assert.equal(await page.evaluate(() => scrollY > 0), title === 'Scroll to bottom');
  }
});

test('right click offers tab actions and Alt+Enter switches to the previous tab', async () => {
  await fixture('Beta');
  const { frame, search, done } = await open();
  await frame.getByText('Beta', { exact: true }).click({ button: 'right' });
  await frame.getByText('Switch to tab', { exact: true }).waitFor();
  await search.press('Escape');
  await search.press('Alt+Enter');
  await done();
  assert.equal((await tabs()).find((t) => t.active).title, 'Beta');
});

test('denying access to a referred page keeps the palette open with an actionable error', async () => {
  await fixture('Beta');
  const { frame, search, choose } = await open();
  await frame.evaluate(() => {
    chrome.permissions.request = async (options) => {
      globalThis.requested = options.origins;
      return false;
    };
  });
  await search.fill(':ref Beta');
  await choose('Beta');
  await choose('Print');
  await frame.getByText(/Allow site access/).waitFor();
  assert.deepEqual(await frame.evaluate(() => globalThis.requested), ['http://127.0.0.1/*']);
  assert.equal((await tabs()).find((t) => t.active).title, 'Alpha');
});

test('batch groups two filtered selections without changing the source group', async () => {
  await fixture('Beta');
  await fixture('Gamma');
  const { frame, search, choose, done } = await open();
  await frame.locator('#batch-toggle').click();
  await choose('Beta');
  await choose('Gamma');
  await frame.locator('#batch-actions').press('Enter');
  await choose('Add to group');
  await choose('New group');
  await search.fill('Batch');
  await choose('Create group');
  await done();
  const [group] = await groups();
  assert.equal(group.title, 'Batch');
  for (const tab of await tabs()) assert.equal(tab.groupId, tab.title === 'Alpha' ? -1 : group.id);
});

test('a failed settings write restores the checkbox and allows a retry', async () => {
  await page.goto(base + 'settings.html');
  const box = page.locator('#show-tab-count');
  await page.locator('#show-tab-count:checked').waitFor();
  await page.evaluate(() => {
    chrome.storage.local.set = async () => {
      throw Error('storage unavailable');
    };
  });
  await box.click();
  await page.locator('#tab-count-status').waitFor();
  assert.ok(await box.isChecked());
  assert.ok(await box.isEnabled());
  await page.locator('.keyword-row button').first().click();
  await page.locator('button[type=submit]').click();
  await page.getByText(/Could not save keywords/).waitFor();
  assert.ok(await page.locator('button[type=submit]').isEnabled());
});

for (const [title, path] of [
  ['History', 'chrome://history/'],
  ['Downloads', 'chrome://downloads/'],
  ['Spot Tab settings', 'settings.html'],
  ['About Spot Tab', 'about.html'],
]) {
  test(`${title} opens the correct destination`, async () => {
    const opened = context.waitForEvent('page');
    await action(title);
    await (await opened).waitForURL(new URL(path, base).href);
  });
}

test('new window opens separately and leaves the source tab intact', async () => {
  const opened = context.waitForEvent('page');
  await action('New window');
  await opened;
  assert.equal(new Set((await tabs()).map((t) => t.windowId)).size, 2);
  assert.equal(await page.title(), 'Alpha');
});

test('opening a new tab in a group preserves existing members', async () => {
  await groupBeta();
  const ui = await groupAction('Open new tab in group');
  await ui.done();
  await waitForTabs(
    (list) => list.length === 3 && list.filter((t) => t.groupId !== -1).length === 2,
  );
  const [group] = await groups();
  assert.equal((await tabs()).filter((t) => t.groupId === group.id).length, 2);
});

test('duplicate creates a second copy of the source page', async () => {
  const opened = context.waitForEvent('page');
  await action('Duplicate');
  await (await opened).waitForURL(page.url());
  assert.equal((await tabs()).length, 2);
});

test('live title changes and closed tabs update selection without reopening', async () => {
  const beta = await fixture('Beta');
  const { frame, choose } = await open();
  await frame.locator('#batch-toggle').click();
  await choose('Beta');
  await beta.evaluate(() => {
    document.title = 'Renamed';
  });
  await frame.getByText('Renamed', { exact: true }).waitFor();
  assert.equal(await frame.locator('[aria-selected=true]').count(), 1);
  await beta.close();
  await frame.locator('#batch-actions:disabled').waitFor();
  assert.deepEqual(await frame.locator('.result-title').allTextContents(), ['Alpha']);
});

test('partial batch failures keep only failed tabs selected for retry', async () => {
  await fixture('Beta');
  const { frame, choose, search } = await open();
  await frame.locator('#batch-toggle').click();
  await choose('Alpha');
  await choose('Beta');
  await frame.evaluate(async () => {
    const [beta] = await chrome.tabs.query({ title: 'Beta' });
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message) =>
      message.type === 'palette-batch-tabs'
        ? Promise.resolve({ ok: true, failedTabIds: [beta.id] })
        : send(message);
  });
  await search.press('Shift+Enter');
  await choose('Reload tabs');
  await frame.getByText('Completed for 1 of 2 selected tabs.').waitFor();
  await search.press('Escape');
  assert.deepEqual(await frame.locator('[aria-selected=true] .result-title').allTextContents(), [
    'Beta',
  ]);
});

test('split picker excludes grouped tabs and offers an eligible tab or a new one', async () => {
  await groupBeta();
  await fixture('Gamma');
  const { frame, search, choose } = await open();
  await frame.evaluate(() => {
    chrome.tabs.createSplit ??= async () => {};
    chrome.tabs.unsplit ??= async () => {};
  });
  await search.fill(':act Split');
  await choose('Split');
  assert.deepEqual(await frame.locator('.result-title').allTextContents(), ['Gamma', 'New tab']);
});

test('remove tab from group keeps both tabs open and the other member grouped', async () => {
  await groupBeta();
  const add = await action('Add tab to group');
  await add.choose('Work');
  await add.done();
  const remove = await action('Remove tab from group');
  await remove.done();
  const list = await waitForTabs((list) => list.find((t) => t.title === 'Alpha')?.groupId === -1);
  assert.equal(list.length, 2);
  assert.equal(list.find((t) => t.title === 'Beta').groupId, (await groups())[0].id);
});
