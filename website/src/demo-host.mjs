const dialog = document.querySelector('#demo');
const frame = document.querySelector('#demo-frame');
const preview = document.querySelector('#demo-preview');
let opener;

function open(event) {
  if (dialog.open) return;

  opener =
    event?.currentTarget instanceof HTMLButtonElement
      ? event.currentTarget
      : document.activeElement;
  dialog.removeAttribute('data-ready');
  dialog.showModal();
  frame.src = frame.dataset.src;
}

function close() {
  if (!dialog.open) return;
  dialog.close();
  dialog.removeAttribute('data-ready');
  frame.removeAttribute('src');
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
}

function handleShortcut(event) {
  const shortcut =
    (event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p';
  if (!shortcut) return;

  event.preventDefault();
  if (dialog.open) close();
  else open();
}

function getSourceFrame(source) {
  if (source === preview.contentWindow) return preview;
  if (source === frame.contentWindow) return frame;
  return null;
}

function resizeFrame(source, height) {
  source.style.setProperty('--demo-height', Math.max(0, height) + 'px');

  if (source === frame && dialog.open && !dialog.hasAttribute('data-ready')) {
    dialog.setAttribute('data-ready', '');
    frame.focus();
    frame.contentDocument?.querySelector('#search')?.focus();
  }
}

function handleMessage(event) {
  if (event.origin !== location.origin) return;

  const source = getSourceFrame(event.source);
  if (!source) return;

  const { type, height } = event.data ?? {};
  if (type === 'spot-tab-demo-size' && Number.isFinite(height)) {
    resizeFrame(source, height);
  } else if (source === frame && type === 'spot-tab-demo-close') {
    close();
  }
}

preview.addEventListener('load', () =>
  preview.contentWindow.postMessage({ type: 'spot-tab-demo-measure' }, location.origin),
);
document
  .querySelectorAll('[data-open-demo]')
  .forEach((button) => button.addEventListener('click', open));
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  close();
});
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) close();
});
document.addEventListener('keydown', handleShortcut);
window.addEventListener('message', handleMessage);
