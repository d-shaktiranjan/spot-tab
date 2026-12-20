import { makeResultRow } from './palette-results.js';
import { defaultPreferences } from './preferences.js';
import { findTabs, getTabHost, newTabAction, parseSearch, searchFilters, webUrl } from './search.js';
import { canPairWith, splitId, splitPanes, supportsSplitView } from './split-view.js';
import {
  batchTabActions,
  changeTabZoom,
  closeDuplicateTabs,
  closeTabsFrom,
  isPaletteTab,
  moveTab,
  reopenClosedTab,
} from './tab-actions.js';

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
  orange: '#fcad70',
};
document.documentElement.classList.toggle('glass-overlay', overlay);
document.body.classList.toggle('toolbar-popup', !overlay);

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
  visibleWindows = new Set(
    windows.filter((window) => window.incognito === privateWindow).map((window) => window.id),
  );
  tabs = allTabs
    .filter((tab) => visibleWindows.has(tab.windowId) && !isPaletteTab(tab))
    .sort(
      (a, b) =>
        Number(b.windowId === sourceWindowId) - Number(a.windowId === sourceWindowId) ||
        a.windowId - b.windowId ||
        a.index - b.index,
    );
  groups = allGroups.filter((group) => visibleWindows.has(group.windowId));
}

function label(tab) {
  return tab.title || tab.url || 'Untitled tab';
}

function findPreviousTab() {
  const candidates = new Map(
    tabs
      .filter((tab) => tab.windowId === sourceWindowId && tab.id !== sourceTabId)
      .map((tab) => [tab.id, tab]),
  );
  for (const id of recentTabIds) {
    if (candidates.has(id)) return candidates.get(id);
  }

  // On browsers that expose lastAccessed, include tabs visited before Spot Tab started.
  let previous;
  for (const tab of candidates.values()) {
    if (tab.lastAccessed > (previous?.lastAccessed ?? 0)) previous = tab;
  }
  return previous;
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

function groupTitle(group) {
  return group.title || 'Unnamed group';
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

function command(title, description, run, details = {}) {
  return { title, description, run, ...details };
}

function filterRows(rows, query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const text = `${row.title} ${row.description || ''} ${row.searchKeywords || ''}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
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

function tabCommands(tabId) {
  const tab = tabs.find((tab) => tab.id === tabId);
  if (!tab) return [];

  const referred = tabId !== sourceTabId;
  const tabName = referred ? 'Referred tab' : 'Current tab';
  const grouped = tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE;
  const noGroup = `${tabName} is not in a group`;
  const muted = Boolean(tab.mutedInfo?.muted);
  const pinAction = tab.pinned ? batchTabActions.unpin : batchTabActions.pin;
  const isWebsite = /^https?:\/\//i.test(tab.url ?? '');
  const canScript = isWebsite || tab.url?.startsWith('file://');
  return [
    ...splitCommands(tab),
    command(
      referred ? 'Close tab' : 'Close current tab',
      referred ? label(tab) : 'Close the tab that opened Spot Tab',
      () => dismissAfter(chrome.tabs.remove(tabId)),
      { destructive: true },
    ),
    command(tab.pinned ? 'Unpin tab' : 'Pin tab', tabName, () => dismissAfter(pinAction.run(tab))),
    command('Add bookmark', tabName, () => addBookmark(tab), { disabled: !tab.url }),
    command('Remove bookmark', tabName, () => removeTabBookmark(tab), {
      disabled: !tab.url,
      destructive: true,
    }),
    command(
      'Copy clean URL',
      tab.url ? 'Remove query parameters' : 'This tab has no URL yet',
      () => dismissAfter(copyCleanUrl(tab.url)),
      { disabled: !tab.url },
    ),
    command(
      'Close other tabs',
      `Keep the ${tabName.toLowerCase()} and pinned tabs`,
      () => dismissAfter(closeTabsFrom(tabId, tab.windowId, false)),
      { destructive: true },
    ),
    command(
      'Close tabs to the right',
      `From the ${tabName.toLowerCase()}`,
      () => dismissAfter(closeTabsFrom(tabId, tab.windowId, true)),
      { destructive: true },
    ),
    command(
      'Close duplicate tabs',
      'Match exact URLs in this window and keep active, selected and pinned tabs',
      () => dismissAfter(closeDuplicateTabs(tabId, tab.windowId)),
      { destructive: true },
    ),
    command('Move tab left', tabName, () => moveSelectedTab(tab, -1), { icon: '←' }),
    command('Move tab right', tabName, () => moveSelectedTab(tab, 1), { icon: '→' }),
    command('Move tab to leftmost position', tabName, () => moveSelectedTab(tab, -1, true), {
      icon: '⇤',
    }),
    command('Move tab to rightmost position', tabName, () => moveSelectedTab(tab, 1, true), {
      icon: '⇥',
    }),
    command(
      'Scroll to top',
      canScript ? '' : 'Available on webpages',
      () => runPageAction(tab, { type: 'palette-scroll', toBottom: false }),
      { disabled: !canScript },
    ),
    command(
      'Scroll to bottom',
      canScript ? '' : 'Available on webpages',
      () => runPageAction(tab, { type: 'palette-scroll', toBottom: true }),
      { disabled: !canScript },
    ),
    command(
      'Print',
      canScript ? tabName : 'Available on webpages',
      () => runPageAction(tab, { type: 'palette-print' }),
      { disabled: !canScript },
    ),
    command('Zoom in', tabName, () => changeZoom(tabId, 1)),
    command('Zoom out', tabName, () => changeZoom(tabId, -1)),
    command('Reset zoom', tabName, () => changeZoom(tabId, 0)),
    command(
      'Hard reload',
      isWebsite ? 'Clear site cache and reload' : 'Available on websites',
      () => completeBrowserAction({ type: 'palette-hard-reload', targetTabId: tabId }),
      { disabled: !isWebsite },
    ),
    command('Duplicate', 'Open a copy in a new tab', () =>
      dismissAfter(chrome.tabs.duplicate(tabId)),
    ),
    command(muted ? 'Unmute' : 'Mute', tabName, () =>
      dismissAfter(chrome.tabs.update(tabId, { muted: !muted })),
    ),
    command(
      'Add tab to group',
      tab.pinned ? `${tabName} is pinned` : tabName,
      () => chooseGroupForTab(tab),
      { disabled: tab.pinned },
    ),
    command('Rename group', grouped ? `${tabName}’s group` : noGroup, () => renameTabGroup(tabId), {
      disabled: !grouped,
    }),
    command(
      'Change group color',
      grouped ? `${tabName}’s group` : noGroup,
      () => chooseTabGroupColor(tabId),
      { disabled: !grouped },
    ),
    command(
      'Fold group',
      grouped ? `Collapse the ${tabName.toLowerCase()}’s group` : noGroup,
      () => foldTabGroup(tabId),
      { disabled: !grouped },
    ),
    command(
      'Ungroup tabs',
      grouped ? 'Keep every tab in the group open' : noGroup,
      () => ungroupTabGroup(tabId),
      { disabled: !grouped },
    ),
    command(
      'Delete group',
      grouped ? 'Close every tab in the group' : noGroup,
      () => deleteTabGroup(tabId),
      { disabled: !grouped, destructive: true },
    ),
    command('Remove tab from group', grouped ? tabName : noGroup, () => ungroupTab(tabId), {
      disabled: !grouped,
    }),
  ];
}

function splitCommands(current) {
  if (!supportsSplitView()) return [];
  const expectedSplitId = splitId(current);
  const tabName = current.id === sourceTabId ? 'current tab' : 'referred tab';
  if (expectedSplitId === -1) {
    return [command('Split', `Pair the ${tabName}`, () => chooseSplitTab(current, 'split'))];
  }
  const [left, right] = splitPanes(current, tabs);
  const commands = [
    command('Replace', `Replace the ${tabName} in the split`, () =>
      chooseSplitTab(current, 'replace'),
    ),
    command('Swap', 'Reverse the split panes', () =>
      runSplitAction(current.id, 'swap', expectedSplitId),
    ),
    command('Unsplit', 'Keep both tabs open', () =>
      runSplitAction(current.id, 'unsplit', expectedSplitId),
    ),
  ];
  if (left && right) {
    commands.push(
      command(
        'Close left',
        `Split · ${label(left)}`,
        () => runSplitAction(current.id, 'close-left', expectedSplitId, left.id),
        { destructive: true },
      ),
      command(
        'Close right',
        `Split · ${label(right)}`,
        () => runSplitAction(current.id, 'close-right', expectedSplitId, right.id),
        { destructive: true },
      ),
    );
  }
  return commands;
}

function chooseSplitTab(current, operation) {
  const expectedSplitId = splitId(current);
  const tabName = current.id === sourceTabId ? 'current tab' : 'referred tab';
  enterStep(
    operation === 'split' ? 'Split' : `Replace ${tabName}`,
    'Find a tab…',
    (query) => {
      const rows = tabRows(query, (tab) =>
        command(
          label(tab),
          getTabHost(tab),
          () => runSplitAction(current.id, operation, expectedSplitId, tab.id),
          { tab },
        ),
      ).filter((row) => canPairWith(current, row.tab));
      if (operation === 'split') {
        rows.push(
          ...filterRows(
            [
              command(
                'New tab',
                `Open beside the ${tabName}`,
                () => runSplitAction(current.id, operation, expectedSplitId),
                { icon: '+' },
              ),
            ],
            query,
          ),
        );
      }
      return rows;
    },
    { emptyText: 'No matching tabs in the same group and pinned section' },
  );
}

function runSplitAction(targetTabId, operation, expectedSplitId, otherTabId) {
  return completeBrowserAction({
    type: 'palette-split-view',
    targetTabId,
    operation,
    expectedSplitId,
    otherTabId,
  });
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

function filterPlaceholder({ resultType }) {
  return `Find ${resultType === 'action' ? 'an' : 'a'} ${resultType}…`;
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
          enterStep(
            prefix,
            filterPlaceholder(filter),
            (query) => currentRows({ scope, query }),
            {
              emptyText: `No matching ${resultType}s`,
              filter,
              kind: scope === 'tab' || scope === 'ref' ? 'tab-search' : undefined,
            },
          ),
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

function groupCommands({ id, collapsed }) {
  return [
    command('Rename group', 'Change the group name', async () =>
      renameGroup(await chrome.tabGroups.get(id)),
    ),
    command('Change group color', 'Choose a group color', async () =>
      chooseGroupColor(await chrome.tabGroups.get(id)),
    ),
    command(
      collapsed ? 'Unfold group' : 'Fold group',
      collapsed ? 'Show its tabs' : 'Hide its tabs',
      () => updateGroup(id, { collapsed: !collapsed }),
    ),
    command('Open new tab in group', 'Add a blank tab to the group', () => openDestination({}, id)),
    command('Ungroup tabs', 'Keep every tab in the group open', async () =>
      ungroupGroup(await chrome.tabGroups.get(id)),
    ),
    command(
      'Delete group',
      'Close every tab in the group',
      async () => deleteGroup(await chrome.tabGroups.get(id)),
      { destructive: true },
    ),
  ];
}

function launchHost({ scope, query }) {
  if (scope || !query || query.toLowerCase() === 'new') return '';
  const [key, ...words] = query.split(/\s+/);
  const keyword = keywords.find((item) => item.key === key.toLowerCase());
  const url = keyword && webUrl(keyword.url, words.join(' '));
  return url ? getTabHost({ url }) : '';
}

function currentRows({ scope, query }) {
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

  const create = newTabRow(query);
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

async function copyCleanUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.search = '';

  try {
    await navigator.clipboard.writeText(url.href);
  } catch {
    // Some host pages block the Clipboard API inside the overlay.
    const copy = (event) => {
      event.clipboardData.setData('text/plain', url.href);
      event.preventDefault();
    };
    document.addEventListener('copy', copy);
    try {
      if (!document.execCommand('copy')) throw new Error('Could not copy the URL.');
    } finally {
      document.removeEventListener('copy', copy);
    }
  }
}

async function addBookmark(tab) {
  const tree = await chrome.bookmarks.getTree();
  const folders = tree.flatMap(({ children }) => children ?? []);
  const save = (parentId) => saveBookmark(tab, parentId);
  const rows = [
    command('Save bookmark', 'Other Bookmarks (default)', () => save(), { icon: '★' }),
    ...bookmarkFolderRows(folders, save),
  ];
  enterStep('Add bookmark', 'Find a folder…', (query) => filterRows(rows, query), {
    emptyText: 'No matching folders',
  });
}

function bookmarkFolderRows(nodes, save, parentPath = '') {
  return nodes.flatMap((node) => {
    if (node.url || node.unmodifiable) return [];
    const title = node.title || 'Untitled folder';
    const path = [parentPath, title].filter(Boolean).join(' / ');
    return [
      command(title, parentPath, () => save(node.id), { icon: '▤' }),
      ...bookmarkFolderRows(node.children ?? [], save, path),
    ];
  });
}

async function saveBookmark(tab, parentId) {
  const { url } = tab;
  const matches = await chrome.bookmarks.search({ url });
  if (matches.length) {
    status('This URL is already bookmarked.');
    return;
  }
  await dismissAfter(chrome.bookmarks.create({ title: label(tab), url, parentId }));
}

function collectBookmarks(nodes, folder = '') {
  return nodes.flatMap((node) => {
    if (node.url) return [{ ...node, folder }];
    const path = [folder, node.title].filter(Boolean).join(' / ');
    return collectBookmarks(node.children ?? [], path);
  });
}

function bookmarkDescription({ url, folder }) {
  return folder ? `${folder} · ${url}` : url;
}

async function showBookmarks() {
  const bookmarks = collectBookmarks(await chrome.bookmarks.getTree());
  const rows = bookmarks.map((bookmark) => {
    const { title, url } = bookmark;
    const bookmarklet = /^javascript:/i.test(url);
    const description = bookmarkDescription(bookmark);
    return command(
      title || url,
      bookmarklet ? `Bookmarklet · ${description}` : description,
      () => openDestination({ url }),
      { bookmark, icon: '★', disabled: bookmarklet },
    );
  });
  enterStep('Bookmarks', 'Find a bookmark…', (query) => filterRows(rows, query), {
    emptyText: bookmarks.length ? 'No matching bookmarks' : 'No saved bookmarks',
  });
}

async function removeTabBookmark(tab) {
  const matches = await chrome.bookmarks.search({ url: tab.url });
  const editable = matches.filter((bookmark) => !bookmark.unmodifiable);
  if (!editable.length) {
    status(
      matches.length ? 'This bookmark is managed by your browser.' : 'No bookmark for this URL.',
    );
    return;
  }
  if (editable.length === 1) return removeBookmark(editable[0]);

  const ids = new Set(editable.map(({ id }) => id));
  const bookmarks = collectBookmarks(await chrome.bookmarks.getTree()).filter(
    ({ id, url, unmodifiable }) => ids.has(id) && url === tab.url && !unmodifiable,
  );
  const rows = bookmarks.map((bookmark) =>
    command(
      bookmark.title || bookmark.url,
      bookmarkDescription(bookmark),
      () => removeBookmark(bookmark),
      { destructive: true },
    ),
  );
  enterStep('Remove bookmark', 'Choose a bookmark to remove…', (query) => filterRows(rows, query), {
    emptyText: 'No matching bookmarks',
  });
}

function removeBookmark(bookmark) {
  return dismissAfter(chrome.bookmarks.remove(bookmark.id));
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

function chooseGroupForTab({ id: tabId, windowId }) {
  const tabName = tabId === sourceTabId ? 'current tab' : 'referred tab';
  chooseGroupForTabs(() => [tabId], windowId, { tabName });
}

function chooseGroupForTabs(getTabIds, windowId, { tabName, batch = false }) {
  const targetName = batch ? 'selected tabs' : tabName;
  const kind = batch ? 'batch-group' : undefined;
  const createGroup = namedGroupCreator(getTabIds, windowId);
  enterStep(
    `Add ${targetName} to group`,
    'Find or create a group…',
    (query) => {
      const ids = new Set(getTabIds());
      const targets = tabs.filter((tab) => ids.has(tab.id));
      if (!targets.length || targets.some((tab) => tab.pinned || tab.windowId !== windowId)) {
        return [];
      }
      const title = query.trim();
      const normalizedTitle = title.toLowerCase();
      const matchesTitle = (group) =>
        normalizedTitle !== '' && group.title?.trim().toLowerCase() === normalizedTitle;
      const windowGroups = groups.filter((group) => group.windowId === windowId);
      const groupRow = (group) =>
        command(
          groupTitle(group),
          batch ? '' : 'Tab’s window',
          () => groupTabs(getTabIds(), windowId, group.id),
          { icon: '▤', swatch: groupColors[group.color] },
        );
      const exactGroups = windowGroups.filter(matchesTitle);
      const otherGroups = windowGroups.filter(
        (group) => !matchesTitle(group) && targets.some((tab) => group.id !== tab.groupId),
      );
      const newGroup = command(
        'New group',
        `Name a group for the ${targetName}`,
        () => nameNewGroup(createGroup, kind),
        { icon: '+' },
      );
      const rows = filterRows([...otherGroups.map(groupRow), newGroup], query);
      if (exactGroups.length) return [...exactGroups.map(groupRow), ...rows];
      if (!title) return rows;
      const create = async () => {
        const existing = (await chrome.tabGroups.query({ windowId })).find(matchesTitle);
        if (existing) return groupTabs(getTabIds(), windowId, existing.id);
        return createGroup(title);
      };
      return [command('Create group', title, create, { icon: '+' }), ...rows];
    },
    { emptyText: `No matching groups for the ${targetName}`, kind },
  );
}

async function getGroupableTabs(tabIds, windowId) {
  const targets = await Promise.all(tabIds.map((id) => chrome.tabs.get(id)));
  if (!targets.length || targets.some((tab) => tab.pinned || tab.windowId !== windowId)) {
    throw new Error('Select unpinned tabs from one window.');
  }
  return targets;
}

async function groupTabs(tabIds, windowId, groupId) {
  if ((await chrome.tabGroups.get(groupId)).windowId !== windowId) {
    throw new Error('The selected group moved to another window.');
  }
  const targets = await getGroupableTabs(tabIds, windowId);
  const remainingIds = targets.filter((tab) => tab.groupId !== groupId).map((tab) => tab.id);
  if (remainingIds.length) await chrome.tabs.group({ tabIds: remainingIds, groupId });
  await dismiss();
}

function namedGroupCreator(getTabIds, windowId) {
  let newGroupId;
  return async (title) => {
    const tabIds = getTabIds();
    const targets = await getGroupableTabs(tabIds, windowId);
    // If saving the name fails, retry it on the group this picker already created.
    if (newGroupId === undefined || targets.some((tab) => tab.groupId !== newGroupId)) {
      newGroupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
    }
    await chrome.tabGroups.update(newGroupId, { title });
    await dismiss();
  };
}

function nameNewGroup(createGroup, kind) {
  enterStep(
    'New group',
    'Enter a group name…',
    (query) => {
      const title = query.trim();
      return [
        command('Create group', title || 'Enter a group name', () => createGroup(title), {
          disabled: !title,
          icon: '+',
        }),
      ];
    },
    { kind },
  );
}

async function getTabGroup(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE)
    throw new Error('The tab is not in a group.');
  return chrome.tabGroups.get(tab.groupId);
}

async function updateGroup(groupId, changes, tabId) {
  if (tabId !== undefined) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.groupId !== groupId) throw new Error('The tab changed groups.');
  }
  await chrome.tabGroups.update(groupId, changes);
  await dismiss();
}

async function renameTabGroup(tabId) {
  renameGroup(await getTabGroup(tabId), tabId);
}

function renameGroup(group, tabId) {
  enterStep(
    'Rename group',
    'Enter a group name…',
    (query) => {
      const title = query.trim();
      return [
        command('Save group name', title || 'Clear the group name', () =>
          updateGroup(group.id, { title }, tabId),
        ),
      ];
    },
    { initialQuery: group.title ?? '' },
  );
  search.select();
}

async function chooseTabGroupColor(tabId) {
  chooseGroupColor(await getTabGroup(tabId), tabId);
}

function chooseGroupColor(group, tabId) {
  const colors = Object.keys(groupColors).sort(
    (a, b) => Number(b === group.color) - Number(a === group.color),
  );
  enterStep(
    'Group color',
    'Find a color…',
    (query) =>
      filterRows(
        colors.map((color) =>
          command(
            color[0].toUpperCase() + color.slice(1),
            color === group.color ? 'Current color' : '',
            () => updateGroup(group.id, { color }, tabId),
            { swatch: groupColors[color] },
          ),
        ),
        query,
      ),
    { emptyText: 'No matching colors' },
  );
}

async function foldTabGroup(tabId) {
  const group = await getTabGroup(tabId);
  await updateGroup(group.id, { collapsed: true }, tabId);
}

async function groupTabIds(group, tabId) {
  const members = await chrome.tabs.query({ groupId: group.id, windowId: group.windowId });
  const ids = members.map((tab) => tab.id);
  if (tabId !== undefined && !ids.includes(tabId)) throw new Error('The tab changed groups.');
  if (!ids.length) throw new Error('The group has no open tabs.');
  return ids;
}

async function ungroupTabGroup(tabId) {
  await ungroupGroup(await getTabGroup(tabId), tabId);
}

async function ungroupGroup(group, tabId) {
  await chrome.tabs.ungroup(await groupTabIds(group, tabId));
  await dismiss();
}

async function deleteTabGroup(tabId) {
  await deleteGroup(await getTabGroup(tabId), tabId);
}

async function deleteGroup(group, tabId) {
  await chrome.tabs.remove(await groupTabIds(group, tabId));
  await dismiss();
}

async function ungroupTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) {
    tabs = tabs.map((item) => (item.id === tabId ? tab : item));
    render(selected);
    return;
  }
  await chrome.tabs.ungroup(tabId);
  await dismiss();
}

function openDestination(action, groupId) {
  return completeBrowserAction({ type: 'palette-open-tab', action, groupId });
}

function render(index = 0) {
  const step = steps.at(-1);
  previousTab = findPreviousTab();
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
    mainSearch && activePrefix ? (activeFilter?.prefix ?? launchHost(mainSearch)) : '';
  path.hidden = !step && !prefixLabel;
  path.classList.toggle('search-pill', Boolean(activeFilter || prefixLabel));
  path.textContent = choosingAction ? `${checkedTabs.size} selected` : (step?.title ?? prefixLabel);
  path.title = path.textContent;
  search.placeholder =
    step?.placeholder ??
    (activeFilter ? filterPlaceholder(activeFilter) : prefixLabel ? 'Search…' : mainPlaceholder);
  entries = step ? step.getRows(search.value) : currentRows(mainSearch);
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
      if (parsed.scope || launchHost(parsed)) {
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
  if (event.isComposing || busy) return;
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
