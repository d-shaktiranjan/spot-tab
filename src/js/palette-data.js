import { getTabHost, webUrl } from './search.js';
import { isPaletteTab } from './tab-actions.js';

// The tabGroups API exposes color names. The browser renders the selected color in its own theme.
export const groupColors = {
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
export function label(tab) {
  return tab.title || tab.url || 'Untitled tab';
}

export function findPreviousTab(tabs, sourceWindowId, sourceTabId, recentTabIds) {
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

export function groupTitle(group) {
  return group.title || 'Unnamed group';
}

export function command(title, description, run, details = {}) {
  return { title, description, run, ...details };
}

export function filterRows(rows, query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const text = `${row.title} ${row.description || ''} ${row.searchKeywords || ''}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function launchHost({ scope, query }, keywords) {
  if (scope || !query || query.toLowerCase() === 'new') return '';
  const [key, ...words] = query.split(/\s+/);
  const keyword = keywords.find((item) => item.key === key.toLowerCase());
  const url = keyword && webUrl(keyword.url, words.join(' '));
  return url ? getTabHost({ url }) : '';
}

export function filterPlaceholder({ resultType }) {
  return `Find ${resultType === 'action' ? 'an' : 'a'} ${resultType}…`;
}

export function visibleTabSnapshot(windows, allTabs, allGroups, privateWindow, sourceWindowId) {
  const visibleWindows = new Set(
    windows.filter((window) => window.incognito === privateWindow).map((window) => window.id),
  );
  const tabs = allTabs
    .filter((tab) => visibleWindows.has(tab.windowId) && !isPaletteTab(tab))
    .sort(
      (a, b) =>
        Number(b.windowId === sourceWindowId) - Number(a.windowId === sourceWindowId) ||
        a.windowId - b.windowId ||
        a.index - b.index,
    );
  const groups = allGroups.filter((group) => visibleWindows.has(group.windowId));
  return { visibleWindows, tabs, groups };
}
