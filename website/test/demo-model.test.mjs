import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DemoSession } from '../dist/demo/js/demo-model.mjs';
import { sampleTabs } from '../src/sample-tabs.mjs';

function setup() {
  let message = '';
  let closed = false;

  const session = new DemoSession({
    render(index = 0) {
      session.selected = index;
      if (!session.getRows().length) message = 'No matching results.';
    },
    announce(value) {
      message = value;
    },
    close() {
      closed = true;
    },
  });

  session.reset();
  return { session, message: () => message, closed: () => closed };
}

function choose(session, title) {
  const row = session.getRows().find((item) => item.title === title);
  assert.ok(row, 'Expected row: ' + title);
  row.run();
}

function command(session, title) {
  session.setQuery(':act ' + title);
  choose(session, title);
}

test('search, filter and switch to previous sample tabs', () => {
  const { session, message } = setup();

  assert.deepEqual(
    session.getRows().map(({ title }) => title),
    sampleTabs.map(({ title }) => title),
  );
  session.setQuery(':');
  choose(session, ':tab');
  session.setQuery('Node');
  assert.deepEqual(
    session.getRows().map(({ title }) => title),
    ['Node.js documentation'],
  );
  choose(session, 'Node.js documentation');

  assert.equal(session.current, 3);
  assert.equal(session.previous, 1);
  assert.equal(message(), 'Switched to Node.js documentation (sample tab).');

  session.setQuery(':prev');
  choose(session, ':prev');
  assert.equal(session.current, 1);
  assert.equal(session.previous, 3);
});

test('tab actions, reopen and reset preserve the sample state', () => {
  const { session } = setup();

  session.setQuery(':ref TypeScript');
  choose(session, 'TypeScript Handbook');
  choose(session, 'Close tab');
  assert.equal(session.tabs.length, 6);
  assert.equal(session.closed.at(-1).id, 4);

  command(session, 'Reopen closed tab');
  assert.equal(session.tabs.length, 7);
  assert.ok(session.tabs.some(({ id }) => id === 4));

  session.setQuery(':ref Node');
  choose(session, 'Node.js documentation');
  choose(session, 'Duplicate');
  assert.equal(session.tabs.length, 8);
  command(session, 'Close duplicate tabs');
  assert.equal(session.tabs.length, 7);

  command(session, 'Reset demo');
  assert.deepEqual(session.tabs, sampleTabs);
  assert.equal(session.current, sampleTabs[0].id);
});

test('batch selection persists while searching, then applies an action', () => {
  const { session } = setup();
  session.batchAction();

  session.setQuery('Node');
  choose(session, 'Node.js documentation');
  session.setQuery('TypeScript');
  choose(session, 'TypeScript Handbook');
  assert.deepEqual([...session.checked], [3, 4]);

  session.batchAction();
  assert.deepEqual(session.target, [3, 4]);
  choose(session, 'Close tabs');
  assert.equal(session.tabs.length, 5);
  assert.equal(session.batch, false);
  assert.deepEqual([...session.checked], []);
});

test('group actions use only members of the chosen group', () => {
  const { session } = setup();

  session.setQuery(':gref Development');
  choose(session, 'Development');
  choose(session, 'Select group tabs');
  assert.deepEqual([...session.checked], [2, 3, 4]);

  session.batchAction();
  choose(session, 'Remove from group');
  assert.ok(session.tabs.every(({ group }) => group !== 'Development'));

  session.setQuery(':gref Work');
  choose(session, 'Work');
  choose(session, 'Open new tab in group');
  assert.equal(session.tabs.length, 8);
  assert.equal(session.tabs.at(-1).group, 'Work');
});

test('back clears reference and filter state before closing the demo', () => {
  const { session, closed } = setup();

  session.setQuery(':ref Node');
  choose(session, 'Node.js documentation');
  session.back();
  assert.equal(session.target, null);
  assert.equal(session.scope, 'ref');

  session.clearContext();
  assert.equal(session.hasContext, false);
  assert.equal(closed(), false);
  session.back();
  assert.equal(closed(), true);
});
