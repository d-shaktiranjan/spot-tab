import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyCleanUrl } from '../src/js/clipboard.js';

const url = 'https://example.com/docs?tracking=1#section';
const cleanUrl = 'https://example.com/docs#section';

function mockClipboard(t, { blocked = false, fallbackWorks = true } = {}) {
  const calls = [];
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        async writeText(text) {
          if (blocked) throw new Error('Clipboard blocked');
          calls.push(['writeText', text]);
        },
      },
    },
  });
  let copy;
  globalThis.document = {
    addEventListener(type, listener) {
      assert.equal(type, 'copy');
      copy = listener;
    },
    removeEventListener(type, listener) {
      assert.equal(type, 'copy');
      assert.equal(listener, copy);
      copy = undefined;
    },
    execCommand(command) {
      assert.equal(command, 'copy');
      if (!fallbackWorks) return false;
      copy({
        clipboardData: { setData: (...args) => calls.push(['setData', ...args]) },
        preventDefault: () => calls.push(['preventDefault']),
      });
      return true;
    },
  };
  t.after(() => {
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    else delete globalThis.navigator;
    delete globalThis.document;
  });
  return { calls, hasCopyListener: () => Boolean(copy) };
}

test('copy clean URL strips the query and preserves the fragment', async (t) => {
  const { calls } = mockClipboard(t);
  await copyCleanUrl(url);
  assert.deepEqual(calls, [['writeText', cleanUrl]]);
});

test('clipboard fallback copies the same URL and removes its temporary listener', async (t) => {
  const { calls, hasCopyListener } = mockClipboard(t, { blocked: true });
  await copyCleanUrl(url);
  assert.deepEqual(calls, [['setData', 'text/plain', cleanUrl], ['preventDefault']]);
  assert.equal(hasCopyListener(), false);
});

test('failed clipboard fallback removes its listener before reporting the error', async (t) => {
  const { calls, hasCopyListener } = mockClipboard(t, { blocked: true, fallbackWorks: false });
  await assert.rejects(copyCleanUrl(url), /Could not copy the URL/);
  assert.deepEqual(calls, []);
  assert.equal(hasCopyListener(), false);
});
