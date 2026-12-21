import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTabCommands } from '../src/js/palette-tab-commands.js';
import { createPaletteFixture } from './support/palette-fixture.js';
import { mockMethods, recordCalls } from './support/chrome-mock.js';

function setup() {
  const tabs = [
    {
      id: 1,
      index: 0,
      windowId: 7,
      groupId: -1,
      pinned: false,
      title: 'Current',
      url: 'https://example.com',
    },
    { id: 2, index: 1, windowId: 7, groupId: -1, pinned: false, title: 'Partner' },
    { id: 3, index: 2, windowId: 7, groupId: 8, pinned: false, title: 'Grouped' },
    { id: 4, index: 3, windowId: 7, groupId: -1, pinned: true, title: 'Pinned' },
  ];
  const calls = [];
  const record = recordCalls(calls);
  const ui = createPaletteFixture();
  const callbacks = mockMethods(calls, [
    'completeBrowserAction',
    'addBookmark',
    'removeTabBookmark',
    'moveSelectedTab',
    'runPageAction',
    'changeZoom',
    'chooseGroupForTab',
    'renameTabGroup',
    'chooseTabGroupColor',
    'foldTabGroup',
    'ungroupTabGroup',
    'deleteTabGroup',
    'ungroupTab',
  ]);
  globalThis.chrome = {
    tabs: {
      ...mockMethods(calls, ['createSplit', 'unsplit', 'update', 'duplicate', 'remove']),
      query: async () => tabs,
      get: async (id) => tabs.find((tab) => tab.id === id),
    },
    tabGroups: { TAB_GROUP_ID_NONE: -1 },
  };
  const commands = createTabCommands({
    ...ui,
    ...callbacks,
    sourceTabId: 1,
    getTabs: () => tabs,
    tabRows: (query, makeRow) =>
      tabs.filter((tab) => tab.title.toLowerCase().includes(query.toLowerCase())).map(makeRow),
    completeBrowserAction: record('action'),
  });
  return { ...ui, tabs, calls, commands };
}

test('tab commands reflect availability and the current or referred tab', () => {
  const { commands, tabs } = setup();
  assert.deepEqual(commands(999), []);
  assert.ok(commands(1).find(({ title }) => title === 'Close current tab'));
  const referred = commands(4);
  for (const title of [
    'Add bookmark',
    'Remove bookmark',
    'Copy clean URL',
    'Scroll to top',
    'Print',
    'Hard reload',
    'Add tab to group',
    'Rename group',
  ]) {
    assert.equal(referred.find((row) => row.title === title).disabled, true, title);
  }
  assert.ok(referred.find(({ title }) => title === 'Unpin tab'));
  tabs[2].url = 'file:///tmp/example.html';
  tabs[2].mutedInfo = { muted: true };
  const grouped = commands(3);
  assert.equal(grouped.find(({ title }) => title === 'Print').disabled, false);
  assert.equal(grouped.find(({ title }) => title === 'Rename group').disabled, false);
  assert.ok(grouped.find(({ title }) => title === 'Unmute'));
  delete chrome.tabs.createSplit;
  assert.ok(!commands(1).some(({ title }) => title === 'Split'));
});

test('split picker offers only eligible tabs and a new tab, preserving the source id', async () => {
  const { commands, rows, calls } = setup();
  commands(1)
    .find(({ title }) => title === 'Split')
    .run();
  assert.deepEqual(
    rows().map(({ title }) => title),
    ['Partner', 'New tab'],
  );
  await rows('Partner')[0].run();
  await rows('New tab')[0].run();
  assert.deepEqual(calls, [
    [
      'action',
      {
        type: 'palette-split-view',
        targetTabId: 1,
        operation: 'split',
        expectedSplitId: -1,
        otherTabId: 2,
      },
    ],
    [
      'action',
      {
        type: 'palette-split-view',
        targetTabId: 1,
        operation: 'split',
        expectedSplitId: -1,
        otherTabId: undefined,
      },
    ],
  ]);
});

test('split commands retain pane order and replacement excludes incompatible tabs', async () => {
  const { commands, rows, calls, tabs } = setup();
  tabs[0].splitViewId = tabs[1].splitViewId = 10;
  tabs[2].groupId = -1;
  const split = commands(2);
  const run = (title) => split.find((row) => row.title === title).run();
  run('Replace');
  assert.deepEqual(
    rows().map(({ title }) => title),
    ['Grouped'],
  );
  await rows()[0].run();
  for (const title of ['Swap', 'Unsplit', 'Close left', 'Close right']) await run(title);
  assert.deepEqual(
    calls.map(([, { operation, targetTabId, expectedSplitId, otherTabId }]) => [
      operation,
      targetTabId,
      expectedSplitId,
      otherTabId,
    ]),
    [
      ['replace', 2, 10, 3],
      ['swap', 2, 10, undefined],
      ['unsplit', 2, 10, undefined],
      ['close-left', 2, 10, 1],
      ['close-right', 2, 10, 2],
    ],
  );
});

test('tab command callbacks retain tab ids and operation parameters', async () => {
  const { commands, tabs, calls } = setup();
  const rows = commands(1);
  const run = (title) => rows.find((row) => row.title === title).run();
  for (const title of [
    'Pin tab',
    'Add bookmark',
    'Remove bookmark',
    'Move tab left',
    'Move tab right',
    'Move tab to leftmost position',
    'Move tab to rightmost position',
    'Scroll to top',
    'Scroll to bottom',
    'Print',
    'Zoom in',
    'Zoom out',
    'Reset zoom',
    'Hard reload',
    'Duplicate',
    'Mute',
    'Add tab to group',
    'Close current tab',
  ])
    await run(title);
  assert.deepEqual(calls, [
    ['update', 1, { pinned: true }],
    ['addBookmark', tabs[0]],
    ['removeTabBookmark', tabs[0]],
    ['moveSelectedTab', tabs[0], -1],
    ['moveSelectedTab', tabs[0], 1],
    ['moveSelectedTab', tabs[0], -1, true],
    ['moveSelectedTab', tabs[0], 1, true],
    ['runPageAction', tabs[0], { type: 'palette-scroll', toBottom: false }],
    ['runPageAction', tabs[0], { type: 'palette-scroll', toBottom: true }],
    ['runPageAction', tabs[0], { type: 'palette-print' }],
    ['changeZoom', 1, 1],
    ['changeZoom', 1, -1],
    ['changeZoom', 1, 0],
    ['action', { type: 'palette-hard-reload', targetTabId: 1 }],
    ['duplicate', 1],
    ['update', 1, { muted: true }],
    ['chooseGroupForTab', tabs[0]],
    ['remove', 1],
  ]);
  calls.length = 0;
  const grouped = commands(3);
  for (const title of [
    'Rename group',
    'Change group color',
    'Fold group',
    'Ungroup tabs',
    'Delete group',
    'Remove tab from group',
  ]) {
    await grouped.find((row) => row.title === title).run();
  }
  assert.deepEqual(calls, [
    ['renameTabGroup', 3],
    ['chooseTabGroupColor', 3],
    ['foldTabGroup', 3],
    ['ungroupTabGroup', 3],
    ['deleteTabGroup', 3],
    ['ungroupTab', 3],
  ]);
});
