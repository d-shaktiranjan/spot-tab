import { defaultKeywords, webUrl } from './search.js';
import { connectPermission, getContainers, saveConnection } from './containers.js';

const byId = id => document.getElementById(id);
const fields = byId('keyword-fields');
const { keywords = defaultKeywords } = await chrome.storage.local.get('keywords');
const isBrave = await navigator.brave?.isBrave();

function appendKeyword(keyword = { key: '', url: '' }) {
  const row = document.createElement('div');
  row.className = 'keyword-row';
  const key = document.createElement('input');
  key.value = keyword.key;
  key.placeholder = 'Keyword';
  key.setAttribute('aria-label', 'Keyword');
  key.autocomplete = 'off';
  key.spellcheck = false;

  const url = document.createElement('input');
  url.value = keyword.url;
  url.placeholder = 'https://example.com/?q={query}';
  url.setAttribute('aria-label', 'Destination URL');
  url.autocomplete = 'off';
  url.spellcheck = false;

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'small-button remove';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `Remove ${keyword.key || 'keyword'}`);
  remove.addEventListener('click', () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    (next?.querySelector('input') || byId('add-keyword')).focus();
  });

  row.append(key, url, remove);
  fields.append(row);
  return key;
}

keywords.forEach(appendKeyword);
byId('add-keyword').addEventListener('click', () => appendKeyword().focus());
byId('change-shortcut').addEventListener('click', () => {
  chrome.tabs.create({ url: isBrave ? 'brave://extensions/shortcuts' : 'chrome://extensions/shortcuts' });
});
const commands = await chrome.commands.getAll();
if (!commands.find(item => item.name === 'open-spot-tab')?.shortcut) {
  byId('shortcut-status').textContent = 'No shortcut is assigned. Set one in your browser.';
}
if (isBrave && !chrome.extension.inIncognitoContext) {
  byId('container-settings').hidden = false;
  const status = byId('container-status');
  getContainers().then(items => {
    status.textContent = `Connected · ${items.length} containers`;
  }).catch(() => {});
  byId('connect-containers').addEventListener('submit', async event => {
    event.preventDefault();
    const code = byId('connection-code');
    try {
      if (!await connectPermission()) return;
      const items = await saveConnection(code.value);
      code.value = '';
      status.textContent = `Connected · ${items.length} containers`;
    } catch (error) {
      status.textContent = error.message;
    }
  });
}

byId('keyword-form').addEventListener('submit', async event => {
  event.preventDefault();
  const status = byId('settings-status');
  const updated = [];
  const names = new Set(['new']);

  for (const row of fields.children) {
    const [keyInput, urlInput] = row.querySelectorAll('input');
    const key = keyInput.value.trim().toLowerCase();
    const url = urlInput.value.trim();
    if (!key && !url) continue;
    if (!/^[a-z0-9-]+$/.test(key) || names.has(key)) {
      status.textContent = 'Use a unique keyword with letters, numbers, or hyphens. “new” is reserved.';
      keyInput.focus();
      return;
    }
    if (!webUrl(url, 'example')) {
      status.textContent = 'Enter a valid URL starting with https:// or http://.';
      urlInput.focus();
      return;
    }
    updated.push({ key, url });
    names.add(key);
  }

  const save = event.submitter;
  if (save) save.disabled = true;
  try {
    await chrome.storage.local.set({ keywords: updated });
    status.textContent = 'Keywords saved.';
  } catch {
    status.textContent = 'Could not save keywords. Try again.';
  } finally {
    if (save) save.disabled = false;
  }
});

