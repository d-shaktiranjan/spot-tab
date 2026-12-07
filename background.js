const paletteUrl = chrome.runtime.getURL('palette.html');
let opening = Promise.resolve();

function launch(tab) {
  opening = opening.catch(() => {}).then(() => openPalette(tab));
  opening.catch(error => console.error('Could not open Spot Tab', error));
}

function mountOverlay(url) {
  if (globalThis.spotTabDismiss) {
    globalThis.spotTabDismiss();
    return 'closed';
  }

  const previousFocus = document.activeElement;
  const token = new URL(url).searchParams.get('token');
  let ready;
  const mounted = new Promise(resolve => { ready = resolve; });
  const timeout = setTimeout(() => {
    ready('blocked');
    close();
  }, 1800);
  const host = document.createElement('div');
  host.popover = 'manual';
  const styles = {
    all: 'initial', position: 'fixed', inset: '0', width: '100%', height: '100%',
    margin: '0', padding: '0', border: '0', display: 'grid',
    'place-items': 'start center', background: '#10101237', 'box-sizing': 'border-box',
    'z-index': '2147483647'
  };
  for (const [name, value] of Object.entries(styles)) host.style.setProperty(name, value, 'important');
  const shadow = host.attachShadow({ mode: 'closed' });
  const frame = document.createElement('iframe');
  let sizeRevision = 0;
  frame.title = 'Spot Tab';
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText = 'width:min(620px,calc(100vw - 24px));height:min(404px,calc(100vh - 36px));' +
    'margin-top:min(16vh,max(12px,calc(100vh - 420px)));border:0;border-radius:15px;' +
    'box-shadow:0 18px 64px #0008;background:#191920;';
  frame.src = url;
  shadow.append(frame);

  function close() {
    clearTimeout(timeout);
    ready('closed');
    chrome.runtime.onMessage.removeListener(onMessage);
    chrome.runtime.sendMessage({ type: 'overlay-detached', token }).catch(() => {});
    host.remove();
    delete globalThis.spotTabDismiss;
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  }

  function onMessage(message) {
    if (message.type === 'dismiss-overlay') close();
    if (message.type === 'overlay-ready' && message.token === token) {
      clearTimeout(timeout);
      ready('opened');
    }
    if (message.type === 'overlay-size' && message.token === token && message.revision > sizeRevision) {
      sizeRevision = message.revision;
      frame.style.height = `min(${Math.max(110, Math.min(404, message.height))}px, calc(100vh - 36px))`;
    }
  }

  globalThis.spotTabDismiss = close;
  chrome.runtime.onMessage.addListener(onMessage);
  host.addEventListener('mousedown', event => {
    if (event.composedPath()[0] === host) close();
  });
  document.documentElement.append(host);
  host.showPopover?.();
  frame.focus();
  return mounted;
}

async function openPalette(tab) {
  const [active] = tab ? [tab] : await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!active) return;
  if (isPaletteTab(active)) {
    await chrome.tabs.remove(active.id);
    return;
  }

  const token = crypto.randomUUID();
  const url = new URL(paletteUrl);
  url.searchParams.set('token', token);
  const launch = { tabId: active.id, windowId: active.windowId, overlay: true };
  const key = `palette:${token}`;
  await chrome.storage.session.set({ [key]: launch });

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: active.id }, func: mountOverlay, args: [url.href]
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

  try {
    await chrome.action.openPopup({ windowId: active.windowId });
  } catch {
    // Older browsers can still show the palette in the current browser window.
    const fallback = await chrome.tabs.create({ windowId: active.windowId, active: false });
    const fallbackToken = crypto.randomUUID();
    const fallbackKey = `palette:${fallbackToken}`;
    url.searchParams.set('token', fallbackToken);
    try {
      await chrome.storage.session.set({
        [fallbackKey]: { ...launch, overlay: false, paletteTabId: fallback.id }
      });
      await chrome.tabs.update(fallback.id, { active: true, url: url.href });
    } catch (error) {
      await chrome.tabs.remove(fallback.id).catch(() => {});
      await chrome.storage.session.remove(fallbackKey);
      throw error;
    }
  }
}

function isPaletteTab(tab) {
  return (tab.pendingUrl || tab.url)?.startsWith(paletteUrl + '?');
}

async function openDestination(windowId, action, groupId) {
  const group = groupId === undefined ? undefined : await chrome.tabGroups.get(groupId);
  let tab;
  try {
    tab = await chrome.tabs.create({ windowId: group?.windowId ?? windowId, active: false });
    if (group) await chrome.tabs.group({ groupId, tabIds: tab.id });
    await chrome.tabs.update(tab.id, { active: true, url: action.url });
    if (action.query) await chrome.search.query({ tabId: tab.id, text: action.query });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

async function runPaletteAction(message, launch) {
  if (message.type === 'palette-switch-tab') {
    const tab = await chrome.tabs.update(message.tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await openDestination(launch.windowId, message.action, message.groupId);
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
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tab) return { tabId: tab.id, windowId: tab.windowId, toolbar: true };
    }
    if (message.type === 'palette-switch-tab' || message.type === 'palette-open-tab') {
      return runPaletteAction(message, { windowId: message.windowId });
    }
    return;
  }

  if (!sender.url?.startsWith(paletteUrl + '?')) return;
  const token = new URL(sender.url).searchParams.get('token');
  const key = `palette:${token}`;
  const { [key]: launch } = await chrome.storage.session.get(key);
  if (!launch || (launch.overlay ? sender.tab?.id !== launch.tabId || sender.frameId === 0 :
    sender.tab?.id !== launch.paletteTabId || sender.frameId !== 0)) return;

  if (message.type === 'palette-init') {
    if (launch.overlay) {
      chrome.tabs.sendMessage(launch.tabId, { type: 'overlay-ready', token }, { frameId: 0 }).catch(() => {});
    }
    return launch;
  }
  if (message.type === 'palette-size' && launch.overlay) {
    const { height, revision } = message;
    await chrome.tabs.sendMessage(launch.tabId, { type: 'overlay-size', token, height, revision },
      { frameId: 0 }).catch(() => {});
  }
  if (message.type === 'palette-close') {
    await chrome.storage.session.remove(key);
    if (launch.overlay) await chrome.tabs.sendMessage(launch.tabId, { type: 'dismiss-overlay' }).catch(() => {});
    else await chrome.tabs.remove(launch.paletteTabId).catch(() => {});
  }
  if (message.type === 'palette-switch-tab' || message.type === 'palette-open-tab') {
    return runPaletteAction(message, launch);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['palette-init', 'palette-close', 'palette-size', 'palette-switch-tab', 'palette-open-tab',
    'overlay-detached'].includes(message.type)) return;
  paletteMessage(message, sender).then(respond, error => respond({ error: error.message }));
  return true;
});
async function forgetTab(tabId) {
  const records = await chrome.storage.session.get(null);
  const keys = Object.entries(records).filter(([key, data]) =>
    key.startsWith('palette:') && (data.paletteTabId === tabId || (data.overlay && data.tabId === tabId))
  ).map(([key]) => key);
  await chrome.storage.session.remove(keys);
}
chrome.tabs.onRemoved.addListener(tabId => {
  forgetTab(tabId).catch(() => {});
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-spot-tab') launch(tab);
});
