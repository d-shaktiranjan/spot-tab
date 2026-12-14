const zoomLevels = [
  0.25,
  1 / 3,
  0.5,
  2 / 3,
  0.75,
  0.8,
  0.9,
  1,
  1.1,
  1.25,
  1.5,
  1.75,
  2,
  2.5,
  3,
  4,
  5,
];
const overlayUrlPrefix = new URL('../html/palette.html', import.meta.url).href + '?';

export function isPaletteTab(tab) {
  return (tab.pendingUrl || tab.url)?.startsWith(overlayUrlPrefix);
}

export const batchTabActions = {
  reload: { title: 'Reload tabs', run: (tab) => chrome.tabs.reload(tab.id) },
  duplicate: { title: 'Duplicate tabs', run: (tab) => chrome.tabs.duplicate(tab.id) },
  mute: {
    title: 'Mute tabs',
    applies: (tab) => !tab.mutedInfo?.muted,
    run: (tab) => chrome.tabs.update(tab.id, { muted: true }),
  },
  unmute: {
    title: 'Unmute tabs',
    applies: (tab) => Boolean(tab.mutedInfo?.muted),
    run: (tab) => chrome.tabs.update(tab.id, { muted: false }),
  },
  pin: {
    title: 'Pin tabs',
    applies: (tab) => !tab.pinned,
    run: (tab) => chrome.tabs.update(tab.id, { pinned: true }),
  },
  unpin: {
    title: 'Unpin tabs',
    applies: (tab) => tab.pinned,
    run: (tab) => chrome.tabs.update(tab.id, { pinned: false }),
  },
  ungroup: {
    title: 'Remove tabs from groups',
    applies: (tab) => tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE,
    run: (tab) => chrome.tabs.ungroup(tab.id),
  },
  close: {
    title: 'Close tabs',
    destructive: true,
    run: (tab) => chrome.tabs.remove(tab.id),
  },
};

export async function runBatchTabAction(action, tabIds, sourceTabId) {
  if (
    !Object.hasOwn(batchTabActions, action) ||
    !Array.isArray(tabIds) ||
    !tabIds.length ||
    !tabIds.every((id) => Number.isInteger(id) && id >= 0)
  ) {
    throw new Error('Choose an action and at least one tab.');
  }

  const { applies, run } = batchTabActions[action];
  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const windowIds = new Set(
    windows
      .filter((window) => window.incognito === chrome.extension.inIncognitoContext)
      .map((window) => window.id),
  );
  const ids = new Set(tabIds);
  // Reloading or closing the source tab can destroy the overlay.
  if (ids.delete(sourceTabId)) ids.add(sourceTabId);

  const failedTabIds = [];
  for (const id of ids) {
    try {
      const tab = await chrome.tabs.get(id);
      if (!windowIds.has(tab.windowId) || isPaletteTab(tab)) {
        failedTabIds.push(id);
      } else if (!applies || applies(tab)) {
        await run(tab);
      }
    } catch {
      failedTabIds.push(id);
    }
  }
  return { ok: true, failedTabIds };
}

export async function changeTabZoom(tabId, direction) {
  let factor = 0;
  if (direction !== 0) {
    const current = await chrome.tabs.getZoom(tabId);
    const tolerance = 0.001;
    factor =
      direction > 0
        ? zoomLevels.find((level) => level > current + tolerance)
        : zoomLevels.findLast((level) => level < current - tolerance);
    if (factor === undefined) return false;
  }
  await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-tab' });
  await chrome.tabs.setZoom(tabId, factor);
  return true;
}

async function getTabAndWindowTabs(tabId, windowId) {
  const windowTabs = await chrome.tabs.query({ windowId });
  const current = windowTabs.find((tab) => tab.id === tabId);
  if (!current) throw new Error('The tab moved or closed.');
  return { current, windowTabs };
}

export async function reopenClosedTab() {
  const sessions = await chrome.sessions.getRecentlyClosed();
  const recent = sessions.find((session) => session.tab?.sessionId);
  if (!recent) throw new Error('No recently closed tabs to reopen.');
  await chrome.sessions.restore(recent.tab.sessionId);
}

export async function closeDuplicateTabs(tabId, windowId) {
  const { windowTabs } = await getTabAndWindowTabs(tabId, windowId);
  const candidates = windowTabs.filter((tab) => tab.url && !tab.pendingUrl && !isPaletteTab(tab));
  const keep = (tab) => tab.id === tabId || tab.pinned || tab.active;
  const seen = new Set(candidates.filter(keep).map((tab) => tab.url));
  const ids = [];
  for (const tab of candidates) {
    if (keep(tab)) continue;
    if (seen.has(tab.url)) ids.push(tab.id);
    else seen.add(tab.url);
  }
  if (ids.length) await chrome.tabs.remove(ids);
}

export async function closeTabsFrom(tabId, windowId, rightOnly) {
  const { current, windowTabs } = await getTabAndWindowTabs(tabId, windowId);
  const ids = windowTabs
    .filter(
      (tab) =>
        tab.id !== current.id &&
        !tab.pinned &&
        !isPaletteTab(tab) &&
        (!rightOnly || tab.index > current.index),
    )
    .map((tab) => tab.id);
  if (ids.length) await chrome.tabs.remove(ids);
}

export async function moveTab(tabId, windowId, direction, toEdge) {
  const { current, windowTabs } = await getTabAndWindowTabs(tabId, windowId);
  const ungrouped = chrome.tabGroups.TAB_GROUP_ID_NONE;
  const grouped = current.groupId !== ungrouped;
  const positions = windowTabs
    .filter((tab) => tab.pinned === current.pinned && (!grouped || tab.groupId === current.groupId))
    .sort((a, b) => a.index - b.index);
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
  if (!target || target === current) return false;
  await chrome.tabs.move(tabId, { index: target.index });
  return true;
}
