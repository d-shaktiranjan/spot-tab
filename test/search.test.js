import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPreferences } from '../src/js/preferences.js';
import { findTabs, getTabHost, newTabAction, parseSearch, webUrl } from '../src/js/search.js';

test('filters match whole words and preserve query case', () => {
  assert.deepEqual(parseSearch('  :GREF   My Group '), { scope: 'gref', query: 'My Group' });
  assert.deepEqual(parseSearch(':tablet'), { scope: null, query: ':tablet' });
});

test('host labels handle special and missing URLs', () => {
  assert.equal(getTabHost({ url: 'https://www.example.org/page' }), 'example.org');
  assert.equal(getTabHost({ url: 'file:///notes' }), 'Local file');
  assert.equal(getTabHost({ url: 'chrome-extension://abc/page' }), 'Extension');
  assert.equal(getTabHost({}), '');
});

const tabs = [
  { id: 1, title: 'Preview', url: 'https://example.org/docs' },
  { id: 2, title: 'Notes', url: 'https://example.org/docs' },
  { id: 3 },
];

test('all terms must match across title and URL', () => {
  assert.deepEqual(findTabs(tabs, '  NOTES   docs '), [tabs[1]]);
  assert.deepEqual(findTabs(tabs, ' '), tabs);
});

test('previous tab ranks before text matches and still respects other terms', () => {
  assert.deepEqual(findTabs(tabs, 'prev', 2), [tabs[1], tabs[0]]);
  assert.deepEqual(findTabs(tabs, 'previous notes', 1), []);
});

test('web URLs reject credentials, non-web schemes and malformed input', () => {
  for (const input of ['https://user@example.org', 'javascript:void(0)', 'https://']) {
    assert.equal(webUrl(input), null);
  }
});

test('keyword searches encode the query and a bare search keyword falls back to web search', () => {
  const keywords = [{ key: 's', url: 'https://example.org/?q={query}' }];
  const result = newTabAction('S a & b', keywords);
  assert.equal(result.url, 'https://example.org/?q=a%20%26%20b');
  assert.equal(result.preferred, true);
  assert.equal(newTabAction('s', keywords).query, 's');
});

test('a search keyword followed only by whitespace opens the site homepage', () => {
  for (const input of ['yt ', '  YT   ']) {
    assert.deepEqual(newTabAction(input, defaultPreferences.keywords), {
      title: 'Open website',
      description: 'youtube.com',
      url: 'https://www.youtube.com/',
      preferred: true,
    });
  }
  const keywords = [{ key: 'docs', url: 'https://example.org/guide' }];
  assert.equal(newTabAction('docs ', keywords).url, 'https://example.org/guide');
});

test('new tab actions distinguish domains, blank tabs and ordinary searches', () => {
  assert.equal(newTabAction('example.org/path', []).url, 'https://example.org/path');
  assert.equal(newTabAction(' NEW ', []).description, 'Blank tab');
  assert.equal(newTabAction('my notes', []).query, 'my notes');
});
