import { createGroupActions } from './palette-groups.js';
import { createTabCommands } from './palette-tab-commands.js';
import { bookmarkDescription, createBookmarkActions } from './palette-bookmarks.js';
import {
  command,
  filterRows,
  filterPlaceholder,
  findPreviousTab,
  groupColors,
  groupTitle,
  label,
  launchHost,
  visibleTabSnapshot,
} from './palette-data.js';
import { makeResultRow } from './palette-results.js';
import { defaultPreferences } from './preferences.js';
import { findTabs, getTabHost, newTabAction, parseSearch, searchFilters } from './search.js';
import { parseShortcut, matchesShortcut } from './shortcuts.js';
import { batchTabActions, changeTabZoom, moveTab, reopenClosedTab } from './tab-actions.js';

const launch = await chrome.runtime.sendMessage({ type: 'palette-init' }).catch(() => null);
if (!launch?.tabId) throw new Error('Open Spot Tab using the toolbar or keyboard shortcut.');

const byId = (id) => document.getElementById(id);
const search = byId('search');
const mainPlaceholder = search.placeholder;
const results = byId('results');
const resultsViewport = byId('results-viewport');
const path = byId('path');
const message = byId('message');
const batchToggle = byId('batch-toggle');
const batchFooter = byId('batch-footer');
const batchCount = byId('batch-count');
const batchActions = byId('batch-actions');
const palette = document.querySelector('.palette');
const privateWindow = chrome.extension.inIncognitoContext;
const { tabId: sourceTabId, windowId: sourceWindowId, overlay, recentTabIds } = launch;
document.documentElement.classList.toggle('glass-overlay', overlay);
document.body.classList.toggle('toolbar-popup', !overlay);

let toolbarShortcut;
if (!overlay) {
  // Chromium can deliver the shortcut to either the focused popup or the service worker.
  chrome.commands
    .getAll()
    .then((commands) => {
      toolbarShortcut = parseShortcut(
        commands.find(({ name }) => name === 'open-spot-tab')?.shortcut,
      );
    })
    .catch(() => {});
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message.type !== 'dismiss-toolbar-popup' || message.windowId !== sourceWindowId) return;
    respond(true);
    setTimeout(dismiss, 0);
  });
}

let tabs = [];
let previousTab;
let groups = [];
let visibleWindows = new Set();
let activePrefix = '';
let keywords = defaultPreferences.keywords;
let isBrave = false;
let entries = [];
let selected = 0;
let busy = false;
let sizeRevision = 0;
let reportedHeight = 0;
const steps = [];
const checkedTabs = new Set();

const { addBookmark, showBookmarks, removeTabBookmark, removeBookmark } = createBookmarkActions({
  enterStep,
  status,
  dismissAfter,
  openDestination,
});

const {
  chooseGroupForTab,
  chooseGroupForTabs,
  renameTabGroup,
  chooseTabGroupColor,
  foldTabGroup,
  ungroupTabGroup,
  deleteTabGroup,
  ungroupTab,
  groupCommands,
} = createGroupActions({
  sourceTabId,
  getTabs: () => tabs,
  getGroups: () => groups,
  enterStep,
  dismiss,
  openDestination,
  selectInput: () => search.select(),
  updateCachedTab: (tab) => {
    tabs = tabs.map((item) => (item.id === tab.id ? tab : item));
    render(selected);
  },
});

const tabCommands = createTabCommands({
  getTabs: () => tabs,
  sourceTabId,
  tabRows,
  enterStep,
  completeBrowserAction,
  dismissAfter,
  addBookmark,
  removeTabBookmark,
  moveSelectedTab,
  runPageAction,
  changeZoom,
  chooseGroupForTab,
  renameTabGroup,
  chooseTabGroupColor,
  foldTabGroup,
  ungroupTabGroup,
  deleteTabGroup,
  ungroupTab,
});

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
    chrome.windows.getAll({ windowTypes: ['normal'] }),
    chrome.tabs.query({}),
    chrome.tabGroups.query({}),
  ]);
  ({ visibleWindows, tabs, groups } = visibleTabSnapshot(
    windows,
    allTabs,
    allGroups,
    privateWindow,
    sourceWindowId,
  ));
}

function status(text = '') {
  message.textContent = text;
  message.hidden = !text;
}

// The toolbar popup sizes itself to the palette. The overlay frame cannot, so the palette
// reports the height it wants: the frame sets the palette's height, which is why this adds
// up its fixed parts and every row rather than reading its current size.
function reportSize() {
  // Nothing is laid out yet, and the first size is what shows the panel.
  if (palette.hidden) return;
  const style = getComputedStyle(document.documentElement);
  const min = parseFloat(style.getPropertyValue('--palette-min-height'));
  const max = parseFloat(style.getPropertyValue('--palette-max-height'));
  const wanted = palette.offsetHeight - resultsViewport.clientHeight + results.offsetHeight;
  const height = Math.round(Math.min(max, Math.max(min, wanted)));
  if (height === reportedHeight) return;
  reportedHeight = height;
  chrome.runtime
    .sendMessage({ type: 'palette-size', height, revision: ++sizeRevision })
    .catch(() => {});
}

// The rows change the list's size; the search box and message change the viewport's.
if (overlay) {
  const observer = new ResizeObserver(reportSize);
  observer.observe(results);
  observer.observe(resultsViewport);
}

function stepKind() {
  return steps.at(-1)?.kind;
}

function enterStep(
  title,
  placeholder,
  getRows,
  { emptyText = 'No results', initialQuery = '', kind, filter } = {},
) {
  steps.push({
    kind,
    filter,
    title,
    placeholder,
    getRows,
    emptyText,
    previousQuery: search.value,
    previousSelection: selected,
  });
  search.value = initialQuery;
  status();
  render();
  search.focus();
}

function back() {
  const previous = steps.pop();
  if (!previous) return dismiss();
  if (previous.kind === 'batch-tabs') checkedTabs.clear();
  search.value = previous.previousQuery;
  status();
  render(previous.previousSelection);
  search.focus();
}

function tabRows(query, makeRow) {
  return findTabs(tabs, query, previousTab?.id).map((tab) => makeRow(tab));
}

function settingsRow() {
  return command(
    'Spot Tab settings',
    'Keyboard shortcut and launch keywords',
    async () => {
      await openDestination({ url: new URL('../html/settings.html', import.meta.url).href });
    },
    { icon: '›' },
  );
}

function groupRows(query, run) {
  const rows = groups.map((group) =>
    command(
      groupTitle(group),
      group.windowId === sourceWindowId ? 'Group · This window' : 'Group · Another window',
      () => run(group),
      { icon: '▤', swatch: groupColors[group.color] },
    ),
  );
  return filterRows(rows, query);
}

function destinationChoices(action) {
  enterStep(
    'Tab group',
    'Find a group…',
    (query) => groupRows(query, (group) => openDestination(action, group.id)),
    { emptyText: 'No matching groups' },
  );
}

function newTabRow(query) {
  const action = newTabAction(query, keywords);
  return command(action.title, action.description, () => openDestination(action), {
    action,
    icon: '+',
  });
}

function paletteCommands() {
  const hasPinnedTabs = tabs.some((tab) => tab.pinned);
  return [
    ...tabCommands(sourceTabId),
    command(
      'Reopen closed tab',
      privateWindow ? 'Unavailable in private windows' : 'Restore the most recently closed tab',
      () => dismissAfter(reopenClosedTab()),
      { disabled: privateWindow },
    ),
    command(
      'Unpin all tabs',
      hasPinnedTabs ? 'Across all windows' : 'No pinned tabs',
      unpinAllTabs,
      { disabled: !hasPinnedTabs },
    ),
    command('Show bookmarks', 'Search and open saved bookmarks', showBookmarks, { icon: '★' }),
    command('History', 'Open browser history', () => openDestination({ url: 'chrome://history/' })),
    command('Downloads', 'Open browser downloads', () =>
      openDestination({ url: 'chrome://downloads/' }),
    ),
    command('New window', 'Open a browser window', () =>
      dismissAfter(chrome.windows.create({ incognito: privateWindow })),
    ),
    command('Open new tab in group', '', () => destinationChoices({})),
    settingsRow(),
    command(
      'About Spot Tab',
      'Help, shortcuts, and docs',
      () => openDestination({ url: new URL('../html/about.html', import.meta.url).href }),
      { icon: 'ⓘ' },
    ),
    command(
      'What’s New',
      'View the changelog and release notes',
      () => openDestination({ url: new URL('../html/whats-new.html', import.meta.url).href }),
      { searchKeywords: "whats what's" },
    ),
  ];
}

function filterSuggestions(query) {
  const input = query.toLowerCase();
  if (!input) return [];

  const suggestions = searchFilters
    .filter(({ scope, prefix }) => input === scope || prefix.startsWith(input))
    .map((filter) => {
      const { scope, prefix, description, resultType } = filter;
      return command(
        prefix,
        description,
        () =>
          enterStep(prefix, filterPlaceholder(filter), (query) => currentRows({ scope, query }), {
            emptyText: `No matching ${resultType}s`,
            filter,
            kind: scope === 'tab' || scope === 'ref' ? 'tab-search' : undefined,
          }),
        { filterSuggestion: true },
      );
    });
  if (':prev'.startsWith(input)) {
    const tab = previousTab;
    suggestions.push(
      command(
        ':prev',
        tab ? `Switch to ${label(tab)}` : 'No previous tab in this window',
        () => switchToPreviousTab(tab.id),
        { filterSuggestion: true, disabled: !tab },
      ),
    );
  }
  return suggestions;
}

function referToTab(tab) {
  enterStep(
    `:ref · ${label(tab)}`,
    'Find an action…',
    (query) => filterRows(tabCommands(tab.id), query),
    { emptyText: 'No actions for this tab' },
  );
}

function referToGroup(group) {
  enterStep(
    `:gref · ${groupTitle(group)}`,
    'Find a group action…',
    (query) => {
      const current = groups.find(({ id }) => id === group.id);
      return current ? filterRows(groupCommands(current), query) : [];
    },
    { emptyText: 'No matching group actions' },
  );
}

function currentRows({ scope, query }, input) {
  if (scope === 'act') return filterRows([newTabRow(''), ...paletteCommands()], query);
  if (scope === 'gref') return groupRows(query, referToGroup);
  if (scope === 'ref') {
    return tabRows(query, (tab) =>
      command(label(tab), getTabHost(tab), () => referToTab(tab), { tab }),
    );
  }

  const suggestions = scope ? [] : filterSuggestions(query);
  if (suggestions.length && query.startsWith(':')) return suggestions;

  const tabMatches = tabRows(query, (tab) =>
    command(label(tab), getTabHost(tab), () => focusTab(tab.id), { tab }),
  );
  if (scope === 'tab') return tabMatches;

  const create = newTabRow(input);
  const matchingCommands = query ? filterRows(paletteCommands(), query) : [];
  return create.action.preferred || query.toLowerCase() === 'new'
    ? [create, ...suggestions, ...tabMatches, ...matchingCommands]
    : [...suggestions, ...tabMatches, ...matchingCommands, create];
}

function tabActions(entry) {
  if (entry?.bookmark) {
    const { bookmark } = entry;
    enterStep(bookmark.title || bookmark.url, 'Find an action…', (query) =>
      filterRows(
        [
          command(
            'Remove bookmark',
            bookmark.unmodifiable ? 'Managed by your browser' : bookmarkDescription(bookmark),
            () => removeBookmark(bookmark),
            { disabled: Boolean(bookmark.unmodifiable), destructive: true },
          ),
        ],
        query,
      ),
    );
    return;
  }
  if (!entry?.tab && !entry?.action) return;
  if (entry.action) {
    const { action } = entry;
    enterStep('New tab', 'Find an action…', (query) =>
      filterRows(
        [
          command('Open new tab', '', () => openDestination(action)),
          command('Open in a group', '', () => destinationChoices(action)),
        ],
        query,
      ),
    );
    return;
  }

  const { tab } = entry;
  enterStep(label(tab), 'Find an action…', (query) =>
    filterRows(
      [
        command('Switch to tab', '', () => focusTab(tab.id)),
        ...(tab.id === sourceTabId ? tabCommands(tab.id) : []),
        command('Open new tab in group', '', () => destinationChoices({})),
      ],
      query,
    ),
  );
}

function startBatchSelection() {
  const input =
    !steps.length && activePrefix.startsWith(':')
      ? `${activePrefix} ${search.value}`
      : search.value;
  const { scope, query } = parseSearch(input);
  enterStep(
    'Select tabs',
    'Find tabs to select…',
    (query) => tabRows(query, (tab) => ({ title: label(tab), description: getTabHost(tab), tab })),
    {
      kind: 'batch-tabs',
      initialQuery: !scope || scope === 'tab' || scope === 'ref' ? query : '',
      emptyText: 'No matching tabs',
    },
  );
}

function updateBatchSelection() {
  batchCount.textContent = `${checkedTabs.size} selected`;
  batchActions.disabled = checkedTabs.size === 0;
  byId('result-status').textContent = `${entries.length} results, ${batchCount.textContent}`;
}

function toggleBatchTab(tabId, index) {
  if (!checkedTabs.delete(tabId)) checkedTabs.add(tabId);
  results.children[index].setAttribute('aria-selected', String(checkedTabs.has(tabId)));
  updateBatchSelection();
}

function openBatchActions() {
  if (busy || stepKind() !== 'batch-tabs' || !checkedTabs.size) return;
  enterStep(
    '',
    'Find an action…',
    (query) => {
      const targets = tabs.filter((tab) => checkedTabs.has(tab.id));
      const rows = Object.entries(batchTabActions)
        .filter(([, { applies }]) => targets.some((tab) => !applies || applies(tab)))
        .map(([action, { title, destructive }]) =>
          command(title, '', () => applyBatchAction(action), { destructive }),
        );
      if (targets.length) {
        const windowId = targets[0].windowId;
        const unavailable = targets.some((tab) => tab.pinned || tab.windowId !== windowId);
        rows.push(
          command(
            'Add to group',
            unavailable ? 'Select unpinned tabs from one window' : '',
            () => chooseGroupForTabs(() => [...checkedTabs], windowId, { batch: true }),
            { disabled: unavailable, icon: '▤' },
          ),
        );
      }
      return filterRows(rows, query);
    },
    { kind: 'batch-actions', emptyText: 'No matching actions' },
  );
}

async function applyBatchAction(action) {
  const tabIds = [...checkedTabs];
  const result = await sendBrowserAction({ type: 'palette-batch-tabs', action, tabIds });
  if (!result.failedTabIds.length) {
    await dismiss();
    return;
  }

  const failed = new Set(result.failedTabIds);
  for (const id of tabIds) {
    if (!failed.has(id)) checkedTabs.delete(id);
  }
  render(selected);
  const completed = tabIds.length - failed.size;
  status(`Completed for ${completed} of ${tabIds.length} selected tabs.`);
}

async function unpinAllTabs() {
  await refresh();
  const tabIds = tabs.filter((tab) => tab.pinned).map((tab) => tab.id);
  if (!tabIds.length) {
    render(selected);
    status('No pinned tabs.');
    return;
  }

  const { failedTabIds } = await sendBrowserAction({
    type: 'palette-batch-tabs',
    action: 'unpin',
    tabIds,
  });
  if (!failedTabIds.length) {
    await dismiss();
    return;
  }

  render(selected);
  status(`Unpinned ${tabIds.length - failedTabIds.length} of ${tabIds.length} tabs.`);
}

async function sendBrowserAction(message) {
  const result = await chrome.runtime.sendMessage({
    ...message,
    sourceTabId,
    windowId: sourceWindowId,
  });
  if (!result?.ok) throw new Error(result?.error || 'Could not complete that action.');
  return result;
}

async function completeBrowserAction(message) {
  await sendBrowserAction(message);
  await dismiss();
}

async function runPageAction(tab, message) {
  if (tab.id !== sourceTabId) {
    const { protocol, hostname } = new URL(tab.url);
    const origin = `${protocol}//${hostname}/*`;
    const granted = await chrome.permissions.request({ origins: [origin] });
    if (!granted) throw new Error('Allow site access to run this action on the referred tab.');
  }
  await completeBrowserAction({ ...message, targetTabId: tab.id });
}

async function dismissAfter(operation) {
  await operation;
  await dismiss();
}

async function changeZoom(tabId, direction) {
  if (await changeTabZoom(tabId, direction)) {
    await dismiss();
  } else {
    status('This tab is already at the zoom limit.');
  }
}

function focusTab(tabId) {
  return completeBrowserAction({ type: 'palette-switch-tab', tabId });
}

function switchToPreviousTab(tabId) {
  return completeBrowserAction({ type: 'palette-switch-tab', tabId, sameWindow: true });
}

async function moveSelectedTab(tab, direction, toEdge = false) {
  if (await moveTab(tab.id, tab.windowId, direction, toEdge)) {
    await dismiss();
  } else {
    status('This tab is already at that edge.');
  }
}

function openDestination(action, groupId) {
  return completeBrowserAction({ type: 'palette-open-tab', action, groupId });
}

function render(index = 0) {
  const step = steps.at(-1);
  previousTab = findPreviousTab(tabs, sourceWindowId, sourceTabId, recentTabIds);
  const input = activePrefix ? `${activePrefix} ${search.value}` : search.value;
  const mainSearch = step ? null : parseSearch(input);
  const choosingTabs = step?.kind === 'batch-tabs';
  const choosingAction = step?.kind === 'batch-actions';
  const batchBack = choosingAction || step?.kind === 'batch-group';
  batchToggle.hidden =
    !preferences.enableBatchActions ||
    Boolean(step && !choosingTabs && !batchBack && step.kind !== 'tab-search');
  batchToggle.textContent = choosingTabs ? 'Cancel' : batchBack ? 'Back' : 'Select';
  batchToggle.setAttribute(
    'aria-label',
    choosingTabs ? 'Cancel tab selection' : batchBack ? 'Back' : 'Select tabs',
  );
  batchFooter.hidden = !choosingTabs;
  if (choosingTabs) results.setAttribute('aria-multiselectable', 'true');
  else results.removeAttribute('aria-multiselectable');
  const activeFilter =
    step?.filter ??
    (mainSearch && activePrefix
      ? searchFilters.find(({ scope }) => scope === mainSearch.scope)
      : undefined);
  const prefixLabel =
    mainSearch && activePrefix ? (activeFilter?.prefix ?? launchHost(mainSearch, keywords)) : '';
  path.hidden = !step && !prefixLabel;
  path.classList.toggle('search-pill', Boolean(activeFilter || prefixLabel));
  path.textContent = choosingAction ? `${checkedTabs.size} selected` : (step?.title ?? prefixLabel);
  path.title = path.textContent;
  search.placeholder =
    step?.placeholder ??
    (activeFilter ? filterPlaceholder(activeFilter) : prefixLabel ? 'Search…' : mainPlaceholder);
  entries = step ? step.getRows(search.value) : currentRows(mainSearch, input);
  const groupTags = preferences.showGroupTag
    ? new Map(
        groups.map((group) => [
          group.id,
          { title: group.title || 'Group', color: groupColors[group.color] },
        ]),
      )
    : null;
  results.replaceChildren(
    ...entries.map((entry, index) =>
      makeResultRow(
        entry,
        index,
        entry.tab?.id === sourceTabId
          ? 'Current'
          : entry.tab && entry.tab.id === previousTab?.id
            ? 'Prev'
            : '',
        isBrave,
        groupTags?.get(entry.tab?.groupId),
        choosingTabs ? checkedTabs.has(entry.tab.id) : undefined,
      ),
    ),
  );
  resultsViewport.scrollTop = 0;
  selected = 0;
  if (entries.length) select(Math.min(index, entries.length - 1));
  else search.removeAttribute('aria-activedescendant');
  if (!entries.length) {
    const filter = searchFilters.find(({ scope }) => scope === mainSearch?.scope);
    status(step?.emptyText ?? (filter ? `No matching ${filter.resultType}s` : 'No results'));
  }
  if (choosingTabs) updateBatchSelection();
  else byId('result-status').textContent = `${entries.length} results`;
}

function select(index) {
  if (!entries.length) return;
  const choosingTabs = stepKind() === 'batch-tabs';
  const previous = results.children[selected];
  previous?.classList.remove('active');
  if (!choosingTabs) previous?.setAttribute('aria-selected', 'false');
  selected = (index + entries.length) % entries.length;
  const row = results.children[selected];
  row.classList.add('active');
  if (!choosingTabs) row.setAttribute('aria-selected', 'true');
  search.setAttribute('aria-activedescendant', row.id);
  row.scrollIntoView({ block: 'nearest' });
}

function activate(index) {
  const entry = entries[index];
  if (busy || !entry || entry.disabled) return;
  if (stepKind() === 'batch-tabs') {
    toggleBatchTab(entry.tab.id, index);
    return;
  }
  return runResult(entry.run);
}

async function runResult(run) {
  if (busy) return;
  busy = true;
  status();
  try {
    await run();
  } catch (error) {
    status(error.message || 'Could not complete that action.');
  } finally {
    busy = false;
  }
}

search.addEventListener('input', (event) => {
  if (!steps.length && !activePrefix && !event.isComposing) {
    const prefix = search.value.match(/^\s*(\S+)\s+/);
    if (prefix) {
      const parsed = parseSearch(search.value);
      if (parsed.scope || launchHost(parsed, keywords)) {
        activePrefix = prefix[1];
        search.setRangeText('', 0, prefix[0].length, 'preserve');
      }
    }
  }
  status();
  render();
});
batchToggle.addEventListener('click', () => {
  if (busy || !preferences.enableBatchActions) return;
  if (stepKind()?.startsWith('batch-')) back();
  else startBatchSelection();
});
batchActions.addEventListener('click', openBatchActions);
document.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  if (matchesShortcut(toolbarShortcut, event)) {
    event.preventDefault();
    if (!event.repeat) dismiss();
    return;
  }
  if (busy) return;
  if (
    activePrefix &&
    !steps.length &&
    event.target === search &&
    event.key === 'Backspace' &&
    search.selectionEnd === 0
  ) {
    event.preventDefault();
    activePrefix = '';
    status();
    render();
    return;
  }
  if (event.key === 'Tab') {
    event.preventDefault();
    const controls = [search];
    if (!batchToggle.hidden) controls.push(batchToggle);
    if (!batchFooter.hidden && !batchActions.disabled) controls.push(batchActions);
    const next = controls.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1);
    controls[(next + controls.length) % controls.length].focus();
  } else if (
    event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    event.key === 'Enter'
  ) {
    event.preventDefault();
    if (!event.repeat && !steps.length && previousTab) {
      const { id } = previousTab;
      runResult(() => switchToPreviousTab(id));
    }
  } else if (
    event.key === 'Escape' ||
    (event.target === search && event.key === 'Backspace' && !search.value && steps.length)
  ) {
    event.preventDefault();
    back();
  } else if (event.target !== search) {
    return;
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    select(selected + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (
    event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    ['n', 'p'].includes(event.key.toLowerCase())
  ) {
    event.preventDefault();
    select(selected + (event.key.toLowerCase() === 'n' ? 1 : -1));
  } else if (event.key === 'Enter' || event.code === 'NumpadEnter') {
    event.preventDefault();
    if (event.repeat) return;
    if (event.shiftKey && stepKind() === 'batch-tabs') openBatchActions();
    else if (event.shiftKey) tabActions(entries[selected]);
    else activate(selected);
  }
});
// Keep focus in the search field when the list or its scrollbar is clicked.
resultsViewport.addEventListener('mousedown', (event) => event.preventDefault());
results.addEventListener('click', (event) => {
  const row = event.target.closest('[data-index]');
  if (!row || busy) return;
  const index = Number(row.dataset.index);
  if (stepKind() === 'batch-tabs') {
    search.focus();
    select(index);
  }
  activate(index);
});
results.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('[data-index]');
  if (row && !busy) {
    event.preventDefault();
    if (stepKind() === 'batch-tabs') return;
    select(Number(row.dataset.index));
    tabActions(entries[selected]);
  }
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (
    !['groupId', 'pinned', 'mutedInfo', 'url', 'splitViewId', 'title'].some(
      (key) => key in change,
    ) ||
    !tabs.some((item) => item.id === tabId)
  )
    return;
  tabs = tabs.map((item) => (item.id === tabId ? tab : item));
  if (!busy) render(selected);
});

function removeCachedTab(tabId) {
  if (!tabs.some((tab) => tab.id === tabId)) return;
  tabs = tabs.filter((tab) => tab.id !== tabId);
  checkedTabs.delete(tabId);
  if (!busy) render(selected);
}

chrome.tabs.onRemoved.addListener(removeCachedTab);
chrome.tabs.onDetached.addListener(removeCachedTab);

function cacheGroup(group) {
  if (!visibleWindows.has(group.windowId)) return;
  const index = groups.findIndex(({ id }) => id === group.id);
  if (index === -1) groups.push(group);
  else groups[index] = group;
  if (!busy) render(selected);
}

chrome.tabGroups.onCreated.addListener(cacheGroup);
chrome.tabGroups.onUpdated.addListener(cacheGroup);
chrome.tabGroups.onRemoved.addListener((group) => {
  const index = groups.findIndex(
    ({ id, windowId }) => id === group.id && windowId === group.windowId,
  );
  if (index === -1) return;
  groups.splice(index, 1);
  if (!busy) render(selected);
});

window.addEventListener('blur', () =>
  window.setTimeout(() => {
    if (!document.hasFocus() && !busy) dismiss();
  }, 140),
);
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
palette.hidden = false;
search.focus();
