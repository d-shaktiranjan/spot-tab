import assert from 'node:assert/strict';
import test from 'node:test';
import { canPairWith, splitPanes, manageSplit } from '../src/js/split-view.js';

const current = { id: 1, windowId: 1, pinned: false, groupId: 3, index: 2 };
const other = { ...current, id: 2, index: 1 };

test('pairing requires a distinct free tab with matching window, pin and group', () => {
  assert.equal(canPairWith(current, other), true);
  const changes = [
    { id: 1 },
    { windowId: 2 },
    { pinned: true },
    { groupId: 4 },
    { splitViewId: 0 },
  ];
  for (const change of changes) {
    assert.equal(canPairWith(current, { ...other, ...change }), false);
  }
});

test('panes follow tab order and ignore other windows even for split ID zero', () => {
  const right = { ...current, splitViewId: 0 };
  const left = { ...other, splitViewId: 0 };
  const unrelated = { ...left, id: 3, windowId: 2 };
  assert.deepEqual(splitPanes(right, [unrelated, right, left]), [left, right]);
  assert.deepEqual(splitPanes(right, [unrelated, right]), []);
  assert.deepEqual(splitPanes(current, [current, other]), []);
});

function splitFixture(split = 8, activate = true) {
  const calls = [];
  const tabs = [
    { ...other, splitViewId: split },
    { ...current, splitViewId: split },
    { ...current, id: 3, index: 5 },
  ];
  globalThis.chrome = {
    tabs: { query: async ({ windowId }) => tabs.filter((t) => t.windowId === windowId) },
  };
  for (const method of ['create', 'createSplit', 'unsplit', 'move', 'remove', 'update']) {
    chrome.tabs[method] = async (...args) => calls.push([method, ...args]);
  }
  const run = (operation, otherTabId, expectedSplitId = split) =>
    manageSplit({ tabId: 1, windowId: 1, activate }, { operation, otherTabId, expectedSplitId });
  return { run, calls, tabs };
}

test('split with new or existing tab respects activation and pane order', async () => {
  const { run, calls } = splitFixture(-1, false);
  await run('split');
  await run('split', 3);
  assert.deepEqual(calls, [
    ['create', { windowId: 1, splitWithTabId: 1, active: false }],
    ['move', 3, { index: 3 }],
    ['createSplit', [1, 3]],
  ]);
});

for (const [operation, id, expected] of [
  ['close-left', 2, [['remove', 2]]],
  ['close-right', 1, [['remove', 1]]],
  ['unsplit', undefined, [['unsplit', 8]]],
  [
    'swap',
    undefined,
    [
      ['unsplit', 8],
      ['move', 2, { index: 2 }],
      ['createSplit', [1, 2]],
    ],
  ],
  [
    'replace',
    3,
    [
      ['unsplit', 8],
      ['move', 3, { index: 2 }],
      ['createSplit', [2, 3]],
      ['update', 3, { active: true }],
    ],
  ],
]) {
  test(`split ${operation} targets the intended panes`, async () => {
    const { run, calls } = splitFixture();
    await run(operation, id);
    assert.deepEqual(calls, expected);
  });
}

test('split actions refuse stale, incompatible or unavailable targets', async () => {
  const { run, calls, tabs } = splitFixture();
  await assert.rejects(run('close-left', 1), /panes changed/);
  await assert.rejects(run('unsplit', undefined, 9), /changed split/);
  await assert.rejects(run('replace', 2), /paired/);
  await assert.rejects(run('unknown'), /unavailable/);
  tabs.shift();
  await assert.rejects(run('swap'), /not split/);
  delete chrome.tabs.createSplit;
  await assert.rejects(run('swap'), /unavailable/);
  assert.deepEqual(calls, []);
});

test('failed replacement restores position and original split without activating the new tab', async () => {
  const { run, calls } = splitFixture();
  const create = chrome.tabs.createSplit;
  chrome.tabs.createSplit = async (ids) => {
    await create(ids);
    if (ids.includes(3)) throw Error('pair failed');
  };
  await assert.rejects(run('replace', 3), /pair failed/);
  assert.deepEqual(calls, [
    ['unsplit', 8],
    ['move', 3, { index: 2 }],
    ['createSplit', [2, 3]],
    ['move', 3, { index: 5 }],
    ['createSplit', [2, 1]],
  ]);
});
