import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGroupActions } from '../src/js/palette-groups.js';
import { createPaletteFixture } from './support/palette-fixture.js';
import { recordCalls } from './support/chrome-mock.js';

function setup() {
  const tabs = [
    { id: 1, windowId: 7, groupId: -1 },
    { id: 2, windowId: 7, groupId: 8 },
  ];
  const groups = [{ id: 8, windowId: 7, title: 'Work', color: 'blue', collapsed: false }];
  const calls = [];
  const record = recordCalls(calls);
  const ui = createPaletteFixture();
  globalThis.chrome = {
    tabs: {
      get: async (id) => tabs.find((tab) => tab.id === id),
      query: async ({ groupId }) => tabs.filter((tab) => tab.groupId === groupId),
      group: async (options) => {
        calls.push(['group', options]);
        const id = options.groupId ?? 9;
        for (const tab of tabs.filter((tab) => options.tabIds.includes(tab.id))) tab.groupId = id;
        return id;
      },
      ungroup: record('ungroup'),
      remove: record('remove'),
    },
    tabGroups: {
      TAB_GROUP_ID_NONE: -1,
      get: async (id) => groups.find((group) => group.id === id),
      query: async ({ windowId }) => groups.filter((group) => group.windowId === windowId),
      update: record('update'),
    },
  };
  const actions = createGroupActions({
    ...ui,
    sourceTabId: 1,
    getTabs: () => tabs,
    getGroups: () => groups,
    updateCachedTab: (tab) => calls.push(['cache', tab]),
  });
  return { ...ui, tabs, groups, calls, actions };
}

test('group picker prioritizes exact matches and groups only missing members', async () => {
  const { actions, rows, calls, dismissals } = setup();
  actions.chooseGroupForTabs(() => [1, 2], 7, { batch: true });
  assert.equal(rows('work')[0].title, 'Work');
  await rows('work')[0].run();
  assert.deepEqual(calls, [['group', { tabIds: [1], groupId: 8 }]]);
  await rows('work')[0].run();
  assert.equal(calls.length, 1);
  assert.equal(dismissals(), 2);
});

test('new group naming retries the existing group when saving fails', async () => {
  const { actions, rows, tabs, calls } = setup();
  actions.chooseGroupForTab(tabs[0]);
  rows()
    .find(({ title }) => title === 'New group')
    .run();
  assert.equal(rows()[0].disabled, true);
  const update = chrome.tabGroups.update;
  chrome.tabGroups.update = async () => {
    throw new Error('save failed');
  };
  await assert.rejects(rows('Personal')[0].run(), /save failed/);
  chrome.tabGroups.update = update;
  await rows('Personal')[0].run();
  assert.deepEqual(calls, [
    ['group', { tabIds: [1], createProperties: { windowId: 7 } }],
    ['update', 9, { title: 'Personal' }],
  ]);
});

test('typed group creation reuses a matching group discovered after opening the picker', async () => {
  const { actions, rows, tabs, groups, calls } = setup();
  actions.chooseGroupForTab(tabs[0]);
  const create = rows('Personal')[0];
  groups.push({ id: 9, title: 'Personal', windowId: 7 });
  await create.run();
  assert.deepEqual(calls, [['group', { tabIds: [1], groupId: 9 }]]);
});

test('group picker rejects pinned tabs and stale group destinations', async () => {
  const { actions, rows, tabs, groups, calls } = setup();
  actions.chooseGroupForTab(tabs[0]);
  const work = rows('Work')[0];
  tabs[0].pinned = true;
  assert.deepEqual(rows(), []);
  await assert.rejects(work.run(), /unpinned tabs/);
  groups[0].windowId = 10;
  await assert.rejects(work.run(), /moved to another window/);
  assert.deepEqual(calls, []);
});

test('tab group commands rename, recolor, fold, ungroup and delete', async () => {
  const { actions, rows, calls, steps, inputSelections } = setup();
  await actions.renameTabGroup(2);
  assert.equal(steps.at(-1).options.initialQuery, 'Work');
  assert.equal(inputSelections(), 1);
  await rows('')[0].run();
  await actions.chooseTabGroupColor(2);
  assert.equal(rows()[0].title, 'Blue');
  await rows('red')[0].run();
  await actions.foldTabGroup(2);
  await actions.ungroupTabGroup(2);
  await actions.deleteTabGroup(2);
  await actions.ungroupTab(2);
  assert.deepEqual(calls, [
    ['update', 8, { title: '' }],
    ['update', 8, { color: 'red' }],
    ['update', 8, { collapsed: true }],
    ['ungroup', [2]],
    ['remove', [2]],
    ['ungroup', 2],
  ]);
});

test('group commands recheck membership and handle already ungrouped tabs', async () => {
  const { actions, rows, tabs, calls } = setup();
  await actions.renameTabGroup(2);
  tabs[1].groupId = -1;
  await assert.rejects(rows('Changed')[0].run(), /changed groups/);
  await assert.rejects(actions.foldTabGroup(2), /not in a group/);
  await actions.ungroupTab(2);
  assert.deepEqual(calls, [['cache', tabs[1]]]);
});

test('group overview commands open tabs and unfold without selecting a specific member', async () => {
  const { actions, groups, rows, destinations, calls } = setup();
  const commands = actions.groupCommands({ ...groups[0], collapsed: true });
  const run = (title) => commands.find((row) => row.title === title).run();
  await run('Rename group');
  await rows('Renamed')[0].run();
  await run('Change group color');
  await rows('green')[0].run();
  await run('Unfold group');
  run('Open new tab in group');
  await run('Ungroup tabs');
  await run('Delete group');
  assert.deepEqual(destinations, [{ action: {}, groupId: 8 }]);
  assert.deepEqual(calls, [
    ['update', 8, { title: 'Renamed' }],
    ['update', 8, { color: 'green' }],
    ['update', 8, { collapsed: false }],
    ['ungroup', [2]],
    ['remove', [2]],
  ]);
});
