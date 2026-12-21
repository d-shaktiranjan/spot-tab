import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBookmarkActions } from '../src/js/palette-bookmarks.js';
import { createPaletteFixture } from './support/palette-fixture.js';
import { recordCalls } from './support/chrome-mock.js';

const tab = { title: 'Documentation', url: 'https://example.org/docs' };
const first = { id: 'a', title: 'Docs', url: tab.url };
const second = { id: 'b', title: 'Other docs', url: tab.url };
const managed = { id: 'c', title: 'Managed', url: tab.url, unmodifiable: 'managed' };
const bookmarklet = { id: 'd', title: 'Script', url: 'javascript:void(0)' };
const tree = [
  {
    children: [
      {
        id: 'work',
        title: 'Work',
        children: [first, { id: 'nested', title: '', children: [second, bookmarklet] }],
      },
      { id: 'managed', title: 'Managed', unmodifiable: 'managed', children: [managed] },
    ],
  },
];

function setup(matches = []) {
  const calls = [];
  const ui = createPaletteFixture();
  const record = recordCalls(calls);
  globalThis.chrome = {
    bookmarks: {
      getTree: async () => tree,
      search: async () => matches,
      create: record('create'),
      remove: record('remove'),
    },
  };
  return { ...ui, calls, actions: createBookmarkActions(ui) };
}

test('bookmark picker includes editable nested folders and saves to chosen destination', async () => {
  const { actions, rows, calls, dismissals } = setup();
  await actions.addBookmark(tab);
  assert.deepEqual(
    rows().map(({ title }) => title),
    ['Save bookmark', 'Work', 'Untitled folder'],
  );
  await rows('Untitled')[0].run();
  assert.deepEqual(calls, [['create', { title: tab.title, url: tab.url, parentId: 'nested' }]]);
  assert.equal(dismissals(), 1);
});

test('duplicate bookmark saving reports the existing bookmark without writing', async () => {
  const { actions, rows, calls, messages } = setup([first]);
  await actions.addBookmark(tab);
  await rows('Save bookmark')[0].run();
  assert.deepEqual(calls, []);
  assert.deepEqual(messages, ['This URL is already bookmarked.']);
});

test('bookmark search includes nested folders and prevents bookmarklet execution', async () => {
  const { actions, rows, destinations, steps } = setup();
  await actions.showBookmarks();
  assert.equal(rows('script')[0].disabled, true);
  const docs = rows('Work docs').find(({ bookmark }) => bookmark.id === 'a');
  docs.run();
  assert.deepEqual(destinations, [{ action: { url: tab.url }, groupId: undefined }]);
  chrome.bookmarks.getTree = async () => [];
  await actions.showBookmarks();
  assert.equal(steps.at(-1).options.emptyText, 'No saved bookmarks');
});

test('bookmark removal distinguishes managed, missing, single and duplicate matches', async () => {
  for (const [matches, message] of [
    [[], 'No bookmark for this URL.'],
    [[managed], 'This bookmark is managed by your browser.'],
  ]) {
    const { actions, messages, calls } = setup(matches);
    await actions.removeTabBookmark(tab);
    assert.deepEqual(messages, [message]);
    assert.deepEqual(calls, []);
  }
  const single = setup([first]);
  await single.actions.removeTabBookmark(tab);
  assert.deepEqual(single.calls, [['remove', first.id]]);
  const duplicate = setup([first, second, managed]);
  await duplicate.actions.removeTabBookmark(tab);
  assert.deepEqual(
    duplicate.rows().map(({ bookmark, title }) => bookmark?.id ?? title),
    ['Docs', 'Other docs'],
  );
  await duplicate.rows('Other docs')[0].run();
  assert.deepEqual(duplicate.calls, [['remove', second.id]]);
});
