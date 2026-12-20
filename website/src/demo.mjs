import { sampleTabs } from './content.mjs';
import { findTabs, getTabHost, newTabAction, searchFilters } from './search.js';
import { defaultPreferences } from './preferences.js';

const dialog = document.querySelector('#demo');
const search = document.querySelector('#demo-search');
const results = document.querySelector('#demo-results');
const status = document.querySelector('#demo-status');
const prefixButton = document.querySelector('#demo-prefix');
const selectButton = document.querySelector('#demo-select');
const count = document.querySelector('#demo-count');
let tabs, current, previous, closed, nextId, scope, target, group, batch, checked, rows, selected;
const defaultStatus = 'Type : for filters, or search by title or URL.';
const action = (title, detail, run) => ({ title, detail, run, icon: '→' });
const matches = (row, query) => query.toLowerCase().split(/\s+/).every((word) => (row.title + ' ' + row.detail).toLowerCase().includes(word));
const announce = (message) => { status.textContent = message; };

function reset() {
  tabs = structuredClone(sampleTabs);
  current = tabs[0].id;
  previous = tabs[1].id;
  closed = [];
  nextId = Math.max(...tabs.map(({ id }) => id)) + 1;
  main();
  announce(defaultStatus);
}

function main(message = defaultStatus) {
  scope = '';
  target = null;
  group = null;
  batch = false;
  checked = new Set();
  search.value = '';
  announce(message);
  render();
}

function switchTab(tab) {
  if (current !== tab.id) { previous = current; current = tab.id; }
  main('Switched to ' + tab.title + ' (sample tab).');
}

function closeTabs(ids) {
  const removing = new Set(ids);
  closed.push(...tabs.filter(({ id }) => removing.has(id)));
  tabs = tabs.filter(({ id }) => !removing.has(id));
  if (!tabs.some(({ id }) => id === current)) current = tabs[0]?.id;
  if (!tabs.some(({ id }) => id === previous)) previous = tabs.find(({ id }) => id !== current)?.id;
}

function tabActions(ids) {
  const selectedTabs = tabs.filter(({ id }) => ids.includes(id));
  const run = (label, operation) => () => { operation(); main(label); };
  return [
    action(ids.length === 1 ? 'Switch to tab' : 'Reload tabs', 'Sample action', run(ids.length === 1 ? 'Switched to ' + selectedTabs[0]?.title : 'Reloaded sample tabs.', () => { if (ids.length === 1 && selectedTabs[0]) { previous = current; current = ids[0]; } })),
    action(ids.length === 1 ? 'Close tab' : 'Close tabs', 'Remove selected sample tabs', run('Closed ' + ids.length + ' sample tab(s).', () => closeTabs(ids))),
    action('Duplicate', 'Create sample copies', run('Duplicated sample tabs.', () => tabs.push(...selectedTabs.map((tab) => ({ ...tab, id: nextId++ }))))),
    action('Pin tab', 'Pin selected sample tabs', run('Pinned sample tabs.', () => selectedTabs.forEach((tab) => { tab.pinned = true; tab.group = undefined; }))),
    action('Unpin tab', 'Unpin selected sample tabs', run('Unpinned sample tabs.', () => selectedTabs.forEach((tab) => { tab.pinned = false; }))),
    action('Mute / Unmute', 'Toggle sample audio state', run('Changed sample audio state.', () => selectedTabs.forEach((tab) => { tab.muted = !tab.muted; }))),
    action('Add to group', 'Move unpinned sample tabs to Work', run('Grouped sample tabs in Work.', () => selectedTabs.filter((tab) => !tab.pinned).forEach((tab) => { tab.group = 'Work'; }))),
    action('Remove from group', 'Keep tabs open', run('Removed sample tabs from groups.', () => selectedTabs.forEach((tab) => { tab.group = undefined; }))),
  ];
}

function groupActions(name) {
  const members = tabs.filter((tab) => tab.group === name);
  return [
    action('Select group tabs', 'Select all tabs in ' + name, () => { scope = ''; target = null; group = null; batch = true; checked = new Set(members.map(({ id }) => id)); search.value = ''; render(); }),
    action('Ungroup tabs', 'Keep sample tabs open', () => { members.forEach((tab) => { tab.group = undefined; }); main('Ungrouped ' + name + '.'); }),
    action('Delete group', 'Close sample group tabs', () => { closeTabs(members.map(({ id }) => id)); main('Deleted ' + name + '.'); }),
    action('Open new tab in group', 'Create a sample tab', () => { tabs.push({ id: nextId++, title: 'New tab', url: 'https://example.com', icon: 'N', group: name }); main('Opened a sample tab in ' + name + '.'); }),
  ];
}

function commands() {
  const active = tabs.find(({ id }) => id === current);
  return [
    ...(active ? tabActions([active.id]) : []),
    action('Reopen closed tab', 'Restore the most recently closed sample tab', () => {
      const tab = closed.pop();
      if (tab) tabs.push(tab);
      main(tab ? 'Reopened ' + tab.title + '.' : 'No closed sample tabs.');
    }),
    action('Open a new tab', 'Create a blank sample tab', () => {
      const tab = { id: nextId++, title: 'New tab', url: 'https://example.com', icon: 'N' };
      tabs.push(tab); switchTab(tab);
    }),
    action('Close duplicate tabs', 'Keep the first sample copy', () => {
      const seen = new Set();
      const ids = tabs.filter((tab) => { if (seen.has(tab.url) && !tab.pinned && tab.id !== current) return true; seen.add(tab.url); return false; }).map(({ id }) => id);
      closeTabs(ids); main('Closed ' + ids.length + ' duplicate sample tab(s).');
    }),
    action('Reset demo', 'Restore the original sample tabs', reset),
  ];
}

function tabRows(query) {
  return findTabs(tabs, query, previous).map((tab) => ({
    title: tab.title, detail: getTabHost(tab) + (tab.group ? ' · ' + tab.group : ''), icon: tab.icon, tab,
    tag: batch ? (checked.has(tab.id) ? 'Selected' : 'Select') : tab.id === current ? 'Current' : tab.id === previous ? 'Prev' : tab.pinned ? 'Pinned' : tab.muted ? 'Muted' : '',
    run: () => {
      if (batch) { checked.has(tab.id) ? checked.delete(tab.id) : checked.add(tab.id); render(selected); }
      else if (scope === 'ref') { target = [tab.id]; search.value = ''; render(); }
      else switchTab(tab);
    },
  }));
}

function getRows() {
  const query = search.value.trim();
  if (target) return tabActions(target).filter((row) => matches(row, query));
  if (group) return groupActions(group).filter((row) => matches(row, query));
  if (batch || scope === 'tab' || scope === 'ref') return tabRows(query);
  if (scope === 'act') return commands().filter((row) => matches(row, query));
  if (scope === 'gref') return [...new Set(tabs.map((tab) => tab.group).filter(Boolean))].filter((name) => name.toLowerCase().includes(query.toLowerCase())).map((name) => action(name, 'Sample tab group', () => { group = name; search.value = ''; render(); }));
  if (query.startsWith(':')) {
    const filters = searchFilters.filter(({ prefix }) => prefix.startsWith(query.toLowerCase())).map(({ prefix, scope: key, description }) => action(prefix, description, () => { scope = key; search.value = ''; render(); }));
    if (':prev'.startsWith(query.toLowerCase())) filters.push(action(':prev', 'Switch to previous sample tab', () => { const tab = tabs.find(({ id }) => id === previous); if (tab) switchTab(tab); else announce('No previous sample tab.'); }));
    return filters;
  }
  const matchesTabs = tabRows(query);
  const matchesCommands = query ? commands().filter((row) => matches(row, query)) : [];
  const launch = newTabAction(query, defaultPreferences.keywords);
  const launchRow = action(launch.title, launch.description, () => {
    const tab = { id: nextId++, title: launch.title, url: launch.url || 'https://example.com', icon: 'N' };
    tabs.push(tab); switchTab(tab);
  });
  return [...(launch.preferred ? [launchRow] : []), ...matchesTabs, ...matchesCommands, ...(query && !launch.preferred && launch.title !== 'Open a new tab' ? [launchRow] : [])];
}

function rowElement(row, index) {
  const element = document.createElement('div');
  element.className = 'demo-row';
  element.id = 'demo-row-' + index;
  element.dataset.index = index;
  element.setAttribute('role', 'option');
  const icon = document.createElement('span');
  icon.className = 'row-icon';
  icon.textContent = row.icon;
  icon.setAttribute('aria-hidden', 'true');
  const copy = document.createElement('span');
  copy.className = 'row-copy';
  for (const [className, value] of [['row-title', row.title], ['row-detail', row.detail]]) {
    const span = document.createElement('span'); span.className = className; span.textContent = value; copy.append(span);
  }
  element.append(icon, copy);
  if (row.tag) {
    const tag = document.createElement('span'); tag.className = 'row-tag'; tag.textContent = row.tag; element.append(tag);
  }
  return element;
}

function select(index, scroll = false) {
  selected = Math.max(0, Math.min(index, rows.length - 1));
  [...results.children].forEach((node, i) => { if (node.getAttribute('role') === 'option') node.setAttribute('aria-selected', String(i === selected)); });
  if (rows.length) {
    search.setAttribute('aria-activedescendant', 'demo-row-' + selected);
    if (scroll) results.children[selected].scrollIntoView({ block: 'nearest' });
  } else search.removeAttribute('aria-activedescendant');
}

function render(index = 0) {
  rows = getRows();
  results.replaceChildren(...rows.map(rowElement));
  if (!rows.length) {
    const empty = document.createElement('p'); empty.className = 'px-4 py-8 text-sm text-muted'; empty.textContent = 'No matching results.'; results.append(empty);
  }
  const label = target ? (target.length === 1 ? 'Actions' : target.length + ' selected') : group || (batch ? 'Select tabs' : scope ? ':' + scope : '');
  prefixButton.textContent = label;
  prefixButton.classList.toggle('hidden', !label);
  search.placeholder = target || group || scope === 'act' ? 'Find an action…' : scope === 'gref' ? 'Find a group…' : batch || scope ? 'Find a tab…' : 'Find tabs or commands…';
  count.textContent = tabs.length + (tabs.length === 1 ? ' tab' : ' tabs');
  selectButton.textContent = batch ? 'Actions (' + checked.size + ')' : 'Select';
  selectButton.disabled = batch && checked.size === 0;
  selectButton.classList.toggle('hidden', Boolean(target || group));
  select(index);
}

function back() {
  if (target || group) { target = null; group = null; search.value = ''; render(); }
  else if (batch || scope) { batch = false; scope = ''; checked.clear(); search.value = ''; render(); }
  else dialog.close();
}

function batchAction() {
  if (batch && checked.size) { target = [...checked]; batch = false; search.value = ''; render(); }
  else if (!batch) { batch = true; scope = ''; search.value = ''; render(); }
  search.focus();
}

function open() {
  if (dialog.open) return;
  main();
  dialog.showModal();
  search.focus();
}
reset();
document.querySelectorAll('[data-open-demo]').forEach((button) => button.addEventListener('click', open));
document.querySelector('#close-demo').addEventListener('click', () => dialog.close());
document.querySelector('#reset-demo').addEventListener('click', () => { reset(); search.focus(); });
prefixButton.addEventListener('click', () => { back(); search.focus(); });
selectButton.addEventListener('click', batchAction);
search.addEventListener('input', () => {
  if (!scope && !target && !batch && !group) {
    const prefix = search.value.match(/^\s*(:tab|:act|:ref|:gref)\s+/i);
    if (prefix) { scope = prefix[1].slice(1).toLowerCase(); search.value = search.value.slice(prefix[0].length); }
  }
  render();
});
results.addEventListener('mousedown', (event) => event.preventDefault());
results.addEventListener('click', (event) => {
  const row = event.target.closest('[data-index]');
  if (row) { rows[Number(row.dataset.index)]?.run(); search.focus(); }
});
results.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('[data-index]');
  const tab = row && rows[Number(row.dataset.index)]?.tab;
  if (tab) { event.preventDefault(); target = [tab.id]; search.value = ''; render(); search.focus(); }
});
dialog.addEventListener('cancel', (event) => { event.preventDefault(); back(); });
dialog.addEventListener('click', (event) => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); open(); return; }
  if (!dialog.open || event.target !== search) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (event.ctrlKey && ['n', 'p'].includes(event.key.toLowerCase()))) {
    event.preventDefault(); select(selected + (event.key === 'ArrowDown' || event.key.toLowerCase() === 'n' ? 1 : -1), true);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.shiftKey && batch) batchAction();
    else if (event.shiftKey && rows[selected]?.tab) { target = [rows[selected].tab.id]; search.value = ''; render(); }
    else if (event.altKey) { const tab = tabs.find(({ id }) => id === previous); if (tab) switchTab(tab); }
    else rows[selected]?.run();
  } else if (event.key === 'Backspace' && search.selectionEnd === 0 && (scope || target || batch || group)) {
    event.preventDefault();
    if (scope && !target && !batch && !group) { scope = ''; render(); } else back();
  }
});
