import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createEvent, recordCalls } from './support/chrome-mock.js';

const palette = new URL('../src/html/palette.html', import.meta.url).href;
const active = { id: 4, windowId: 2, url: 'https://example.org/docs' };
const listeners = {
  runtime: {
    onMessage: createEvent(),
    onStartup: createEvent(),
    onInstalled: createEvent(),
    getURL: () => palette,
  },
  tabs: { onActivated: createEvent(), onRemoved: createEvent(), onDetached: createEvent() },
  windows: { onRemoved: createEvent() },
  storage: { onChanged: createEvent() },
  action: { onClicked: createEvent() },
  commands: { onCommand: createEvent() },
};
globalThis.chrome = listeners;
await import('../src/js/background.js');

let session, calls;
beforeEach(() => {
  calls = [];
  session = {};
  const record = recordCalls(calls);
  globalThis.chrome = {
    ...listeners,
    runtime: { ...listeners.runtime, sendMessage: async () => undefined },
    action: {
      ...listeners.action,
      setPopup: record('popup'),
      openPopup: record('open'),
      setTitle: record('title'),
    },
    storage: {
      ...listeners.storage,
      local: { get: async (defaults) => defaults },
      session: {
        get: async (key) => (key === null ? { ...session } : { [key]: session[key] }),
        set: async (values) => Object.assign(session, values),
        remove: async (keys) => {
          for (const key of [keys].flat()) delete session[key];
        },
      },
    },
    tabs: {
      ...listeners.tabs,
      query: async () => [active],
      get: async () => active,
      create: record('create', { id: 9, windowId: 7 }),
      update: record('update', active),
      group: record('group'),
      remove: record('remove'),
      reload: record('reload'),
      sendMessage: record('message'),
    },
    windows: { ...listeners.windows, update: record('window') },
    scripting: { executeScript: record('inject', [{ result: 'opened' }]) },
    browsingData: { removeCache: record('cache') },
    tabGroups: { get: async () => ({ windowId: 7 }) },
    search: { query: record('search') },
  };
});

function send(type, fields = {}, sender = { url: palette }) {
  const message = { type, sourceTabId: 4, windowId: 2, ...fields };
  return new Promise((resolve) => {
    if (!chrome.runtime.onMessage.emit(message, sender, resolve)) resolve(undefined);
  });
}

test('recent history deduplicates activations and removes detached, closed and removed-window tabs', async () => {
  for (const tabId of [1, 2, 3, 1]) chrome.tabs.onActivated.emit({ tabId, windowId: 2 });
  assert.deepEqual((await send('palette-init')).recentTabIds, [1, 3, 2]);
  chrome.tabs.onDetached.emit(3, { oldWindowId: 2 });
  chrome.tabs.onRemoved.emit(2, { windowId: 2, isWindowClosing: false });
  assert.deepEqual((await send('palette-init')).recentTabIds, [1]);
  chrome.windows.onRemoved.emit(2);
  assert.deepEqual((await send('palette-init')).recentTabIds, []);
});

test('toolbar launch binds the overlay to one frame and discards its session on close', async () => {
  chrome.action.onClicked.emit(active);
  await setImmediate();
  const url = calls[0][1].args[0];
  const token = new URL(url).searchParams.get('token');
  const sender = { url, tab: active, frameId: 3 };
  for (const invalid of [{ frameId: 0 }, { tab: { id: 3 } }, { url: palette + '?token=expired' }]) {
    assert.equal(await send('palette-init', {}, { ...sender, ...invalid }), undefined);
  }
  assert.deepEqual(await send('palette-init', {}, sender), {
    tabId: 4,
    windowId: 2,
    overlay: true,
    recentTabIds: [],
  });
  await send('palette-size', { height: 150, revision: 2 }, sender);
  await send('palette-close', {}, sender);
  assert.deepEqual(calls.slice(1), [
    ['message', 4, { type: 'overlay-size', token, height: 150, revision: 2 }, { frameId: 0 }],
    ['message', 4, { type: 'dismiss-overlay', token }, { frameId: 0 }],
  ]);
  assert.deepEqual(session, {});
  assert.equal(await send('palette-init', {}, sender), undefined);
});

test('blocked injection falls back to the toolbar and a click hint when popup fails', async () => {
  chrome.scripting.executeScript = async () => {
    throw Error('restricted');
  };
  chrome.action.openPopup = async () => {
    throw Error('unavailable');
  };
  chrome.commands.onCommand.emit('open-spot-tab', active);
  await setImmediate();
  assert.deepEqual(session, {});
  assert.deepEqual(calls, [
    ['popup', { tabId: 4, popup: 'src/html/palette.html' }],
    ['title', { tabId: 4, title: 'Click to open Spot Tab on this page' }],
  ]);
});

test('always top right updates popup and bypasses overlay injection', async () => {
  chrome.storage.local.get = async () => ({ alwaysTopRight: true });
  chrome.storage.onChanged.emit({ alwaysTopRight: { newValue: true } }, 'local');
  chrome.commands.onCommand.emit('open-spot-tab');
  await setImmediate();
  const popup = ['popup', { popup: 'src/html/palette.html' }];
  assert.deepEqual(calls, [popup, popup, ['open', { windowId: 2 }]]);
});

test('the shortcut dismisses an existing toolbar popup in the active window', async () => {
  chrome.storage.local.get = async () => ({ alwaysTopRight: true });
  chrome.runtime.sendMessage = recordCalls(calls)('dismiss', true);
  chrome.commands.onCommand.emit('open-spot-tab', active);
  await setImmediate();
  assert.deepEqual(calls, [
    ['popup', { popup: 'src/html/palette.html' }],
    ['dismiss', { type: 'dismiss-toolbar-popup', windowId: 2 }],
  ]);
});

test('switching refuses a previous tab moved to another window', async () => {
  const request = { tabId: 4, sameWindow: true };
  assert.match((await send('palette-switch-tab', { ...request, windowId: 7 })).error, /no longer/);
  assert.deepEqual(await send('palette-switch-tab', request), { ok: true });
  assert.deepEqual(calls, [
    ['update', 4, { active: true }],
    ['window', 2, { focused: true }],
  ]);
});

test('grouped search creates an inactive tab in the destination window before focusing', async () => {
  await send('palette-open-tab', { groupId: 3, action: { query: 'topic' } });
  assert.deepEqual(calls, [
    ['create', { windowId: 7, active: false }],
    ['group', { groupId: 3, tabIds: 9 }],
    ['update', 9, { active: true, url: undefined }],
    ['search', { tabId: 9, text: 'topic' }],
    ['window', 7, { focused: true }],
  ]);
});

test('failed group assignment removes only the new tab', async () => {
  chrome.tabs.group = async () => {
    throw Error('group gone');
  };
  const result = await send('palette-open-tab', { groupId: 3, action: {} });
  assert.equal(result.error, 'group gone');
  assert.deepEqual(calls, [
    ['create', { windowId: 7, active: false }],
    ['remove', 9],
  ]);
});

test('hard reload clears only the site cache and bypasses cache on reload', async () => {
  await send('palette-hard-reload');
  assert.deepEqual(calls, [
    ['cache', { origins: ['https://example.org'] }],
    ['reload', 4, { bypassCache: true }],
  ]);
});

test('hard reload refuses browser pages and stops after navigation', async () => {
  chrome.tabs.get = async () => ({ url: 'chrome://history/' });
  assert.match((await send('palette-hard-reload')).error, /websites/);
  let reads = 0;
  chrome.tabs.get = async () =>
    reads++ ? { ...active, pendingUrl: 'https://other.example/' } : active;
  assert.match((await send('palette-hard-reload')).error, /navigated/);
  assert.deepEqual(calls, [['cache', { origins: ['https://example.org'] }]]);
});

test('print targets the requested tab and dismisses only the source overlay', async () => {
  await send('palette-print');
  await send('palette-print', { targetTabId: 8 });
  assert.deepEqual(
    calls.map(([, script]) => [script.target.tabId, ...script.args]),
    [
      [4, true],
      [8, false],
    ],
  );
});

test('detaching an overlay only clears the matching tab session', async () => {
  session['palette:test'] = { tabId: 4, overlay: true };
  for (const [id, frameId, remaining] of [
    [3, 0, 1],
    [4, 3, 1],
    [4, 0, 0],
  ]) {
    await send('overlay-detached', { token: 'test' }, { tab: { id }, frameId });
    assert.equal(Object.keys(session).length, remaining);
  }
});

test('referred split creates an inactive pane in the target window', async () => {
  chrome.tabs.get = async () => ({ id: 9, windowId: 7 });
  chrome.tabs.query = async ({ windowId }) => [{ id: 9, windowId }];
  chrome.tabs.createSplit = chrome.tabs.unsplit = async () => {};
  const result = await send('palette-split-view', {
    targetTabId: 9,
    operation: 'split',
    expectedSplitId: -1,
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, [['create', { windowId: 7, splitWithTabId: 9, active: false }]]);
});

test('scroll targets the requested tab with the correct direction', async () => {
  await send('palette-scroll', { targetTabId: 8, toBottom: true });
  assert.deepEqual(calls[0][1].target, { tabId: 8 });
  assert.deepEqual(calls[0][1].args, [true]);
});
