import assert from 'node:assert/strict';
import test from 'node:test';
import { canPairWith, splitPanes } from '../src/js/split-view.js';

const current = { id: 1, windowId: 1, pinned: false, groupId: 3, index: 2 };
const other = { ...current, id: 2, index: 1 };

test('pairing requires a distinct free tab with matching window, pin and group', () => {
  assert.equal(canPairWith(current, other), true);
  const changes = [{ id: 1 }, { windowId: 2 }, { pinned: true }, { groupId: 4 }, { splitViewId: 0 }];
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
