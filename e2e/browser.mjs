import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  startBrowser,
  stopBrowser,
  resetBrowser,
  context,
  worker,
  page,
  base,
  toolbarShortcutKey,
  fixture,
  tabs,
  groups,
  waitForTabs,
  waitForGroupState,
  waitForState,
  open,
  action,
  groupAction,
  groupBeta,
} from './support/browser-fixture.mjs';

before(startBrowser);
after(stopBrowser);
beforeEach(resetBrowser);

describe('Palette navigation', () => {
  test('the launch shortcut closes the toolbar popup', async () => {
    const shortcut = await worker.evaluate(async () => {
      const commands = await chrome.commands.getAll();
      return commands.find(({ name }) => name === 'open-spot-tab')?.shortcut;
    });
    assert.ok(shortcut?.endsWith(toolbarShortcutKey), `Unexpected toolbar shortcut: ${shortcut}`);
    await worker.evaluate(() => chrome.storage.local.set({ alwaysTopRight: true }));
    const launch = () => worker.evaluate(() => globalThis.openForTest());
    const cdp = await context.newCDPSession(page);
    const popupTargets = async () => {
      const { targetInfos } = await cdp.send('Target.getTargets');
      return targetInfos.filter(({ url }) => url === base + 'palette.html');
    };

    try {
      await launch();
      const [{ targetId }] = await waitForState(popupTargets, (targets) => targets.length === 1);
      // Playwright does not expose extension action popups as Page objects.
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId });
      await cdp.send('Target.sendMessageToTarget', {
        sessionId,
        message: JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: {
            expression: `
              (async () => {
                while (document.querySelector('.palette')?.hidden ?? true) {
                  await new Promise(requestAnimationFrame);
                }
                const mac = navigator.platform.startsWith('Mac');
                document.querySelector('#search').dispatchEvent(new KeyboardEvent('keydown', {
                  key: '${toolbarShortcutKey}', code: 'Key${toolbarShortcutKey}',
                  bubbles: true, cancelable: true,
                  shiftKey: true, metaKey: mac, ctrlKey: !mac,
                }));
              })()
            `,
            awaitPromise: true,
          },
        }),
      });
      await waitForState(popupTargets, (targets) => targets.length === 0);
    } finally {
      await cdp.detach();
    }
  });

  test('wheel scrolling stays inside the palette while it is open', async () => {
    const initialScroll = 400;
    await page.evaluate((top) => window.scrollTo(0, top), initialScroll);
    const { frame, search, done } = await open();
    const results = frame.locator('#results-viewport');
    const pageScroll = () => page.evaluate(() => window.scrollY);
    const wheel = async (delta) => {
      await page.mouse.wheel(0, delta);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    };

    await results.hover();
    await wheel(200);
    assert.equal(await pageScroll(), initialScroll);

    await search.fill(':act');
    await results.hover();
    await wheel(200);
    await frame.waitForFunction(() => document.getElementById('results-viewport').scrollTop > 0);
    await wheel(4000);
    await frame.waitForFunction(() => {
      const viewport = document.getElementById('results-viewport');
      return viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;
    });
    await wheel(200);
    assert.equal(await pageScroll(), initialScroll);

    await search.hover();
    await wheel(200);
    await page.mouse.move(4, 4);
    await wheel(200);
    assert.equal(await pageScroll(), initialScroll);

    await search.press('Escape');
    await done();
    await wheel(200);
    await page.waitForFunction((top) => window.scrollY > top, initialScroll);
  });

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
    await search.fill('Alpha');
    await search.press('Shift+Enter');
    await frame.locator('#path').waitFor();
    await search.press('Backspace');
    assert.equal(await search.inputValue(), 'Alpha');
    assert.equal(await frame.locator('#path').innerText(), ':tab');
    await search.press('Escape');
    await done();
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');
  });

  test('space activates filter pills and keeps subsequent searches scoped', async () => {
    await groupBeta();
    const { frame, search } = await open();
    const pill = frame.locator('#path');
    const titles = frame.locator('.result-title');
    for (const [prefix, query, expected] of [
      [':TAB', 'Alpha', 'Alpha'],
      [':act', 'Copy clean URL', 'Copy clean URL'],
      [':ref', 'Beta', 'Beta'],
      [':gref', 'Work', 'Work'],
    ]) {
      await search.pressSequentially(prefix);
      assert.ok(await pill.isHidden());
      await search.press('Space');
      assert.equal(await pill.innerText(), prefix.toLowerCase());
      assert.equal(await search.inputValue(), '');
      await search.pressSequentially(query);
      assert.deepEqual(await titles.allTextContents(), [expected]);
      await search.evaluate((input) => input.setSelectionRange(0, 0));
      await search.press('Backspace');
      assert.ok(await pill.isHidden());
      assert.equal(await search.inputValue(), query);
      await search.fill('');
    }
    await search.fill(':tab Beta');
    await frame.locator('#batch-toggle').click();
    assert.equal(await search.inputValue(), 'Beta');
    await frame.locator('#batch-toggle').click();
    assert.equal(await pill.innerText(), ':tab');
    assert.equal(await search.inputValue(), 'Beta');
    await search.fill('missing');
    assert.equal(await search.inputValue(), 'missing');
    assert.equal(await pill.innerText(), ':tab');
    assert.equal(await frame.locator('#message').textContent(), 'No matching tabs');
    await search.fill('');
    await search.press('Backspace');
    assert.ok(await pill.isHidden());
    await search.fill(':tablet ');
    assert.ok(await pill.isHidden());
    await search.fill(':prev ');
    assert.ok(await pill.isHidden());
    assert.deepEqual(await frame.locator('.filter-suggestion code').allTextContents(), [':prev']);
  });

  test('suggested, selected and typed filters share the same pill styling', async () => {
    const { frame, search, choose } = await open();
    const pill = frame.locator('#path');
    const pillStyle = (locator) =>
      locator.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          radius: style.borderRadius,
          padding: style.padding,
          border: style.border,
          background: style.backgroundColor,
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
        };
      });
    for (const [prefix, placeholder] of [
      [':tab', 'Find a tab…'],
      [':act', 'Find an action…'],
      [':ref', 'Find a tab…'],
      [':gref', 'Find a group…'],
    ]) {
      await search.fill(':');
      const suggestion = frame.locator('#results').getByText(prefix, { exact: true });
      const expectedStyle = await pillStyle(suggestion);
      assert.equal(expectedStyle.radius, '6px');
      await choose(prefix);
      const selectedClass = await pill.getAttribute('class');
      assert.ok(selectedClass.split(' ').includes('search-pill'));
      assert.deepEqual(await pillStyle(pill), expectedStyle);
      assert.equal(await search.getAttribute('placeholder'), placeholder);
      await search.press('Backspace');
      await search.fill(prefix + ' ');
      assert.equal(await pill.innerText(), prefix);
      assert.equal(await pill.getAttribute('class'), selectedClass);
      assert.deepEqual(await pillStyle(pill), expectedStyle);
      assert.equal(await search.getAttribute('placeholder'), placeholder);
      await search.press('Backspace');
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
});

describe('Tab actions', () => {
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

  test('duplicate creates a second copy of the source page', async () => {
    const opened = context.waitForEvent('page');
    await action('Duplicate');
    await (await opened).waitForURL(page.url());
    assert.equal((await tabs()).length, 2);
  });

  test('close duplicate tabs keeps the source and reopen restores the copy', async () => {
    await fixture('Alpha');
    await (await action('Close duplicate tabs')).done();
    await waitForTabs((list) => list.length === 1);
    assert.equal(page.isClosed(), false);
    await action('Reopen closed tab');
    await waitForTabs((list) => list.length === 2 && list.every((tab) => tab.url === page.url()));
  });

  test('scroll commands move the underlying page', async () => {
    for (const title of ['Scroll to bottom', 'Scroll to top']) {
      const ui = await action(title);
      await ui.done();
      assert.equal(await page.evaluate(() => scrollY > 0), title === 'Scroll to bottom');
    }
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
});

describe('Batch tab actions', () => {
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

  test('batch creates a group from the typed name and keeps partial matches available', async () => {
    await groupBeta();
    await fixture('Gamma');
    const [existing] = await groups();
    const { frame, search, choose, done } = await open();
    await frame.locator('#batch-toggle').click();
    await search.fill('Alpha');
    await search.press('Enter');
    await search.fill('Gamma');
    await choose('Gamma');
    await frame.locator('#batch-actions').press('Enter');
    await choose('Add to group');
    await search.fill(' Wor ');
    assert.deepEqual(await frame.locator('.result-title').allTextContents(), [
      'Create group',
      'Work',
    ]);
    await search.press('Enter');
    await done();
    const group = (await groups()).find(({ title }) => title === 'Wor');
    assert.ok(group);
    for (const tab of await tabs())
      assert.equal(tab.groupId, tab.title === 'Beta' ? existing.id : group.id);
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
});

describe('Tab groups', () => {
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
    await add.search.fill('  WORK  ');
    assert.deepEqual(await add.frame.locator('.result-title').allTextContents(), ['Work']);
    await add.search.press('Enter');
    await add.done();
    assert.equal((await groups()).length, 1);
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
});

describe('Split view', () => {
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
});

describe('Settings', () => {
  test('page background blur defaults on and follows the saved setting', async () => {
    const checkBackdrop = async (expected) => {
      const { frame, done } = await open();
      const element = await frame.frameElement();
      const filter = await element.evaluate((iframe) => {
        const backdrop = iframe.previousElementSibling;
        return backdrop ? getComputedStyle(backdrop).backdropFilter : 'none';
      });
      assert.equal(filter, expected);
      await page.mouse.click(4, 4);
      await done();
    };

    await checkBackdrop('blur(3px)');
    const settings = await context.newPage();
    await settings.goto(base + 'settings.html');
    const blur = settings.getByRole('checkbox', { name: 'Blur page background' });
    await blur.uncheck();
    await settings.locator('#blur-background:enabled:not(:checked)').waitFor();
    await settings.reload();
    await settings.locator('#blur-background:enabled:not(:checked)').waitFor();
    await checkBackdrop('none');

    await settings.bringToFront();
    await blur.check();
    await settings.locator('#blur-background:enabled:checked').waitFor();
    await checkBackdrop('blur(3px)');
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
    await url.fill('http://127.0.0.1/search/{query}');
    await save();
    await settings.getByText('Keywords saved.').waitFor();
    await settings.reload();
    await settings.locator('#always-top-right:checked').waitFor();
    assert.equal(await key.inputValue(), 'local');
    await settings.locator('#always-top-right').click();
    await settings.waitForFunction(() => !document.querySelector('#always-top-right').disabled);
    await settings.close();
    const { frame, search, done } = await open();
    assert.ok(await frame.locator('#batch-toggle').isHidden());
    assert.ok(await frame.locator('#tab-count').isHidden());
    const pill = frame.locator('#path');
    await search.pressSequentially('LOCAL ');
    assert.equal(await search.inputValue(), '');
    assert.equal(await pill.innerText(), '127.0.0.1');
    await search.press('Backspace');
    assert.ok(await pill.isHidden());
    await search.fill('locals');
    assert.ok(await pill.isHidden());
    await search.fill(':tab local Destination');
    assert.equal(await pill.innerText(), ':tab');
    assert.equal(await search.inputValue(), 'local Destination');
    await search.fill('');
    await search.press('Backspace');
    assert.ok(await pill.isHidden());
    await search.fill('local Destination');
    assert.equal(await search.inputValue(), 'Destination');
    assert.equal(await pill.innerText(), '127.0.0.1');
    const opened = context.waitForEvent('page');
    await search.press('Enter');
    await (await opened).waitForURL('http://127.0.0.1/search/Destination');
    await done();

    const launcher = await open();
    await launcher.search.pressSequentially('local   ');
    await launcher.frame.getByRole('option', { selected: true, name: /Open website/ }).waitFor();
    const homepage = context.waitForEvent('page');
    await launcher.search.press('Enter');
    await (await homepage).waitForURL('http://127.0.0.1/');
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
});

describe('Browser destinations', () => {
  test('an extension update opens What’s New with the installed version’s notes', async () => {
    const version = await worker.evaluate(async () => {
      const { version } = chrome.runtime.getManifest();
      await globalThis.installForTest({ reason: 'install' });
      await globalThis.installForTest({ reason: 'chrome_update' });
      await globalThis.installForTest({ reason: 'update', previousVersion: version });
      return version;
    });
    assert.equal((await tabs()).length, 1);

    const opened = context.waitForEvent('page');
    await worker.evaluate(() =>
      globalThis.installForTest({ reason: 'update', previousVersion: '0.0.0' }),
    );
    const changelog = await opened;
    await changelog.waitForURL(base + 'whats-new.html');
    await changelog.getByText(`Version ${version}`, { exact: true }).waitFor();
    await changelog.getByText('Keyboard shortcuts', { exact: true }).waitFor();
    assert.deepEqual(await changelog.locator('#release-notes li').allTextContents(), [
      'Try Keyboard shortcuts.',
    ]);
  });

  test('About and Settings show the installed extension version', async () => {
    const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
    for (const path of ['about.html', 'settings.html']) {
      await page.goto(base + path);
      await page.getByText(`Version ${version}`, { exact: true }).waitFor();
    }
  });

  test('the What’s New action opens the changelog on demand', async () => {
    const { frame, search, done } = await open();
    for (const query of ['whats new', "what's new", ':act changelog']) {
      await search.fill(query);
      await frame.getByText('What’s New', { exact: true }).waitFor();
    }
    const opened = context.waitForEvent('page');
    await search.press('Enter');
    await (await opened).waitForURL(base + 'whats-new.html');
    await done();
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
});

describe('Copy clean URL', () => {
  async function captureClipboard(frame, mode = 'write') {
    const writes = [];
    await page.exposeFunction('recordClipboardWrite', (method, text) => {
      writes.push({ method, text });
    });
    // Exercise the palette without writing to the machine's clipboard.
    await frame.evaluate((mode) => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(text) {
            if (mode !== 'write') throw new Error('Clipboard API blocked');
            await globalThis.recordClipboardWrite('writeText', text);
          },
        },
      });
      document.execCommand = (command) => {
        if (command !== 'copy' || mode !== 'fallback') return false;
        const clipboardData = new DataTransfer();
        const event = new ClipboardEvent('copy', { cancelable: true, clipboardData });
        if (document.dispatchEvent(event)) return false;
        void globalThis.recordClipboardWrite('copy', clipboardData.getData('text/plain'));
        return true;
      };
    }, mode);
    return writes;
  }

  for (const [label, input, expected] of [
    [
      'strips every query parameter and preserves the path and fragment',
      '/Alpha%3Fpath?utm_source=test&tag=one&tag=two&empty=#section?highlight=1',
      '/Alpha%3Fpath#section?highlight=1',
    ],
    ['copies an already clean URL unchanged', '/Alpha#section?keep=1', '/Alpha#section?keep=1'],
  ]) {
    test(label, async () => {
      const original = new URL(input, page.url()).href;
      const clean = new URL(expected, original).href;
      await page.goto(original);
      const { frame, search, choose, done } = await open();
      const writes = await captureClipboard(frame);
      await search.fill(':act Copy clean URL');
      await choose('Copy clean URL');
      await done();
      assert.deepEqual(writes, [{ method: 'writeText', text: clean }]);
      assert.equal(page.url(), original);
    });
  }

  test('copies the referred tab through the fallback without switching tabs', async () => {
    const beta = await fixture('Beta?ref=elsewhere#details');
    const { frame, search, choose, done } = await open();
    const writes = await captureClipboard(frame, 'fallback');
    await search.fill(':ref Beta');
    await choose('Beta');
    await choose('Copy clean URL');
    await done();
    await waitForState(
      async () => writes,
      (list) => list.length > 0,
    );
    assert.deepEqual(writes, [{ method: 'copy', text: new URL('/Beta#details', beta.url()).href }]);
    assert.equal((await tabs()).find((tab) => tab.active).url, page.url());
    assert.match(beta.url(), /\/Beta\?ref=elsewhere#details$/);
  });

  test('reports clipboard failure and keeps the palette open', async () => {
    const { frame, search, choose } = await open();
    const writes = await captureClipboard(frame, 'blocked');
    await search.fill(':act Copy clean URL');
    await choose('Copy clean URL');
    await frame.getByText('Could not copy the URL.', { exact: true }).waitFor();
    assert.deepEqual(writes, []);
  });
});

describe('Bookmarks', () => {
  const bookmarksFor = (url) => worker.evaluate((url) => chrome.bookmarks.search({ url }), url);

  beforeEach(async () => {
    // The launcher tests share a disposable Chromium profile.
    await worker.evaluate(async () => {
      const [root] = await chrome.bookmarks.getTree();
      for (const folder of root.children) {
        for (const entry of folder.children) await chrome.bookmarks.removeTree(entry.id);
      }
    });
  });

  test('shows empty and missing bookmark messages', async () => {
    const { frame, search, choose } = await action('Show bookmarks');
    await frame.getByText('No saved bookmarks', { exact: true }).waitFor();
    await search.press('Escape');
    assert.equal(await frame.locator('#path').innerText(), ':act');
    assert.equal(await search.inputValue(), 'Show bookmarks');
    await search.fill('Remove bookmark');
    await choose('Remove bookmark');
    await frame.getByText('No bookmark for this URL.', { exact: true }).waitFor();
  });

  test('saves to the default folder and prevents duplicate URLs', async () => {
    const url = page.url() + '?view=full';
    await page.goto(url);
    const add = await action('Add bookmark');
    await add.frame.getByText('Save bookmark', { exact: true }).waitFor();
    assert.deepEqual(await bookmarksFor(url), []);
    await add.search.press('Enter');
    await add.done();
    const saved = await bookmarksFor(url);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Alpha');
    const [folder] = await worker.evaluate((id) => chrome.bookmarks.get(id), saved[0].parentId);
    assert.equal(folder.folderType, 'other');

    const duplicate = await action('Add bookmark');
    await duplicate.choose('Save bookmark');
    await duplicate.frame.getByText('This URL is already bookmarked.', { exact: true }).waitFor();
    assert.deepEqual(
      (await bookmarksFor(url)).map(({ id }) => id),
      [saved[0].id],
    );
  });

  test('saves a referred tab in the chosen nested folder', async () => {
    const beta = await fixture('Beta');
    const targetId = await worker.evaluate(async () => {
      const work = await chrome.bookmarks.create({ title: 'Work' });
      const personal = await chrome.bookmarks.create({ title: 'Personal' });
      await chrome.bookmarks.create({ title: 'Reading', parentId: personal.id });
      const target = await chrome.bookmarks.create({ title: 'Reading', parentId: work.id });
      return target.id;
    });
    const { frame, search, choose, done } = await open();
    await search.fill(':ref Beta');
    await choose('Beta');
    await choose('Add bookmark');
    await frame.getByPlaceholder('Find a folder…').waitFor();
    await search.fill('work reading');
    assert.deepEqual(await frame.locator('.result-title').allTextContents(), ['Reading']);
    await choose('Reading');
    await done();
    const saved = await bookmarksFor(beta.url());
    assert.equal(saved.length, 1);
    assert.equal(saved[0].title, 'Beta');
    assert.equal(saved[0].parentId, targetId);
    assert.deepEqual(await bookmarksFor(page.url()), []);
    assert.equal((await tabs()).find((tab) => tab.active).url, page.url());
  });

  test('finds saved bookmarks by title, URL or folder and opens the result', async () => {
    const url = 'http://127.0.0.1/Destination?view=saved';
    await worker.evaluate(async (url) => {
      const folder = await chrome.bookmarks.create({ title: 'Reference' });
      await chrome.bookmarks.create({ title: 'Saved guide', url, parentId: folder.id });
    }, url);
    const { frame, search, choose } = await action('Show bookmarks');
    await frame.getByText('Saved guide', { exact: true }).waitFor();
    for (const query of ['saved guide', 'destination?view', 'reference']) {
      await search.fill(query);
      assert.deepEqual(await frame.locator('.result-title').allTextContents(), ['Saved guide']);
    }
    await search.fill('missing');
    await frame.getByText('No matching bookmarks', { exact: true }).waitFor();
    await search.fill('reference');
    const opened = context.waitForEvent('page');
    await choose('Saved guide');
    await (await opened).waitForURL(url);
    assert.equal(await page.title(), 'Alpha');
  });

  test('removes a referred tab’s single exact match and keeps other bookmarks', async () => {
    const beta = await fixture('Beta');
    const sourceUrl = page.url();
    const targetUrl = beta.url();
    const variantUrl = targetUrl + '?view=saved';
    await worker.evaluate(
      async (urls) => {
        for (const url of urls) await chrome.bookmarks.create({ title: 'Saved page', url });
      },
      [sourceUrl, targetUrl, variantUrl],
    );
    const { search, choose, done } = await open();
    await search.fill(':ref Beta');
    await choose('Beta');
    await choose('Remove bookmark');
    await done();
    assert.deepEqual(await bookmarksFor(targetUrl), []);
    assert.equal((await bookmarksFor(sourceUrl)).length, 1);
    assert.equal((await bookmarksFor(variantUrl)).length, 1);
    assert.equal((await tabs()).find((tab) => tab.active).url, sourceUrl);
  });

  test('removes only the chosen duplicate, then removes the other from its action menu', async () => {
    const url = page.url();
    const { work, personal } = await worker.evaluate(async (url) => {
      const workFolder = await chrome.bookmarks.create({ title: 'Work' });
      const personalFolder = await chrome.bookmarks.create({ title: 'Personal' });
      const work = await chrome.bookmarks.create({
        title: 'Saved page',
        url,
        parentId: workFolder.id,
      });
      const personal = await chrome.bookmarks.create({
        title: 'Saved page',
        url,
        parentId: personalFolder.id,
      });
      return { work, personal };
    }, url);
    const remove = await action('Remove bookmark');
    await remove.frame.getByPlaceholder('Choose a bookmark to remove…').waitFor();
    assert.equal((await bookmarksFor(url)).length, 2);
    await remove.search.fill('work');
    await remove.choose(work.title);
    await remove.done();
    assert.deepEqual(
      (await bookmarksFor(url)).map(({ id }) => id),
      [personal.id],
    );

    const show = await action('Show bookmarks');
    await show.frame.getByText(personal.title, { exact: true }).waitFor();
    await show.search.press('Shift+Enter');
    await show.choose('Remove bookmark');
    await show.done();
    assert.deepEqual(await bookmarksFor(url), []);
    assert.equal(await page.title(), 'Alpha');
  });
});
