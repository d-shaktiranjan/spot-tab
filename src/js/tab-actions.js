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

async function getSourceWindowTabs(tabId, windowId) {
  const windowTabs = await chrome.tabs.query({ windowId });
  const current = windowTabs.find((tab) => tab.id === tabId);
  if (!current) throw new Error('The tab that opened Spot Tab moved or closed.');
  return { current, windowTabs };
}

export async function closeTabsFrom(tabId, windowId, rightOnly) {
  const { current, windowTabs } = await getSourceWindowTabs(tabId, windowId);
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
  const { current, windowTabs } = await getSourceWindowTabs(tabId, windowId);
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
