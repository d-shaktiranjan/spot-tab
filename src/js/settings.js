import { defaultPreferences } from './preferences.js';
import { webUrl } from './search.js';

const byId = (id) => document.getElementById(id);
const fields = byId('keyword-fields');
const preferences = await chrome.storage.local.get(defaultPreferences);
const isBrave = await navigator.brave?.isBrave();

function bindCheckbox(key, checkboxId, statusId, errorMessage) {
  const checkbox = byId(checkboxId);
  const status = byId(statusId);
  checkbox.checked = preferences[key];
  checkbox.disabled = false;
  checkbox.addEventListener('change', async () => {
    const checked = checkbox.checked;
    checkbox.disabled = true;
    status.hidden = true;
    try {
      await chrome.storage.local.set({ [key]: checked });
    } catch {
      checkbox.checked = !checked;
      status.textContent = errorMessage;
      status.hidden = false;
    } finally {
      checkbox.disabled = false;
    }
  });
}

bindCheckbox(
  'alwaysTopRight',
  'always-top-right',
  'launcher-position-status',
  'Could not save the launcher position. Try again.',
);
bindCheckbox(
  'blurBackground',
  'blur-background',
  'blur-background-status',
  'Could not save the background blur setting. Try again.',
);
bindCheckbox(
  'showTabCount',
  'show-tab-count',
  'tab-count-status',
  'Could not save the tab count setting. Try again.',
);
bindCheckbox(
  'showGroupTag',
  'show-group-tag',
  'group-tag-status',
  'Could not save the group tag setting. Try again.',
);
bindCheckbox(
  'enableBatchActions',
  'enable-batch-actions',
  'batch-actions-status',
  'Could not save the batch actions setting. Try again.',
);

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

preferences.keywords.forEach(appendKeyword);
byId('add-keyword').addEventListener('click', () => appendKeyword().focus());
byId('change-shortcut').addEventListener('click', () => {
  chrome.tabs.create({
    url: isBrave ? 'brave://extensions/shortcuts' : 'chrome://extensions/shortcuts',
  });
});
const commands = await chrome.commands.getAll();
if (!commands.find((item) => item.name === 'open-spot-tab')?.shortcut) {
  byId('shortcut-status').textContent = 'No shortcut is assigned. Set one in your browser.';
}

byId('keyword-form').addEventListener('submit', async (event) => {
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
      status.textContent =
        'Use a unique keyword with letters, numbers, or hyphens. “new” is reserved.';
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
