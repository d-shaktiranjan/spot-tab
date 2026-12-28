// executeScript serializes this function, so it must be self-contained.
export function mountOverlay(url, blurBackground) {
  if (globalThis.spotTabDismiss) {
    globalThis.spotTabDismiss();
    return 'closed';
  }

  const previousFocus = document.activeElement;
  const token = new URL(url).searchParams.get('token');
  let ready;
  const mounted = new Promise((resolve) => {
    ready = resolve;
  });
  const timeout = setTimeout(() => {
    ready('blocked');
    close();
  }, 1800);
  const host = document.createElement('div');
  host.popover = 'manual';
  const styles = {
    all: 'initial',
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    margin: '0',
    padding: '0',
    border: '0',
    display: 'grid',
    'place-items': 'start center',
    background: 'transparent',
    'touch-action': 'pinch-zoom',
    'box-sizing': 'border-box',
    'z-index': '2147483647',
  };
  for (const [name, value] of Object.entries(styles))
    host.style.setProperty(name, value, 'important');
  const shadow = host.attachShadow({ mode: 'closed' });
  const backdrop = blurBackground ? document.createElement('div') : null;
  if (backdrop) {
    backdrop.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    shadow.append(backdrop);
  }
  const frame = document.createElement('iframe');
  const top = 'min(20dvh, max(12px, calc(100dvh - 420px)))';
  const availableHeight = `calc(100dvh - ${top} - 12px)`;
  let sizeRevision = 0;
  let shown = false;
  frame.title = 'Spot Tab';
  frame.allow = 'clipboard-write';
  frame.referrerPolicy = 'no-referrer';
  frame.style.cssText =
    `position:relative;width:min(620px,calc(100vw - 24px));height:${availableHeight};` +
    `margin-top:${top};border:0;border-radius:23px;` +
    'backdrop-filter:blur(9px) brightness(.66) saturate(110%);' +
    'box-shadow:0 24px 58px #0006,0 2px 10px #0005;' +
    // The frame loads unseen: only the palette knows its height, and it reports it once it has
    // rendered. Opacity, unlike visibility or display, keeps the frame focusable meanwhile.
    'opacity:0;';
  frame.src = url;
  // A cross-origin frame cannot take focus itself, so the page focuses it once it loads.
  frame.addEventListener('load', () => frame.focus());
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
    if (message.token !== token) return;
    if (message.type === 'dismiss-overlay') close();
    if (message.type === 'overlay-size' && message.revision > sizeRevision) {
      sizeRevision = message.revision;
      frame.style.height = `min(${message.height}px, ${availableHeight})`;
      // The first size means the palette has rendered: show it at its real height.
      if (!shown) {
        shown = true;
        clearTimeout(timeout);
        if (backdrop) backdrop.style.backdropFilter = 'blur(3px)';
        frame.style.opacity = '';
        ready('opened');
        frame.focus();
      }
    }
  }

  globalThis.spotTabDismiss = close;
  chrome.runtime.onMessage.addListener(onMessage);
  host.addEventListener('mousedown', (event) => {
    if (event.composedPath()[0] === host) close();
  });
  host.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
  document.documentElement.append(host);
  host.showPopover?.();
  frame.focus();
  return mounted;
}
