import { defaultPreferences } from './preferences.js';
import { findTabs, getTabHost, newTabAction } from './search.js';
import { canPairWith, splitId, splitPanes, supportsSplitView } from './split-view.js';

const launch = await chrome.runtime.sendMessage({ type: 'palette-init' }).catch(() => null);
if (!launch?.tabId) throw new Error('Open Spot Tab using the toolbar or keyboard shortcut.');

const byId = id => document.getElementById(id);
const search = byId('search');
const results = byId('results');
const path = byId('path');
const message = byId('message');
const privateWindow = chrome.extension.inIncognitoContext;
const { tabId: sourceTabId, windowId: sourceWindowId, overlay } = launch;
const paletteUrl = chrome.runtime.getURL('palette.html');
const zoomLevels = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
// The tabGroups API exposes color names. The browser renders the selected color in its own theme.
const groupColors = {
  grey: '#dadce0',
  blue: '#8ab4f8',
  red: '#f28b82',
  yellow: '#fdd663',
  green: '#81c995',
  pink: '#ff8bcb',
  purple: '#c58af9',
  cyan: '#78d9ec',
  orange: '#fcad70'
};
document.documentElement.classList.toggle('glass-overlay', overlay);
document.body.classList.toggle('toolbar-popup', !overlay);

let tabs = [];
let groups = [];
let keywords = defaultPreferences.keywords;
let isBrave = false;
let entries = [];
let selected = 0;
let busy = false;
let sizeRevision = 0;
const steps = [];

// The overlay frame gains focus after the page focuses it, so pass that focus to the search field.
window.addEventListener('focus', () => {
  if (document.activeElement !== search) search.focus();
});

async function dismiss() {
  if (!overlay) {
    window.close();
    return;
  }
  await chrome.runtime.sendMessage({ type: 'palette-close' }).catch(() => {});
}

async function refresh() {
  const [windows, allTabs, allGroups] = await Promise.all([
    chrome.windows.getAll({ windowTypes: ['normal'] }), chrome.tabs.query({}), chrome.tabGroups.query({})
  ]);
  const visible = new Set(windows.filter(window => window.incognito === privateWindow).map(window => window.id));
  tabs = allTabs.filter(tab => visible.has(tab.windowId) && !isPaletteTab(tab));
  groups = allGroups.filter(group => visible.has(group.windowId));
}

function isPaletteTab(tab) {
  return (tab.pendingUrl || tab.url)?.startsWith(paletteUrl + '?');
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
  const height = 68 + entries.length * 36 + (message.hidden ? 0 : message.offsetHeight);
  if (overlay) {
    chrome.runtime.sendMessage({ type: 'palette-size', height, revision: ++sizeRevision }).catch(() => {});
  } else {
    document.body.style.setProperty('--palette-height', `${Math.max(110, Math.min(404, height))}px`);
  }
}

function groupTitle(group) {
  return group.title || 'Unnamed group';
}

function enterStep(title, placeholder, getRows, { emptyText = 'No results', initialQuery = '' } = {}) {
  steps.push({ title, placeholder, getRows, emptyText, previousQuery: search.value, previousSelection: selected });
  search.value = initialQuery;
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
  return command('Spot Tab settings', 'Keyboard shortcut and launch keywords', async () => {
    await openDestination({ url: chrome.runtime.getURL('settings.html') });
  }, { icon: '›' });
}

function destinationChoices(action) {
  enterStep('Tab group', 'Find a group…', query => {
    const rows = groups.map(group => command(groupTitle(group),
      group.windowId === sourceWindowId ? 'Group · This window' : 'Group · Another window',
      () => openDestination(action, group.id), { icon: '▤' }));
    return filterRows(rows, query);
  }, { emptyText: 'No matching groups' });
}

function currentTabCommands() {
  const current = tabs.find(tab => tab.id === sourceTabId);
  const grouped = current && current.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE;
  const noGroup = 'Current tab is not in a group';
  const muted = Boolean(current?.mutedInfo?.muted);
  const isWebsite = /^https?:\/\//i.test(current?.url ?? '');
  const canPrint = isWebsite || current?.url?.startsWith('file://');
  return [
    ...splitCommands(current),
    command('Close current tab', 'Close the tab that opened Spot Tab', closeCurrentTab, { destructive: true }),
    command('Close other tabs', 'Keep the current tab and pinned tabs',
      () => closeFromCurrentTab(false), { destructive: true }),
    command('Close tabs to the right', 'From the current tab',
      () => closeFromCurrentTab(true), { destructive: true }),
    command('Move tab left', 'Current tab', () => moveCurrentTab(-1), { icon: '←' }),
    command('Move tab right', 'Current tab', () => moveCurrentTab(1), { icon: '→' }),
    command('Move tab to leftmost position', 'Current tab', () => moveCurrentTab(-1, true), { icon: '⇤' }),
    command('Move tab to rightmost position', 'Current tab', () => moveCurrentTab(1, true), { icon: '⇥' }),
    command('Print', canPrint ? 'Current page' : 'Available on webpages',
      () => completeBrowserAction({ type: 'palette-print' }), { disabled: !canPrint }),
    command('Zoom in', 'Current tab', () => changeZoom(1)),
    command('Zoom out', 'Current tab', () => changeZoom(-1)),
    command('Reset zoom', 'Current tab', () => changeZoom(0)),
    command('Hard reload', isWebsite ? 'Clear site cache and reload' : 'Available on websites',
      () => completeBrowserAction({ type: 'palette-hard-reload' }), { disabled: !isWebsite }),
    command('Duplicate', 'Open a copy in a new tab', () => dismissAfter(chrome.tabs.duplicate(sourceTabId))),
    command(muted ? 'Unmute' : 'Mute', 'Current tab',
      () => dismissAfter(chrome.tabs.update(sourceTabId, { muted: !muted }))),
    command('Add tab to group', current?.pinned ? 'Current tab is pinned' : 'Current tab',
      chooseGroupForCurrentTab, { disabled: !current || current.pinned }),
    command('Rename group', grouped ? 'Current tab’s group' : noGroup,
      renameCurrentGroup, { disabled: !grouped }),
    command('Change group color', grouped ? 'Current tab’s group' : noGroup,
      chooseCurrentGroupColor, { disabled: !grouped }),
    command('Fold group', grouped ? 'Collapse the current tab’s group' : noGroup,
      foldCurrentGroup, { disabled: !grouped }),
    command('Ungroup tabs', grouped ? 'Keep every tab in the group open' : noGroup,
      ungroupCurrentGroup, { disabled: !grouped }),
    command('Delete group', grouped ? 'Close every tab in the group' : noGroup,
      deleteCurrentGroup, { disabled: !grouped, destructive: true }),
    command('Remove tab from group', grouped ? 'Current tab' : noGroup,
      ungroupCurrentTab, { disabled: !grouped })
  ];
}

function splitCommands(current) {
  if (!current || !supportsSplitView()) return [];
  const expectedSplitId = splitId(current);
  if (expectedSplitId === -1) {
    return [command('Split', 'Pair the current tab', () => chooseSplitTab(current, 'split'))];
  }
  const [left, right] = splitPanes(current, tabs);
  const commands = [
    command('Replace', 'Replace the current split tab', () => chooseSplitTab(current, 'replace')),
    command('Swap', 'Reverse the split panes', () => runSplitAction('swap', expectedSplitId)),
    command('Unsplit', 'Keep both tabs open', () => runSplitAction('unsplit', expectedSplitId))
  ];
  if (left && right) {
    commands.push(
      command('Close left', `Split · ${label(left)}`,
        () => runSplitAction('close-left', expectedSplitId, left.id), { destructive: true }),
      command('Close right', `Split · ${label(right)}`,
        () => runSplitAction('close-right', expectedSplitId, right.id), { destructive: true })
    );
  }
  return commands;
}

function chooseSplitTab(current, operation) {
  const expectedSplitId = splitId(current);
  enterStep(operation === 'split' ? 'Split' : 'Replace current tab', 'Find a tab…', query => {
    const rows = tabRows(query, tab => command(label(tab), getTabHost(tab),
      () => runSplitAction(operation, expectedSplitId, tab.id), { tab }))
      .filter(row => canPairWith(current, row.tab));
    if (operation === 'split') {
      rows.push(...filterRows([
        command('New tab', 'Open beside the current tab', () => runSplitAction(operation, expectedSplitId), { icon: '+' })
      ], query));
    }
    return rows;
  }, { emptyText: 'No matching tabs in the same group and pinned section' });
}

function runSplitAction(operation, expectedSplitId, otherTabId) {
  return completeBrowserAction({ type: 'palette-split-view', operation, expectedSplitId, otherTabId });
}

function currentRows(query) {
  const tabMatches = tabRows(query, tab => command(label(tab), getTabHost(tab),
    () => focusTab(tab.id), { tab }));
  const action = newTabAction(query, keywords);
  const create = command(action.title, action.description, () => openDestination(action), { action, icon: '+' });
  const commands = [
    ...currentTabCommands(),
    command('History', 'Open browser history', () => openDestination({ url: 'chrome://history/' })),
    command('Downloads', 'Open browser downloads', () => openDestination({ url: 'chrome://downloads/' })),
    command('New window', 'Open a browser window',
      () => dismissAfter(chrome.windows.create({ incognito: privateWindow }))),
    command('Open new tab in group', '', () => destinationChoices({})),
    settingsRow(),
    command('About Spot Tab', 'Help, shortcuts, and docs',
      () => openDestination({ url: chrome.runtime.getURL('about.html') }), { icon: 'ⓘ' })
  ];
  const matchingCommands = query.trim() ? filterRows(commands, query) : [];
  return action.preferred || query.trim().toLowerCase() === 'new'
    ? [create, ...tabMatches, ...matchingCommands]
    : [...tabMatches, ...matchingCommands, create];
}

function tabActions(entry) {
  if (!entry?.tab && !entry?.action) return;
  if (entry.action) {
    const { action } = entry;
    enterStep('New tab', 'Find an action…', query => filterRows([
      command('Open new tab', '', () => openDestination(action)),
      command('Open in a group', '', () => destinationChoices(action))
    ], query));
    return;
  }

  const { tab } = entry;
  enterStep(label(tab), 'Find an action…', query => filterRows([
    command('Switch to tab', '', () => focusTab(tab.id)),
    ...(tab.id === sourceTabId ? currentTabCommands() : []),
    command('Open new tab in group', '', () => destinationChoices({}))
  ], query));
}

async function completeBrowserAction(message) {
  const result = await chrome.runtime.sendMessage({ ...message, sourceTabId, windowId: sourceWindowId });
  if (!result?.ok) throw new Error(result?.error || 'Could not complete that action.');
  await dismiss();
}

async function dismissAfter(operation) {
  await operation;
  await dismiss();
}

async function changeZoom(direction) {
  let factor = 0;
  if (direction !== 0) {
    const current = await chrome.tabs.getZoom(sourceTabId);
    const tolerance = 0.001;
    factor = direction > 0
      ? zoomLevels.find(level => level > current + tolerance)
      : zoomLevels.findLast(level => level < current - tolerance);
    if (factor === undefined) {
      status('The current tab is already at the zoom limit.');
      return;
    }
  }
  await chrome.tabs.setZoomSettings(sourceTabId, { mode: 'automatic', scope: 'per-tab' });
  await dismissAfter(chrome.tabs.setZoom(sourceTabId, factor));
}

function focusTab(tabId) {
  return completeBrowserAction({ type: 'palette-switch-tab', tabId });
}

async function closeCurrentTab() {
  await chrome.tabs.remove(sourceTabId);
  await dismiss();
}

async function closeFromCurrentTab(right) {
  const windowTabs = await chrome.tabs.query({ windowId: sourceWindowId });
  const anchor = windowTabs.find(tab => tab.id === sourceTabId);
  if (!anchor) throw new Error('The tab that opened Spot Tab moved or closed.');
  const ids = windowTabs.filter(item => item.id !== anchor.id && !item.pinned && !isPaletteTab(item) &&
    (!right || item.index > anchor.index)).map(item => item.id);
  if (ids.length) await chrome.tabs.remove(ids);
  await dismiss();
}

async function moveCurrentTab(direction, toEdge = false) {
  const windowTabs = await chrome.tabs.query({ windowId: sourceWindowId });
  const current = windowTabs.find(tab => tab.id === sourceTabId);
  if (!current) throw new Error('The tab that opened Spot Tab moved or closed.');

  const ungrouped = chrome.tabGroups.TAB_GROUP_ID_NONE;
  const grouped = current.groupId !== ungrouped;
  const positions = windowTabs.filter(tab => tab.pinned === current.pinned &&
    (!grouped || tab.groupId === current.groupId)).sort((a, b) => a.index - b.index);
  const currentPosition = positions.indexOf(current);
  const edge = direction < 0 ? 0 : positions.length - 1;
  let targetPosition = toEdge ? edge : currentPosition + direction;

  const neighborGroup = positions[targetPosition]?.groupId;
  if (!toEdge && !grouped && neighborGroup !== undefined && neighborGroup !== ungrouped) {
    // Use the far edge of the neighboring group to keep the moving tab outside it.
    while (positions[targetPosition + direction]?.groupId === neighborGroup) {
      targetPosition += direction;
    }
  }

  const target = positions[targetPosition];
  if (!target || target === current) {
    status('The current tab is already at that edge.');
    return;
  }
  await chrome.tabs.move(sourceTabId, { index: target.index });
  await dismiss();
}

function chooseGroupForCurrentTab() {
  enterStep('Add current tab to group', 'Find a group…', query => {
    const current = tabs.find(tab => tab.id === sourceTabId);
    if (!current || current.pinned) return [];
    const rows = groups.filter(group => group.windowId === sourceWindowId && group.id !== current.groupId)
      .map(group => command(groupTitle(group), 'This window', () => groupCurrentTab(group.id), { icon: '▤' }));
    rows.push(command('New group', 'Name a group for the current tab', nameNewGroup, { icon: '+' }));
    return filterRows(rows, query);
  }, { emptyText: 'No matching groups for the current tab' });
}

async function groupCurrentTab(groupId) {
  const current = await chrome.tabs.get(sourceTabId);
  if (current.pinned || current.windowId !== sourceWindowId) throw new Error('The current tab moved or is pinned.');
  if ((await chrome.tabGroups.get(groupId)).windowId !== sourceWindowId) {
    throw new Error('The selected group moved to another window.');
  }
  await chrome.tabs.group({ tabIds: sourceTabId, groupId });
  await dismiss();
}

function nameNewGroup() {
  let newGroupId;
  enterStep('New group', 'Enter a group name…', query => {
    const title = query.trim();
    return [command('Create group', title || 'Enter a group name', async () => {
      const current = await chrome.tabs.get(sourceTabId);
      if (current.pinned || current.windowId !== sourceWindowId) throw new Error('The current tab moved or is pinned.');
      // If saving the name fails, retry it on the group this step already created.
      if (newGroupId === undefined || current.groupId !== newGroupId) {
        newGroupId = await chrome.tabs.group({ tabIds: sourceTabId, createProperties: { windowId: sourceWindowId } });
      }
      await chrome.tabGroups.update(newGroupId, { title });
      await dismiss();
    }, { disabled: !title, icon: '+' })];
  });
}

async function getCurrentGroup() {
  const current = await chrome.tabs.get(sourceTabId);
  if (current.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) throw new Error('The current tab is not in a group.');
  return chrome.tabGroups.get(current.groupId);
}

async function updateCurrentGroup(groupId, changes) {
  const current = await chrome.tabs.get(sourceTabId);
  if (current.groupId !== groupId) throw new Error('The current tab changed groups.');
  await chrome.tabGroups.update(groupId, changes);
  await dismiss();
}

async function renameCurrentGroup() {
  const group = await getCurrentGroup();
  enterStep('Rename group', 'Enter a group name…', query => {
    const title = query.trim();
    return [command('Save group name', title || 'Clear the group name',
      () => updateCurrentGroup(group.id, { title }))];
  }, { initialQuery: group.title ?? '' });
  search.select();
}

async function chooseCurrentGroupColor() {
  const group = await getCurrentGroup();
  const colors = Object.keys(groupColors)
    .sort((a, b) => Number(b === group.color) - Number(a === group.color));
  enterStep('Group color', 'Find a color…', query => filterRows(colors.map(color =>
    command(color[0].toUpperCase() + color.slice(1), color === group.color ? 'Current color' : '',
      () => updateCurrentGroup(group.id, { color }), { swatch: groupColors[color] })
  ), query), { emptyText: 'No matching colors' });
}

async function foldCurrentGroup() {
  const group = await getCurrentGroup();
  await updateCurrentGroup(group.id, { collapsed: true });
}

async function currentGroupTabIds() {
  const group = await getCurrentGroup();
  const members = await chrome.tabs.query({ groupId: group.id, windowId: group.windowId });
  const ids = members.map(tab => tab.id);
  if (!ids.includes(sourceTabId)) throw new Error('The current tab changed groups.');
  return ids;
}

async function ungroupCurrentGroup() {
  await chrome.tabs.ungroup(await currentGroupTabIds());
  await dismiss();
}

async function deleteCurrentGroup() {
  await chrome.tabs.remove(await currentGroupTabIds());
  await dismiss();
}

async function ungroupCurrentTab() {
  const current = await chrome.tabs.get(sourceTabId);
  if (current.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) {
    tabs = tabs.map(tab => tab.id === current.id ? current : tab);
    render(selected);
    return;
  }
  await chrome.tabs.ungroup(current.id);
  await dismiss();
}

function openDestination(action, groupId) {
  return completeBrowserAction({ type: 'palette-open-tab', action, groupId });
}

function faviconFor(tab) {
  const pageUrl = tab?.url;
  if (!pageUrl) return null;

  // Chromium exposes WebUI favicons here even when tabs.Tab.favIconUrl is empty.
  const browserPage = /^(chrome|brave):\/\//i.test(pageUrl);
  if (!tab.favIconUrl && !browserPage) return null;
  if (isBrave && !tab.favIconUrl && /^(chrome|brave):\/\/newtab\/?(?:[?#]|$)/i.test(pageUrl)) {
    return { url: chrome.runtime.getURL('icons/brave-new-tab.png'), tint: false };
  }
  const url = new URL(chrome.runtime.getURL('/_favicon/'));
  url.searchParams.set('pageUrl', pageUrl);
  url.searchParams.set('size', '32');
  return { url: url.href, tint: browserPage && !tab.favIconUrl };
}

function makeIcon(entry) {
  const mark = document.createElement('span');
  mark.className = 'mark';
  mark.textContent = entry.icon || (entry.tab ? '▣' : '›');
  mark.setAttribute('aria-hidden', 'true');
  if (entry.swatch) {
    mark.classList.add('has-icon');
    const swatch = document.createElement('span');
    swatch.className = 'group-color-swatch';
    swatch.style.backgroundColor = entry.swatch;
    mark.replaceChildren(swatch);
  }
  const favicon = faviconFor(entry.tab);
  if (favicon) {
    const image = document.createElement('img');
    image.alt = '';
    image.hidden = true;
    if (favicon.tint) image.className = 'browser-favicon';
    image.addEventListener('load', () => {
      mark.replaceChildren(image);
      mark.classList.add('has-icon');
      image.hidden = false;
    }, { once: true });
    image.addEventListener('error', () => image.remove(), { once: true });
    mark.append(image);
    image.src = favicon.url;
  }
  return mark;
}

function makeRow(entry, index) {
  const row = document.createElement('div');
  row.className = `result${entry.destructive ? ' destructive' : ''}`;
  row.id = `result-${index}`;
  row.dataset.index = index;
  row.setAttribute('role', 'option');
  if (entry.disabled) row.setAttribute('aria-disabled', 'true');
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
  const entry = entries[index];
  if (busy || !entry || entry.disabled) return;
  busy = true;
  status();
  try {
    await entry.run();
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
document.addEventListener('keydown', event => {
  if (event.isComposing || busy) return;
  if (event.key === 'Tab') {
    event.preventDefault();
    search.focus();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && ['n', 'p'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    select(selected + (event.key.toLowerCase() === 'n' ? 1 : -1));
  } else if (event.key === 'Enter' || event.code === 'NumpadEnter') {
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

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (tabId !== sourceTabId || !['groupId', 'pinned', 'mutedInfo', 'url', 'splitViewId'].some(key => key in change)) return;
  tabs = tabs.map(item => item.id === tabId ? tab : item);
  if (!busy) render(selected);
});

window.addEventListener('blur', () => window.setTimeout(() => {
  if (!document.hasFocus() && !busy) dismiss();
}, 140));
const preferences = await chrome.storage.local.get(defaultPreferences);
keywords = preferences.keywords ?? defaultPreferences.keywords;
isBrave = Boolean(await navigator.brave?.isBrave().catch(() => false));

try {
  await refresh();
  if (preferences.showTabCount) {
    const count = byId('tab-count');
    count.textContent = `${tabs.length.toLocaleString()} ${tabs.length === 1 ? 'tab' : 'tabs'}`;
    count.hidden = false;
    search.setAttribute('aria-describedby', count.id);
  }
  render();
} catch {
  status('Could not load open tabs.');
}
document.querySelector('.palette').hidden = false;
search.focus();
resize();
