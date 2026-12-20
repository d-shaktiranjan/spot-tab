const dialog = document.querySelector('#demo');
const frame = document.querySelector('#demo-frame');
const preview = document.querySelector('#demo-preview');
let opener;

function open(event) {
  if (dialog.open) return;
  opener = event?.currentTarget instanceof HTMLButtonElement ? event.currentTarget : document.activeElement;
  dialog.removeAttribute('data-ready');
  dialog.showModal();
  frame.src = frame.dataset.src;
}

function close() {
  if (dialog.open) dialog.close();
}

preview.addEventListener('load', () => preview.contentWindow.postMessage({ type: 'spot-tab-demo-measure' }, location.origin));
document.querySelectorAll('[data-open-demo]').forEach((button) => button.addEventListener('click', open));
dialog.addEventListener('close', () => {
  dialog.removeAttribute('data-ready');
  frame.removeAttribute('src');
  if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
});
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) close();
});
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
    event.preventDefault();
    if (dialog.open) close();
    else open();
  }
});
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin) return;
  const source = event.source === preview.contentWindow ? preview : event.source === frame.contentWindow ? frame : null;
  if (!source) return;
  if (event.data?.type === 'spot-tab-demo-size' && Number.isFinite(event.data.height)) {
    source.style.setProperty('--demo-height', Math.max(0, event.data.height) + 'px');
    if (source === frame && dialog.open && !dialog.hasAttribute('data-ready')) {
      dialog.setAttribute('data-ready', '');
      frame.focus();
      frame.contentDocument?.querySelector('#search')?.focus();
    }
  } else if (source === frame && event.data?.type === 'spot-tab-demo-close') {
    close();
  }
});
