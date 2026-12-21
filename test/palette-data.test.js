import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  command,
  filterRows,
  filterPlaceholder,
  findPreviousTab,
  groupTitle,
  label,
  launchHost,
  visibleTabSnapshot,
} from '../src/js/palette-data.js';

test('visible snapshot isolates private windows, removes palette tabs and sorts the source window first', () => {
  const windows = [
    { id: 1, incognito: false },
    { id: 2, incognito: false },
    { id: 3, incognito: true },
  ];
  const palette = new URL('../src/html/palette.html?token=test', import.meta.url).href;
  const tabs = [
    { id: 1, windowId: 1, index: 0 },
    { id: 2, windowId: 2, index: 1 },
    { id: 3, windowId: 2, index: 0 },
    { id: 4, windowId: 3, index: 0 },
    { id: 5, windowId: 2, index: 2, pendingUrl: palette },
  ];
  const groups = [{ windowId: 2 }, { windowId: 3 }];

  const normal = visibleTabSnapshot(windows, tabs, groups, false, 2);
  assert.deepEqual([...normal.visibleWindows], [1, 2]);
  assert.deepEqual(
    normal.tabs.map(({ id }) => id),
    [3, 2, 1],
  );
  assert.deepEqual(normal.groups, [groups[0]]);
  const privateSnapshot = visibleTabSnapshot(windows, tabs, groups, true, 3);
  assert.deepEqual(privateSnapshot.tabs, [tabs[3]]);
  assert.deepEqual(privateSnapshot.groups, [groups[1]]);
});

test('previous tab uses current-window history and falls back to last access time', () => {
  const tabs = [
    { id: 1, windowId: 1, lastAccessed: 10 },
    { id: 2, windowId: 1, lastAccessed: 20 },
    { id: 3, windowId: 1, lastAccessed: 30 },
    { id: 4, windowId: 2, lastAccessed: 40 },
  ];
  assert.equal(findPreviousTab(tabs, 1, 1, [4, 1, 2, 3]), tabs[1]);
  assert.equal(findPreviousTab(tabs, 1, 1, [4]), tabs[2]);
  assert.equal(findPreviousTab([tabs[0]], 1, 1, []), undefined);
});

test('command rows match all terms across title, description and aliases', () => {
  const run = () => {};
  const rows = [
    command('What’s New', 'Release notes', run, { searchKeywords: "whats what's" }),
    command('History', undefined, run),
  ];
  assert.deepEqual(filterRows(rows, 'WHATS notes'), [rows[0]]);
  assert.deepEqual(filterRows(rows, 'history'), [rows[1]]);
  assert.deepEqual(filterRows(rows, ' '), rows);
  assert.equal(label({ title: 'Title', url: 'url' }), 'Title');
  assert.equal(label({ url: 'url' }), 'url');
  assert.equal(label({}), 'Untitled tab');
  assert.equal(groupTitle({ title: 'Work' }), 'Work');
  assert.equal(groupTitle({}), 'Unnamed group');
  assert.equal(filterPlaceholder({ resultType: 'action' }), 'Find an action…');
  assert.equal(filterPlaceholder({ resultType: 'tab' }), 'Find a tab…');
});

test('launch host appears only for valid configured keywords outside filter scope', () => {
  const keywords = [{ key: 'g', url: 'https://www.google.com/?q={query}' }];
  assert.equal(launchHost({ query: 'G notes' }, keywords), 'google.com');
  assert.equal(launchHost({ query: 'g notes', scope: 'tab' }, keywords), '');
  for (const query of ['', 'new', 'unknown']) assert.equal(launchHost({ query }, keywords), '');
  assert.equal(launchHost({ query: 'g notes' }, [{ key: 'g', url: 'file:///tmp' }]), '');
});
