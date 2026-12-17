import { mountOverlay } from './overlay.js';
import { defaultPreferences } from './preferences.js';
import { manageSplit } from './split-view.js';
import { isPaletteTab, runBatchTabAction } from './tab-actions.js';

const palettePath = 'src/html/palette.html';
const paletteUrl = chrome.runtime.getURL(palettePath);
const paletteActions = new Set([
  'palette-switch-tab',
  'palette-open-tab',
  'palette-print',
  'palette-scroll',
  'palette-hard-reload',
  'palette-split-view',
  'palette-batch-tabs',
]);
const toolbarPreference = { alwaysTopRight: defaultPreferences.alwaysTopRight };
let actionQueue = Promise.resolve();
let tabHistoryQueue = Promise.resolve();

function queueAction(run) {
  actionQueue = actionQueue.catch(() => {}).then(run);
  actionQueue.catch((error) => console.error('Spot Tab action failed', error));
}

function updateTabHistory(windowId, update) {
  const key = `recent-tabs:${windowId}`;
  tabHistoryQueue = tabHistoryQueue
    .then(async () => {
      const { [key]: recent = [] } = await chrome.storage.session.get(key);
      const next = update(recent);
      if (next.length) await chrome.storage.session.set({ [key]: next });
      else if (recent.length) await chrome.storage.session.remove(key);
    })
    .catch((error) => console.error('Spot Tab could not update tab history', error));
}

async function paletteLaunch(launch) {
  await tabHistoryQueue;
  const key = `recent-tabs:${launch.windowId}`;
  const { [key]: recentTabIds = [] } = await chrome.storage.session.get(key);
  return { ...launch, recentTabIds };
}

function launchPalette(tab) {
  queueAction(() => openPalette(tab));
}

function updateDefaultPopup() {
  queueAction(async () => {
    const { alwaysTopRight } = await chrome.storage.local.get(toolbarPreference);
    await chrome.action.setPopup({ popup: alwaysTopRight ? palettePath : '' });
  });
}

function handleInstalled({ reason, previousVersion }) {
  updateDefaultPopup();
  if (reason !== 'update' || !previousVersion) return;
  if (previousVersion === chrome.runtime.getManifest().version) return;
  queueAction(() => chrome.tabs.create({ url: chrome.runtime.getURL('src/html/whats-new.html') }));
}

async function openPalette(tab) {
  const [active] = tab ? [tab] : await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!active) return;

  const { alwaysTopRight } = await chrome.storage.local.get(toolbarPreference);
  if (alwaysTopRight) {
    await chrome.action.setPopup({ popup: palettePath });
    await openToolbarPopup(active);
    return;
  }

  // Bind the web-accessible overlay to a temporary session for this tab.
  const token = crypto.randomUUID();
  const url = new URL(paletteUrl);
  url.searchParams.set('token', token);
  const launch = { tabId: active.id, windowId: active.windowId, overlay: true };
  const key = `palette:${token}`;
  await chrome.storage.session.set({ [key]: launch });

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: active.id },
      func: mountOverlay,
      args: [url.href],
    });
    if (result.result === 'opened') return;
    if (result.result === 'closed') {
      await chrome.storage.session.remove(key);
      return;
    }
  } catch {
    // Browser pages and sites that block injection use the toolbar popup.
  }
  await chrome.storage.session.remove(key);

  await chrome.action.setPopup({ tabId: active.id, popup: palettePath });
  await openToolbarPopup(active);
}

async function openToolbarPopup(active) {
  try {
    await chrome.action.openPopup({ windowId: active.windowId });
  } catch {
    // Browsers without openPopup still support opening it from the toolbar.
    await chrome.action.setTitle({
      tabId: active.id,
      title: 'Click to open Spot Tab on this page',
    });
  }
}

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

async function runPaletteAction(message, launch) {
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

async function paletteMessage(message, sender) {
  if (message.type === 'overlay-detached' && sender.frameId === 0 && sender.tab) {
    const key = `palette:${message.token}`;
    const { [key]: launch } = await chrome.storage.session.get(key);
    if (launch?.overlay && launch.tabId === sender.tab.id) await chrome.storage.session.remove(key);
    return;
  }

  if (sender.url === paletteUrl && !sender.tab) {
    if (message.type === 'palette-init') {
      const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      if (tab) return paletteLaunch({ tabId: tab.id, windowId: tab.windowId, overlay: false });
    }
    if (paletteActions.has(message.type)) {
      return runPaletteAction(message, { tabId: message.sourceTabId, windowId: message.windowId });
    }
    return;
  }

  if (!sender.url?.startsWith(paletteUrl + '?')) return;
  const token = new URL(sender.url).searchParams.get('token');
  const key = `palette:${token}`;
  const { [key]: launch } = await chrome.storage.session.get(key);
  if (!launch || sender.tab?.id !== launch.tabId || !sender.frameId) return;

  if (message.type === 'palette-init') return paletteLaunch(launch);
  if (message.type === 'palette-size') {
    const { height, revision } = message;
    await chrome.tabs
      .sendMessage(launch.tabId, { type: 'overlay-size', token, height, revision }, { frameId: 0 })
      .catch(() => {});
  }
  if (message.type === 'palette-close') {
    await chrome.storage.session.remove(key);
    await chrome.tabs
      .sendMessage(launch.tabId, { type: 'dismiss-overlay', token }, { frameId: 0 })
      .catch(() => {});
  }
  if (paletteActions.has(message.type)) {
    return runPaletteAction(message, launch);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    !paletteActions.has(message.type) &&
    !['palette-init', 'palette-close', 'palette-size', 'overlay-detached'].includes(message.type)
  )
    return;
  paletteMessage(message, sender).then(respond, (error) => respond({ error: error.message }));
  return true;
});
async function forgetTab(tabId) {
  const records = await chrome.storage.session.get(null);
  const keys = Object.entries(records)
    .filter(([key, data]) => key.startsWith('palette:') && data.tabId === tabId)
    .map(([key]) => key);
  await chrome.storage.session.remove(keys);
}
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  updateTabHistory(windowId, (recent) => [tabId, ...recent.filter((id) => id !== tabId)]);
});
chrome.tabs.onDetached.addListener((tabId, { oldWindowId }) => {
  updateTabHistory(oldWindowId, (recent) => recent.filter((id) => id !== tabId));
});
chrome.tabs.onRemoved.addListener((tabId, { windowId, isWindowClosing }) => {
  if (!isWindowClosing) updateTabHistory(windowId, (recent) => recent.filter((id) => id !== tabId));
  forgetTab(tabId).catch(() => {});
});
chrome.windows.onRemoved.addListener((windowId) => updateTabHistory(windowId, () => []));
chrome.runtime.onStartup.addListener(updateDefaultPopup);
chrome.runtime.onInstalled.addListener(handleInstalled);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.alwaysTopRight) updateDefaultPopup();
});
chrome.action.onClicked.addListener(launchPalette);
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-spot-tab') launchPalette(tab);
});
