import { manageSplit } from './split-view.js';
import { isPaletteTab, runBatchTabAction } from './tab-actions.js';

async function openDestination(windowId, action, groupId) {
  const group = groupId === undefined ? undefined : await chrome.tabGroups.get(groupId);
  let tab;
  try {
    tab = await chrome.tabs.create({
      windowId: group?.windowId ?? windowId,
      active: false,
    });
    if (group) await chrome.tabs.group({ groupId, tabIds: tab.id });
    await chrome.tabs.update(tab.id, { active: true, url: action.url });
    if (action.query) await chrome.search.query({ tabId: tab.id, text: action.query });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

function websiteOrigin(url) {
  return /^https?:\/\//i.test(url ?? '') ? new URL(url).origin : undefined;
}

async function hardReload(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const origin = websiteOrigin(tab.url);
  if (!origin) throw new Error('Hard reload with cache clearing is available on websites.');

  await chrome.browsingData.removeCache({ origins: [origin] });
  const current = await chrome.tabs.get(tabId);
  if (current.url !== tab.url || (current.pendingUrl && current.pendingUrl !== tab.url)) {
    throw new Error('The site cache was cleared, but the tab navigated before it could reload.');
  }
  await chrome.tabs.reload(tabId, { bypassCache: true });
}

async function printTab(tabId, dismissOverlay) {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [dismissOverlay],
    func: (dismissOverlay) => {
      if (dismissOverlay) globalThis.spotTabDismiss?.();
      setTimeout(() => window.print(), 0);
    },
  });
}

export async function runPaletteAction(message, launch) {
  const targetTabId = message.targetTabId ?? launch.tabId;
  switch (message.type) {
    case 'palette-switch-tab': {
      if (message.sameWindow) {
        const target = await chrome.tabs.get(message.tabId);
        if (target.windowId !== launch.windowId || isPaletteTab(target)) {
          throw new Error('The previous tab is no longer available in this window.');
        }
      }
      const tab = await chrome.tabs.update(message.tabId, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      break;
    }
    case 'palette-open-tab':
      await openDestination(launch.windowId, message.action, message.groupId);
      break;
    case 'palette-print':
      await printTab(targetTabId, targetTabId === launch.tabId);
      break;
    case 'palette-scroll':
      await chrome.scripting.executeScript({
        target: { tabId: targetTabId },
        args: [message.toBottom],
        func: (toBottom) => {
          const page = document.scrollingElement;
          if (page) window.scrollTo({ top: toBottom ? page.scrollHeight : 0, behavior: 'instant' });
        },
      });
      break;
    case 'palette-hard-reload':
      await hardReload(targetTabId);
      break;
    case 'palette-batch-tabs':
      return runBatchTabAction(message.action, message.tabIds, launch.tabId);
    case 'palette-split-view': {
      const activate = targetTabId === launch.tabId;
      const windowId = activate ? launch.windowId : (await chrome.tabs.get(targetTabId)).windowId;
      await manageSplit({ tabId: targetTabId, windowId, activate }, message);
      break;
    }
  }
  return { ok: true };
}
