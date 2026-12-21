import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { mockMethods } from './support/chrome-mock.js';
import {
  changeTabZoom,
  closeDuplicateTabs,
  closeTabsFrom,
  moveTab,
  reopenClosedTab,
  runBatchTabAction,
} from '../src/js/tab-actions.js';

const palette = new URL('../src/html/palette.html?token=test', import.meta.url).href;
let tabs, calls;
beforeEach(() => {
  calls = [];
  tabs = Array.from({ length: 6 }, (_, index) => ({
    index,
    id: index,
    windowId: 7,
    pinned: index < 2,
    groupId: -1,
  }));
  globalThis.chrome = {
    extension: { inIncognitoContext: false },
    windows: {
      getAll: async (options) => {
        assert.deepEqual(options, { windowTypes: ['normal'] });
        return [
          { id: 7, incognito: false },
          { id: 8, incognito: true },
        ];
      },
    },
    tabGroups: { TAB_GROUP_ID_NONE: -1 },
    tabs: {
      query: async ({ windowId }) => tabs.filter((tab) => tab.windowId === windowId),
      get: async (id) => {
        if (!tabs[id]) throw Error('closed');
        return tabs[id];
      },
    },
  };
  Object.assign(
    chrome.tabs,
    mockMethods(calls, [
      'move',
      'remove',
      'reload',
      'duplicate',
      'update',
      'ungroup',
      'setZoom',
      'setZoomSettings',
    ]),
  );
});

for (const [action, method, id, change] of [
  ['reload', 'reload', 2],
  ['duplicate', 'duplicate', 2],
  ['close', 'remove', 2],
  ['mute', 'update', 2, { muted: true }],
  ['unmute', 'update', 3, { muted: false }],
  ['pin', 'update', 2, { pinned: true }],
  ['unpin', 'update', 0, { pinned: false }],
  ['ungroup', 'ungroup', 3],
]) {
  test(`batch ${action} applies only to eligible tabs and deduplicates IDs`, async () => {
    tabs[3].mutedInfo = { muted: true };
    tabs[3].groupId = 12;
    const ids = ['pin', 'unpin'].includes(action)
      ? [0, 2]
      : change || action === 'ungroup'
        ? [2, 3]
        : [id];
    assert.deepEqual(await runBatchTabAction(action, [...ids, id]), { ok: true, failedTabIds: [] });
    assert.deepEqual(calls, [[method, id, ...(change ? [change] : [])]]);
  });
}

test('batch skips private windows, palette and stale tabs, processing source last', async () => {
  tabs[2].windowId = 8;
  tabs[3].pendingUrl = palette;
  const result = await runBatchTabAction('close', [1, 2, 3, 90, 4, 5], 1);
  assert.deepEqual(result.failedTabIds, [2, 3, 90]);
  assert.deepEqual(calls, [
    ['remove', 4],
    ['remove', 5],
    ['remove', 1],
  ]);
});

test('invalid batch requests fail before any change', async () => {
  for (const ids of [null, [], [1, -1], [2, '3'], [1.5]]) {
    await assert.rejects(runBatchTabAction('close', ids), /Choose/);
  }
  await assert.rejects(runBatchTabAction('constructor', [1]), /Choose/);
  assert.deepEqual(calls, []);
});

test('reopen skips closed windows and restores only the newest individual tab', async () => {
  chrome.sessions = {
    getRecentlyClosed: async () => [
      { window: { sessionId: 'window' } },
      { tab: { sessionId: 'latest' } },
      { tab: { sessionId: 'older' } },
    ],
    restore: async (id) => calls.push(id),
  };
  await reopenClosedTab();
  assert.deepEqual(calls, ['latest']);
});

test('reopen reports when no individual tab can be restored', async () => {
  chrome.sessions = { getRecentlyClosed: async () => [] };
  await assert.rejects(reopenClosedTab(), /No recently closed tabs/);
});

test('duplicate cleanup favors pinned, active and target tabs, then the first copy', async () => {
  const urls = ['a', 'a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'd?q', 'd#part'];
  tabs = urls.map((url, id) => ({ id, url, windowId: 7, pinned: id < 2, active: id === 4 }));
  tabs.push({ id: 11, url: 'a', windowId: 8 });
  await closeDuplicateTabs(6, 7);
  assert.deepEqual(calls, [['remove', [2, 3, 5, 8]]]);
});

test('duplicate cleanup skips missing URLs, navigation and palette tabs', async () => {
  tabs[0].url = tabs[1].url = palette;
  tabs[2].url = tabs[3].url = 'a';
  tabs[3].pendingUrl = 'b';
  tabs.push({ id: 6, windowId: 7, url: palette });
  await closeDuplicateTabs(2, 7);
  await assert.rejects(closeDuplicateTabs(99, 7), /moved or closed/);
  assert.deepEqual(calls, []);
});

test('close operations protect pinned, current, palette and other-window tabs', async () => {
  tabs[5].url = palette;
  tabs.push({ id: 6, index: 6, windowId: 8 });
  await closeTabsFrom(3, 7, true);
  await closeTabsFrom(3, 7, false);
  await closeTabsFrom(4, 7, true);
  await assert.rejects(closeTabsFrom(99, 7, false), /moved or closed/);
  assert.deepEqual(calls, [
    ['remove', [4]],
    ['remove', [2, 4]],
  ]);
});

test('moves respect pinned and group boundaries and skip adjacent groups in both directions', async () => {
  tabs[3].groupId = tabs[4].groupId = 9;
  for (const [id, direction, edge, target] of [
    [0, 1, true, 1],
    [1, 1, false, null],
    [2, -1, true, null],
    [2, 1, false, 4],
    [5, -1, false, 3],
    [3, -1, false, null],
    [3, 1, true, 4],
    [4, 1, false, null],
    [5, -1, true, 2],
  ]) {
    assert.equal(await moveTab(id, 7, direction, edge), target !== null);
    assert.deepEqual(calls.splice(0), target === null ? [] : [['move', id, { index: target }]]);
  }
  await assert.rejects(moveTab(0, 8, 1), /moved or closed/);
});

test('zoom uses per-tab settings, tolerates rounding and stops at limits', async () => {
  for (const [current, direction, target] of [
    [1, 1, 1.1],
    [1.1001, -1, 1],
    [2, 0, 0],
    [5, 1, null],
    [0.25, -1, null],
  ]) {
    chrome.tabs.getZoom = async () => current;
    assert.equal(await changeTabZoom(2, direction), target !== null);
    assert.deepEqual(
      calls.splice(0),
      target === null
        ? []
        : [
            ['setZoomSettings', 2, { mode: 'automatic', scope: 'per-tab' }],
            ['setZoom', 2, target],
          ],
    );
  }
});
