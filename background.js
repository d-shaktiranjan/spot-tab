const paletteUrl = chrome.runtime.getURL('palette.html');
const fallbackKey = chrome.extension.inIncognitoContext ? 'privatePaletteWindow' : 'paletteWindow';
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
  const source = tab
    ? await chrome.windows.get(tab.windowId).catch(() => chrome.windows.getLastFocused())
    : await chrome.windows.getLastFocused();
  const { [fallbackKey]: savedId } = await chrome.storage.session.get(fallbackKey);
  const existing = savedId === undefined ? null :
    await chrome.windows.get(savedId, { populate: true }).catch(() => null);
  if (existing?.tabs?.some(item => (item.pendingUrl || item.url)?.startsWith(paletteUrl + '?'))) {
    if (source.id === savedId) await chrome.windows.remove(savedId);
    else await chrome.windows.update(savedId, { focused: true });
    return;
  }

  const active = tab ?? (await chrome.tabs.query({ windowId: source.id, active: true }))[0];
  let token = crypto.randomUUID();
  const url = new URL(paletteUrl);
  url.searchParams.set('token', token);
  const launch = { tabId: active?.id, windowId: source.id, overlay: true };
  let key = `palette:${token}`;
  await chrome.storage.session.set({ [key]: launch });

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: active.id }, func: mountOverlay, args: [url.href]
    });
    if (result.result === 'opened') return;
    await chrome.storage.session.remove(key);
    if (result.result === 'closed') return;
  } catch {
    // Internal pages and sites where injection is blocked use the same palette in a window.
    await chrome.storage.session.remove(key);
  }

  token = crypto.randomUUID();
  key = `palette:${token}`;
  url.searchParams.set('token', token);
  await chrome.storage.session.set({ [key]: { ...launch, overlay: false } });
  const width = 620;
  const height = 454;
  try {
    const palette = await chrome.windows.create({
      url: url.href, type: 'popup', focused: true, incognito: source.incognito, width, height,
      left: Math.round(source.left + (source.width - width) / 2),
      top: Math.round(source.top + (source.height - height) / 2)
    });
    await chrome.storage.session.set({ [fallbackKey]: palette.id });
  } catch (error) {
    await chrome.storage.session.remove(key);
    throw error;
  }
}

async function paletteMessage(message, sender) {
  if (message.type === 'overlay-detached' && sender.frameId === 0 && sender.tab) {
    const key = `palette:${message.token}`;
    const { [key]: launch } = await chrome.storage.session.get(key);
    if (launch?.overlay && launch.tabId === sender.tab.id) await chrome.storage.session.remove(key);
    return;
  }

  if (!sender.url?.startsWith(paletteUrl + '?')) return;
  const token = new URL(sender.url).searchParams.get('token');
  const key = `palette:${token}`;
  const { [key]: launch } = await chrome.storage.session.get(key);
  if (!launch || (launch.overlay ? sender.tab?.id !== launch.tabId || sender.frameId === 0 :
    sender.tab?.windowId === launch.windowId || sender.frameId !== 0)) return;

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
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!['palette-init', 'palette-close', 'palette-size', 'overlay-detached'].includes(message.type)) return;
  paletteMessage(message, sender).then(respond, () => respond());
  return true;
});
async function forgetTab(tabId) {
  const records = await chrome.storage.session.get(null);
  const keys = Object.entries(records).filter(([key, data]) =>
    key.startsWith('palette:') && data.tabId === tabId
  ).map(([key]) => key);
  await chrome.storage.session.remove(keys);
}
chrome.tabs.onRemoved.addListener(tabId => {
  forgetTab(tabId).catch(() => {});
});
chrome.action.onClicked.addListener(launch);
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-spot-tab') launch(tab);
});
