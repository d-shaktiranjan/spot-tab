import { defaultKeywords, findTabs, getTabHost, newTabAction } from './search.js';
import { createContainerTab, getContainers } from './containers.js';

const launch = await chrome.runtime.sendMessage({ type: 'palette-init' }).catch(() => null);
if (!launch) throw new Error('Open Spot Tab using the toolbar or keyboard shortcut.');

const byId = id => document.getElementById(id);
const search = byId('search');
const results = byId('results');
const path = byId('path');
const message = byId('message');
const privateWindow = chrome.extension.inIncognitoContext;
const { tabId: sourceTabId, windowId: sourceWindowId, overlay } = launch;

let tabs = [];
let groups = [];
let containers = [];
let containerStatus = '';
let keywords = defaultKeywords;
let isBrave = false;
let entries = [];
let selected = 0;
let busy = false;
let sizeRevision = 0;
const steps = [];

async function dismiss() {
  await chrome.runtime.sendMessage({ type: 'palette-close' }).catch(() => {});
  if (!overlay) window.close();
}

async function refresh() {
  const [windows, allTabs, allGroups] = await Promise.all([
    chrome.windows.getAll({ windowTypes: ['normal'] }), chrome.tabs.query({}), chrome.tabGroups.query({})
  ]);
  const visible = new Set(windows.filter(window => window.incognito === privateWindow).map(window => window.id));
  tabs = allTabs.filter(tab => visible.has(tab.windowId));
  groups = allGroups.filter(group => visible.has(group.windowId));
}

async function loadContainers() {
  try {
    containers = await getContainers();
    containerStatus = containers.length ? '' : 'No containers found in this Brave profile.';
  } catch (error) {
    containerStatus = error.message;
  }
}

function label(tab) {
  return tab.title || tab.url || 'Untitled tab';
}

function status(text = '') {
  message.textContent = text;
  message.hidden = !text;
  resize();
}

function resize() {
  if (!overlay) return;
  const height = 79 + entries.length * 42 + (message.hidden ? 0 : message.offsetHeight);
  chrome.runtime.sendMessage({ type: 'palette-size', height, revision: ++sizeRevision }).catch(() => {});
}

function groupTitle(group) {
  return group.title || 'Unnamed group';
}

function enterStep(title, placeholder, getRows, emptyText = 'No results') {
  steps.push({ title, placeholder, getRows, emptyText, previousQuery: search.value, previousSelection: selected });
  search.value = '';
  status();
  render();
  search.focus();
}

function back() {
  const previous = steps.pop();
  if (!previous) return dismiss();
  search.value = previous.previousQuery;
  status();
  render(previous.previousSelection);
  search.focus();
}

function command(title, description, run, details = {}) {
  return { title, description, run, ...details };
}

function filterRows(rows, query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(row => terms.every(term =>
    `${row.title} ${row.description || ''}`.toLowerCase().includes(term)
  ));
}

function tabRows(query, makeRow) {
  return findTabs(tabs, query, sourceTabId).map(tab => makeRow(tab));
}

function settingsRow() {
  return command('Spot Tab settings', 'Keyboard shortcut, keywords, and Brave Containers', async () => {
    await openDestination({ url: chrome.runtime.getURL('settings.html') });
  }, { icon: '›' });
}

function containerRows(filter, action = {}) {
  if (!containers.length) return [settingsRow()];
  return filterRows(containers.map(container =>
    command(container.name, 'Brave container', () => destinationChoices(action, container), { icon: '◉' })
  ), filter);
}

function destinationChoices(action, container) {
  const target = container?.name ?? 'Tab group';
  enterStep(target, 'Find a group…', query => {
    const rows = groups.map(group => command(groupTitle(group),
      group.windowId === sourceWindowId ? 'Group · This window' : 'Group · Another window',
      () => openDestination(action, group.id, container), { icon: '▤' }));
    if (container) {
      rows.unshift(command('Open without a group', `New tab in ${container.name}`,
        () => openDestination(action, undefined, container), { icon: '+' }));
    }
    return filterRows(rows, query);
  }, 'No matching groups');
}

function chooseContainer(action = {}) {
  enterStep('Container', 'Find a container…', query => containerRows(query, action),
    containerStatus || 'No matching containers');
  if (containerStatus) status(containerStatus);
}

function bulkCloseCommands() {
  return [
    command('Close other tabs', 'Keep the current tab and pinned tabs',
      () => closeFromCurrentTab(false), { destructive: true }),
    command('Close tabs to the right', 'From the current tab',
      () => closeFromCurrentTab(true), { destructive: true })
  ];
}

function currentRows(query) {
  const tabMatches = tabRows(query, tab => command(label(tab), getTabHost(tab),
    () => focusTab(tab.id), { tab }));
  const action = newTabAction(query, keywords);
  const create = command(action.title, action.description, () => openDestination(action), { action, icon: '+' });
  const commands = [
    command('Close tab', 'Choose a tab to close', () => chooseTab('Close tab', closeTab)),
    ...bulkCloseCommands(),
    command('Open new tab in group', '', () => destinationChoices({})),
    command('Add tab to group', '', () => chooseTab('Add tab to group', addToGroup, tab => !tab.pinned)),
    command('Remove tab from group', '', () => chooseTab('Remove tab from group', ungroup, tab => tab.groupId !== -1)),
    settingsRow()
  ];
  if (isBrave && !privateWindow) {
    const match = query.match(/^containers?(?:\s+(.*))?$/i);
    if (match) {
      if (containerStatus) status(containerStatus);
      return containerRows(match[1] || '');
    }
    commands.unshift(command('Open in Brave container', '', () => chooseContainer(), { icon: '◉' }));
  }
  const matchingCommands = query.trim() ? filterRows(commands, query) : [];
  return action.preferred || query.trim().toLowerCase() === 'new'
    ? [create, ...tabMatches, ...matchingCommands]
    : [...tabMatches, ...matchingCommands, create];
}

function chooseTab(title, run, eligible = () => true) {
  enterStep(title, 'Find a tab…', query => tabRows(query, tab => command(label(tab), getTabHost(tab),
    () => run(tab), { tab, disabled: !eligible(tab) })).filter(row => !row.disabled));
}

function tabActions(entry) {
  if (!entry?.tab && !entry?.action) return;
  if (entry.action) {
    const { action } = entry;
    enterStep('New tab', 'Find an action…', query => filterRows([
      command('Open new tab', '', () => openDestination(action)),
      command('Open in a group', '', () => destinationChoices(action)),
      ...(isBrave && !privateWindow ? [command('Open in Brave container', '', () => chooseContainer(action))] : [])
    ], query));
    return;
  }

  const { tab } = entry;
  enterStep(label(tab), 'Find an action…', query => filterRows([
    command('Switch to tab', '', () => focusTab(tab.id)),
    command('Close tab', '', () => closeTab(tab), { destructive: true }),
    ...bulkCloseCommands(),
    ...(tab.pinned ? [] : [command('Add tab to group', '', () => addToGroup(tab))]),
    ...(tab.groupId === -1 ? [] : [command('Remove tab from group', '', () => ungroup(tab))]),
    command('Open new tab in group', '', () => destinationChoices({})),
    ...(isBrave && !privateWindow && /^https?:\/\//.test(tab.url) ?
      [command('Open in Brave container', '', () => chooseContainer({ url: tab.url }))] : [])
  ], query));
}

async function refreshResults() {
  await refresh();
  if (steps.length) back();
  else render(selected);
}

async function focusTab(id) {
  const active = await chrome.tabs.update(id, { active: true });
  await chrome.windows.update(active.windowId, { focused: true });
  await dismiss();
}

async function closeTab(tab) {
  await chrome.tabs.remove(tab.id);
  await refreshResults();
}

async function closeFromCurrentTab(right) {
  const windowTabs = await chrome.tabs.query({ windowId: sourceWindowId });
  const anchor = windowTabs.find(tab => tab.id === sourceTabId);
  if (!anchor) throw new Error('The tab that opened Spot Tab moved or closed.');
  const ids = windowTabs.filter(item => item.id !== anchor.id && !item.pinned &&
    (!right || item.index > anchor.index)).map(item => item.id);
  if (ids.length) await chrome.tabs.remove(ids);
  await refreshResults();
  status(ids.length ? `Closed ${ids.length} ${ids.length === 1 ? 'tab' : 'tabs'}.` : 'No matching unpinned tabs.');
}

function addToGroup(tab) {
  enterStep('Add to group', 'Find a group…', query => filterRows([
    ...groups.filter(group => group.windowId === tab.windowId && group.id !== tab.groupId)
      .map(group => command(groupTitle(group), 'This window', () => assignGroup(tab, group.id), { icon: '▤' })),
    command('New group', '', () => assignGroup(tab), { icon: '+' })
  ], query));
}

async function assignGroup(tab, id) {
  const current = await chrome.tabs.get(tab.id);
  if (current.pinned || current.windowId !== tab.windowId) throw new Error('The selected tab moved or is pinned.');
  const destination = id === undefined ? { createProperties: { windowId: tab.windowId } } : { groupId: id };
  await chrome.tabs.group({ tabIds: tab.id, ...destination });
  await refreshResults();
}

async function ungroup(tab) {
  await chrome.tabs.ungroup(tab.id);
  await refreshResults();
}

async function openDestination(action, groupId, container) {
  const group = groupId === undefined ? undefined : await chrome.tabGroups.get(groupId);
  const source = await chrome.windows.get(sourceWindowId).catch(() => null);
  const windowId = group?.windowId ?? (source?.type === 'normal' ? source.id : undefined);
  let tab;
  try {
    if (container) {
      tab = await createContainerTab(container);
      if (windowId !== undefined && tab.windowId !== windowId) {
        tab = await chrome.tabs.move(tab.id, { windowId, index: -1 });
      }
    } else if (windowId !== undefined) {
      tab = await chrome.tabs.create({ windowId, active: false });
    } else {
      const created = await chrome.windows.create({ incognito: privateWindow });
      tab = created.tabs[0];
    }
    if (group) await chrome.tabs.group({ groupId, tabIds: tab.id });
    await chrome.tabs.update(tab.id, { active: true, url: action.url });
    if (action.query) await chrome.search.query({ tabId: tab.id, text: action.query });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
  await dismiss();
}

function makeIcon(entry) {
  const mark = document.createElement('span');
  mark.className = 'mark';
  mark.textContent = entry.icon || (entry.tab ? '▣' : '›');
  mark.setAttribute('aria-hidden', 'true');
  if (entry.tab?.favIconUrl && entry.tab.url) {
    const url = new URL(chrome.runtime.getURL('/_favicon/'));
    url.searchParams.set('pageUrl', entry.tab.url);
    url.searchParams.set('size', '32');
    const image = document.createElement('img');
    image.alt = '';
    image.src = url.href;
    image.addEventListener('error', () => image.remove());
    mark.append(image);
  }
  return mark;
}

function makeRow(entry, index) {
  const row = document.createElement('div');
  row.className = `result${entry.destructive ? ' destructive' : ''}`;
  row.id = `result-${index}`;
  row.dataset.index = index;
  row.setAttribute('role', 'option');
  const text = document.createElement('span');
  text.className = 'result-details';
  const title = document.createElement('span');
  title.className = 'result-title';
  title.textContent = entry.title;
  text.append(title);
  if (entry.description) {
    const detail = document.createElement('span');
    detail.className = 'result-subtitle';
    detail.textContent = entry.description;
    text.append(detail);
  }
  const hint = document.createElement('span');
  hint.className = 'result-hint';
  hint.textContent = '↵';
  hint.setAttribute('aria-hidden', 'true');
  row.append(makeIcon(entry), text);
  if (entry.tab?.id === sourceTabId) {
    const current = document.createElement('span');
    current.className = 'result-current';
    current.textContent = 'Current';
    row.append(current);
  }
  row.append(hint);
  return row;
}

function render(index = 0) {
  const step = steps.at(-1);
  const query = search.value;
  path.hidden = !step;
  path.textContent = step?.title ?? '';
  search.placeholder = step?.placeholder ?? 'Find tabs or commands…';
  entries = step ? step.getRows(query) : currentRows(query);
  results.replaceChildren(...entries.map(makeRow));
  results.scrollTop = 0;
  selected = 0;
  if (entries.length) select(Math.min(index, entries.length - 1));
  else search.removeAttribute('aria-activedescendant');
  if (!entries.length) status(step?.emptyText || 'No results');
  byId('result-status').textContent = `${entries.length} results`;
  resize();
}

function select(index) {
  if (!entries.length) return;
  results.children[selected]?.setAttribute('aria-selected', 'false');
  selected = (index + entries.length) % entries.length;
  const row = results.children[selected];
  row.setAttribute('aria-selected', 'true');
  search.setAttribute('aria-activedescendant', row.id);
  row.scrollIntoView({ block: 'nearest' });
}

async function activate(index) {
  if (busy || !entries[index]) return;
  busy = true;
  status();
  try {
    await entries[index].run();
  } catch (error) {
    status(error.message || 'Could not complete that action.');
  } finally {
    busy = false;
  }
}

search.addEventListener('input', () => {
  status();
  render();
});
search.addEventListener('keydown', event => {
  if (event.isComposing || busy) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (event.repeat) return;
    if (event.shiftKey) tabActions(entries[selected]);
    else activate(selected);
  } else if (event.key === 'Escape' || (event.key === 'Backspace' && !search.value && steps.length)) {
    event.preventDefault();
    back();
  }
});
results.addEventListener('mousedown', event => event.preventDefault());
results.addEventListener('click', event => {
  const row = event.target.closest('[data-index]');
  if (row) activate(Number(row.dataset.index));
});
results.addEventListener('contextmenu', event => {
  const row = event.target.closest('[data-index]');
  if (row && !busy) {
    event.preventDefault();
    select(Number(row.dataset.index));
    tabActions(entries[selected]);
  }
});

window.addEventListener('blur', () => window.setTimeout(() => {
  if (!document.hasFocus() && !busy) dismiss();
}, 140));
const stored = await chrome.storage.local.get('keywords');
keywords = stored.keywords ?? defaultKeywords;
isBrave = Boolean(await navigator.brave?.isBrave().catch(() => false));
if (isBrave && !privateWindow) loadContainers().then(() => {
  if (steps.at(-1)?.title === 'Container' || (!steps.length && /^containers?(?:\s|$)/i.test(search.value))) {
    status();
    render();
  }
});

document.querySelector('.palette').hidden = false;
search.focus();
try {
  await refresh();
  render();
} catch {
  status('Could not load open tabs.');
}
