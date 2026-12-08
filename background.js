import { defaultPreferences } from "./preferences.js";
import { manageSplit } from "./split-view.js";

const paletteUrl = chrome.runtime.getURL("palette.html");
const paletteActions = new Set([
  "palette-switch-tab",
  "palette-open-tab",
  "palette-print",
  "palette-hard-reload",
  "palette-split-view",
]);
const toolbarPreference = { alwaysTopRight: defaultPreferences.alwaysTopRight };
let actionQueue = Promise.resolve();

function queueAction(run) {
  actionQueue = actionQueue.catch(() => {}).then(run);
  actionQueue.catch((error) => console.error("Spot Tab action failed", error));
}

function launchPalette(tab) {
  queueAction(() => openPalette(tab));
}

function updateDefaultPopup() {
  queueAction(async () => {
    const { alwaysTopRight } = await chrome.storage.local.get(toolbarPreference);
    await chrome.action.setPopup({ popup: alwaysTopRight ? "palette.html" : "" });
  });
}

// executeScript serializes this function, so it must be self-contained.
function mountOverlay(url) {
  if (globalThis.spotTabDismiss) {
    globalThis.spotTabDismiss();
    return "closed";
  }

  const previousFocus = document.activeElement;
  const token = new URL(url).searchParams.get("token");
  let ready;
  const mounted = new Promise((resolve) => {
    ready = resolve;
  });
  const timeout = setTimeout(() => {
    ready("blocked");
    close();
  }, 1800);
  const host = document.createElement("div");
  host.popover = "manual";
  const styles = {
    all: "initial",
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    margin: "0",
    padding: "0",
    border: "0",
    display: "grid",
    "place-items": "start center",
    background: "transparent",
    "box-sizing": "border-box",
    "z-index": "2147483647",
  };
  for (const [name, value] of Object.entries(styles))
    host.style.setProperty(name, value, "important");
  const shadow = host.attachShadow({ mode: "closed" });
  const frame = document.createElement("iframe");
  const top = "min(20dvh, max(12px, calc(100dvh - 420px)))";
  const availableHeight = `calc(100dvh - ${top} - 12px)`;
  let sizeRevision = 0;
  frame.title = "Spot Tab";
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText =
    `width:min(620px,calc(100vw - 24px));height:min(404px,${availableHeight});` +
    `margin-top:${top};border:0;border-radius:23px;` +
    "backdrop-filter:blur(9px) brightness(.66) saturate(110%);" +
    "box-shadow:0 24px 58px #0006,0 2px 10px #0005;";
  frame.src = url;
  // A cross-origin frame cannot take focus itself, so the page focuses it once it loads.
  frame.addEventListener("load", () => frame.focus());
  shadow.append(frame);

  function close() {
    clearTimeout(timeout);
    ready("closed");
    chrome.runtime.onMessage.removeListener(onMessage);
    chrome.runtime
      .sendMessage({ type: "overlay-detached", token })
      .catch(() => {});
    host.remove();
    delete globalThis.spotTabDismiss;
    if (previousFocus instanceof HTMLElement)
      previousFocus.focus({ preventScroll: true });
  }

  function onMessage(message) {
    if (message.type === "dismiss-overlay" && message.token === token) close();
    if (message.type === "overlay-ready" && message.token === token) {
      clearTimeout(timeout);
      ready("opened");
      frame.focus();
    }
    if (
      message.type === "overlay-size" &&
      message.token === token &&
      message.revision > sizeRevision
    ) {
      sizeRevision = message.revision;
      frame.style.height = `min(${Math.max(110, Math.min(404, message.height))}px, ${availableHeight})`;
    }
  }

  globalThis.spotTabDismiss = close;
  chrome.runtime.onMessage.addListener(onMessage);
  host.addEventListener("mousedown", (event) => {
    if (event.composedPath()[0] === host) close();
  });
  document.documentElement.append(host);
  host.showPopover?.();
  frame.focus();
  return mounted;
}

async function openPalette(tab) {
  const [active] = tab
    ? [tab]
    : await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!active) return;

  const { alwaysTopRight } = await chrome.storage.local.get(toolbarPreference);
  if (alwaysTopRight) {
    await chrome.action.setPopup({ popup: "palette.html" });
    await openToolbarPopup(active);
    return;
  }

  // Bind the web-accessible overlay to a temporary session for this tab.
  const token = crypto.randomUUID();
  const url = new URL(paletteUrl);
  url.searchParams.set("token", token);
  const launch = { tabId: active.id, windowId: active.windowId, overlay: true };
  const key = `palette:${token}`;
  await chrome.storage.session.set({ [key]: launch });

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: active.id },
      func: mountOverlay,
      args: [url.href],
    });
    if (result.result === "opened") return;
    if (result.result === "closed") {
      await chrome.storage.session.remove(key);
      return;
    }
  } catch {
    // Browser pages and sites that block injection use the toolbar popup.
  }
  await chrome.storage.session.remove(key);

  await chrome.action.setPopup({ tabId: active.id, popup: "palette.html" });
  await openToolbarPopup(active);
}

async function openToolbarPopup(active) {
  try {
    await chrome.action.openPopup({ windowId: active.windowId });
  } catch {
    // Browsers without openPopup still support opening it from the toolbar.
    await chrome.action.setTitle({
      tabId: active.id,
      title: "Click to open Spot Tab on this page",
    });
  }
}

async function openDestination(windowId, action, groupId) {
  const group =
    groupId === undefined ? undefined : await chrome.tabGroups.get(groupId);
  let tab;
  try {
    tab = await chrome.tabs.create({
      windowId: group?.windowId ?? windowId,
      active: false,
    });
    if (group) await chrome.tabs.group({ groupId, tabIds: tab.id });
    await chrome.tabs.update(tab.id, { active: true, url: action.url });
    if (action.query)
      await chrome.search.query({ tabId: tab.id, text: action.query });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch (error) {
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

function websiteOrigin(url) {
  return /^https?:\/\//i.test(url ?? "") ? new URL(url).origin : undefined;
}

async function hardReload(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const origin = websiteOrigin(tab.url);
  if (!origin) throw new Error("Hard reload with cache clearing is available on websites.");

  await chrome.browsingData.removeCache({ origins: [origin] });
  const current = await chrome.tabs.get(tabId);
  if (current.url !== tab.url || (current.pendingUrl && current.pendingUrl !== tab.url)) {
    throw new Error("The site cache was cleared, but the tab navigated before it could reload.");
  }
  await chrome.tabs.reload(tabId, { bypassCache: true });
}

async function printTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      globalThis.spotTabDismiss?.();
      setTimeout(() => window.print(), 0);
    },
  });
}

async function runPaletteAction(message, launch) {
  switch (message.type) {
    case "palette-switch-tab": {
      const tab = await chrome.tabs.update(message.tabId, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      break;
    }
    case "palette-open-tab":
      await openDestination(launch.windowId, message.action, message.groupId);
      break;
    case "palette-print":
      await printTab(launch.tabId);
      break;
    case "palette-hard-reload":
      await hardReload(launch.tabId);
      break;
    case "palette-split-view":
      await manageSplit(launch, message);
      break;
  }
  return { ok: true };
}

async function paletteMessage(message, sender) {
  if (
    message.type === "overlay-detached" &&
    sender.frameId === 0 &&
    sender.tab
  ) {
    const key = `palette:${message.token}`;
    const { [key]: launch } = await chrome.storage.session.get(key);
    if (launch?.overlay && launch.tabId === sender.tab.id)
      await chrome.storage.session.remove(key);
    return;
  }

  if (sender.url === paletteUrl && !sender.tab) {
    if (message.type === "palette-init") {
      const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      if (tab) return { tabId: tab.id, windowId: tab.windowId, overlay: false };
    }
    if (paletteActions.has(message.type)) {
      return runPaletteAction(message, { tabId: message.sourceTabId, windowId: message.windowId });
    }
    return;
  }

  if (!sender.url?.startsWith(paletteUrl + "?")) return;
  const token = new URL(sender.url).searchParams.get("token");
  const key = `palette:${token}`;
  const { [key]: launch } = await chrome.storage.session.get(key);
  if (!launch || sender.tab?.id !== launch.tabId || !sender.frameId) return;

  if (message.type === "palette-init") {
    chrome.tabs
      .sendMessage(
        launch.tabId,
        { type: "overlay-ready", token },
        { frameId: 0 },
      )
      .catch(() => {});
    return launch;
  }
  if (message.type === "palette-size") {
    const { height, revision } = message;
    await chrome.tabs
      .sendMessage(
        launch.tabId,
        { type: "overlay-size", token, height, revision },
        { frameId: 0 },
      )
      .catch(() => {});
  }
  if (message.type === "palette-close") {
    await chrome.storage.session.remove(key);
    await chrome.tabs
      .sendMessage(
        launch.tabId,
        { type: "dismiss-overlay", token },
        { frameId: 0 },
      )
      .catch(() => {});
  }
  if (paletteActions.has(message.type)) {
    return runPaletteAction(message, launch);
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    !paletteActions.has(message.type) && ![
      "palette-init",
      "palette-close",
      "palette-size",
      "overlay-detached",
    ].includes(message.type)
  )
    return;
  paletteMessage(message, sender).then(respond, (error) =>
    respond({ error: error.message }),
  );
  return true;
});
async function forgetTab(tabId) {
  const records = await chrome.storage.session.get(null);
  const keys = Object.entries(records)
    .filter(([key, data]) => key.startsWith("palette:") && data.tabId === tabId)
    .map(([key]) => key);
  await chrome.storage.session.remove(keys);
}
chrome.tabs.onRemoved.addListener((tabId) => {
  forgetTab(tabId).catch(() => {});
});
chrome.runtime.onStartup.addListener(updateDefaultPopup);
chrome.runtime.onInstalled.addListener(updateDefaultPopup);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.alwaysTopRight) updateDefaultPopup();
});
chrome.action.onClicked.addListener(launchPalette);
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-spot-tab") launchPalette(tab);
});
