import { sampleTabs } from './content.mjs';
import { findTabs, getTabHost, newTabAction, searchFilters } from './search.js';
import { defaultPreferences } from './preferences.js';
import { makeResultRow } from './palette-results.js';

const palette = document.querySelector('.palette');
const search = document.querySelector('#search');
const results = document.querySelector('#results');
const viewport = document.querySelector('#results-viewport');
const status = document.querySelector('#message');
const prefixButton = document.querySelector('#path');
const selectButton = document.querySelector('#batch-toggle');
const count = document.querySelector('#tab-count');
const batchFooter = document.querySelector('#batch-footer');
const batchCount = document.querySelector('#batch-count');
const batchActions = document.querySelector('#batch-actions');
const resultStatus = document.querySelector('#result-status');
const preview = new URLSearchParams(location.search).has('preview');
document.documentElement.classList.add('glass-overlay');
let tabs, current, previous, closed, nextId, scope, target, group, batch, checked, rows, selected;
const defaultStatus = '';
const action = (title, detail, run) => ({ title, detail, run, icon: '→' });
const matches = (row, query) => query.toLowerCase().split(/\s+/).every((word) => (row.title + ' ' + row.detail).toLowerCase().includes(word));
const announce = (message) => { status.textContent = message; status.hidden = !message; };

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
    title: tab.title, detail: getTabHost(tab), icon: tab.icon, tab,
    tag: tab.id === current ? 'Current' : tab.id === previous ? 'Prev' : '',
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
    const filters = searchFilters.filter(({ prefix }) => prefix.startsWith(query.toLowerCase())).map(({ prefix, scope: key, description }) => ({ ...action(prefix, description, () => { scope = key; search.value = ''; render(); }), filterSuggestion: true }));
    if (':prev'.startsWith(query.toLowerCase())) filters.push({ ...action(':prev', 'Switch to previous sample tab', () => { const tab = tabs.find(({ id }) => id === previous); if (tab) switchTab(tab); else announce('No previous sample tab.'); }), filterSuggestion: true });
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

const icons = {
  GH: ['#ede8ef', '<path d="M7 4v11m10-10v4a6 6 0 0 1-6 6H7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="4" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="4" r="2"/>'],
  JS: ['#81c995', '<path d="m12 2 9 5v10l-9 5-9-5V7Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="m9 9 3-2 3 2v6l-3 2-3-2Z"/>'],
  TS: ['#8ab4f8', '<rect x="1" y="1" width="22" height="22" rx="2"/><path d="M5 7h9v2h-3v9H9V9H5Zm11 3h4v2h-4v1h3l1 1v3l-1 1h-4v-2h3v-1h-3l-1-1v-3Z" fill="#1c1b1d"/>'],
  N: ['#fdd663', '<path d="M5 2h10l4 4v16H5Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 11h6m-6 4h6" stroke="currentColor" stroke-width="2"/>'],
  D: ['#c58af9', '<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="3"/><path d="m5 18 7-6 6 6Z"/>'],
  YT: ['#f28b82', '<rect x="1" y="5" width="22" height="14" rx="4"/><path d="m10 9 6 3-6 3Z" fill="#1c1b1d"/>'],
};

function sampleFavicon(tab) {
  if (!tab) return null;
  if (tab.icon === 'ST') return { url: new URL('../icons/spot-32.png', import.meta.url).href, tint: false };
  const [color, shape] = icons[tab.icon] || icons.N;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="' + color + '" fill="' + color + '">' + shape + '</svg>';
  return { url: 'data:image/svg+xml,' + encodeURIComponent(svg), tint: false };
}

function rowElement(row, index) {
  const colors = { Development: '#8ab4f8', Work: '#c58af9' };
  const groupTag = row.tab?.group ? { title: row.tab.group, color: colors[row.tab.group] } : undefined;
  return makeResultRow(
    { ...row, description: row.detail },
    index,
    row.tag,
    false,
    groupTag,
    batch && row.tab ? checked.has(row.tab.id) : undefined,
    sampleFavicon,
  );
}

function select(index, scroll = false) {
  selected = rows.length ? (index + rows.length) % rows.length : 0;
  [...results.children].forEach((node, i) => {
    node.classList.toggle('active', i === selected);
    if (!batch) node.setAttribute('aria-selected', String(i === selected));
  });
  if (rows.length) {
    search.setAttribute('aria-activedescendant', results.children[selected].id);
    if (scroll) results.children[selected].scrollIntoView({ block: 'nearest' });
  } else search.removeAttribute('aria-activedescendant');
}

function reportSize() {
  if (palette.hidden) return;
  const style = getComputedStyle(document.documentElement);
  const min = parseFloat(style.getPropertyValue('--palette-min-height'));
  const max = parseFloat(style.getPropertyValue('--palette-max-height'));
  const wanted = palette.offsetHeight - viewport.clientHeight + results.offsetHeight;
  const height = Math.round(Math.min(max, Math.max(min, wanted)));
  window.parent.postMessage({ type: 'spot-tab-demo-size', height }, location.origin);
}

function render(index = 0) {
  rows = getRows();
  results.replaceChildren(...rows.map(rowElement));
  if (!rows.length) announce('No matching results.');
  const label = target ? (target.length === 1 ? 'Actions' : target.length + ' selected') : group || (batch ? 'Select tabs' : scope ? ':' + scope : '');
  prefixButton.textContent = label;
  prefixButton.title = label;
  prefixButton.hidden = !label;
  prefixButton.classList.toggle('search-pill', Boolean(scope && !target && !group && !batch));
  search.placeholder = target || group || scope === 'act' ? 'Find an action…' : scope === 'gref' ? 'Find a group…' : batch || scope ? 'Find a tab…' : 'Find tabs or commands…';
  count.textContent = tabs.length + (tabs.length === 1 ? ' tab' : ' tabs');
  count.hidden = false;
  selectButton.textContent = batch ? 'Cancel' : target ? 'Back' : 'Select';
  selectButton.hidden = Boolean(group || (scope && scope !== 'tab' && !batch && !target));
  batchFooter.hidden = !batch;
  batchCount.textContent = checked.size + ' selected';
  batchActions.disabled = checked.size === 0;
  if (batch) results.setAttribute('aria-multiselectable', 'true');
  else results.removeAttribute('aria-multiselectable');
  resultStatus.textContent = rows.length + ' results';
  viewport.scrollTop = 0;
  select(index, true);
  reportSize();
}

function close() {
  window.parent.postMessage({ type: 'spot-tab-demo-close' }, location.origin);
}

function back() {
  if (target || group) { target = null; group = null; search.value = ''; render(); }
  else if (batch || scope) { batch = false; scope = ''; checked.clear(); search.value = ''; render(); }
  else close();
}

function batchAction() {
  if (batch && checked.size) { target = [...checked]; batch = false; search.value = ''; render(); }
  else if (!batch) { batch = true; scope = ''; search.value = ''; render(); }
  search.focus();
}

reset();
palette.inert = preview;
palette.hidden = false;
const observer = new ResizeObserver(reportSize);
observer.observe(results);
observer.observe(viewport);
reportSize();
window.addEventListener('message', (event) => {
  if (event.origin === location.origin && event.source === window.parent && event.data?.type === 'spot-tab-demo-measure') reportSize();
});
if (!preview) {
  search.focus();
  selectButton.addEventListener('click', () => {
    if (batch || target) back();
    else batchAction();
    search.focus();
  });
  batchActions.addEventListener('click', batchAction);
  search.addEventListener('input', () => {
    announce('');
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
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); close(); return; }
    if (event.key === 'Escape') { event.preventDefault(); back(); return; }
    if (event.target !== search) return;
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
}
