import { DemoSession } from './demo-model.mjs';
import { sampleFavicon } from './demo-icons.mjs';
import { makeResultRow } from './palette-results.js';

const palette = document.querySelector('.palette');
const search = document.querySelector('#search');
const results = document.querySelector('#results');
const viewport = document.querySelector('#results-viewport');
const status = document.querySelector('#message');
const prefixButton = document.querySelector('#path');
const selectButton = document.querySelector('#batch-toggle');
const count = document.querySelector('#tab-count');
const batchFooter = document.querySelector('#batch-footer');
const batchCount = document.querySelector('#batch-count');
const batchActions = document.querySelector('#batch-actions');
const resultStatus = document.querySelector('#result-status');

const preview = new URLSearchParams(location.search).has('preview');
const groupColors = { Development: '#8ab4f8', Work: '#c58af9' };
const session = new DemoSession({ render, announce, close });
let rows = [];

function announce(message) {
  status.textContent = message;
  status.hidden = !message;
}

function close() {
  window.parent.postMessage({ type: 'spot-tab-demo-close' }, location.origin);
}

function rowElement(row, index) {
  const group = row.tab?.group;
  const groupTag = group ? { title: group, color: groupColors[group] } : undefined;
  const checked = session.batch && row.tab ? session.checked.has(row.tab.id) : undefined;

  return makeResultRow(
    { ...row, description: row.detail },
    index,
    row.tag,
    false,
    groupTag,
    checked,
    sampleFavicon,
  );
}

function select(index, scroll = false) {
  const count = rows.length;
  session.selected = count ? (index + count) % count : 0;

  [...results.children].forEach((node, i) => {
    const active = i === session.selected;
    node.classList.toggle('active', active);
    if (!session.batch) node.setAttribute('aria-selected', String(active));
  });

  if (count) {
    const selectedRow = results.children[session.selected];
    search.setAttribute('aria-activedescendant', selectedRow.id);
    if (scroll) selectedRow.scrollIntoView({ block: 'nearest' });
  } else {
    search.removeAttribute('aria-activedescendant');
  }
}

function reportSize() {
  if (palette.hidden) return;

  const style = getComputedStyle(document.documentElement);
  const min = parseFloat(style.getPropertyValue('--palette-min-height'));
  const max = parseFloat(style.getPropertyValue('--palette-max-height'));
  const wanted = palette.offsetHeight - viewport.clientHeight + results.offsetHeight;
  const height = Math.round(Math.min(max, Math.max(min, wanted)));

  window.parent.postMessage({ type: 'spot-tab-demo-size', height }, location.origin);
}

function getPrefixLabel() {
  const { target, group, batch, scope } = session;
  if (target) return target.length === 1 ? 'Actions' : target.length + ' selected';
  if (group) return group;
  if (batch) return 'Select tabs';
  return scope ? ':' + scope : '';
}

function getSearchPlaceholder() {
  const { target, group, scope, batch } = session;
  if (target || group || scope === 'act') return 'Find an action…';
  if (scope === 'gref') return 'Find a group…';
  if (batch || scope) return 'Find a tab…';
  return 'Find tabs or commands…';
}

function renderControls() {
  const { target, group, batch, scope, checked, tabs, query } = session;
  const label = getPrefixLabel();

  if (search.value !== query) search.value = query;
  search.placeholder = getSearchPlaceholder();
  prefixButton.textContent = label;
  prefixButton.title = label;
  prefixButton.hidden = !label;
  prefixButton.classList.toggle('search-pill', Boolean(scope && !target && !group && !batch));

  count.textContent = tabs.length + (tabs.length === 1 ? ' tab' : ' tabs');
  count.hidden = false;
  selectButton.textContent = batch ? 'Cancel' : target ? 'Back' : 'Select';
  selectButton.hidden = Boolean(group || (scope && scope !== 'tab' && !batch && !target));
  batchFooter.hidden = !batch;
  batchCount.textContent = checked.size + ' selected';
  batchActions.disabled = checked.size === 0;

  if (batch) results.setAttribute('aria-multiselectable', 'true');
  else results.removeAttribute('aria-multiselectable');
}

function render(index = 0) {
  rows = session.getRows();
  results.replaceChildren(...rows.map(rowElement));

  if (!rows.length) announce('No matching results.');
  renderControls();
  resultStatus.textContent = rows.length + ' results';
  viewport.scrollTop = 0;
  select(index, true);
  reportSize();
}

function runBatchAction() {
  session.batchAction();
  search.focus();
}

function handleSelectClick() {
  if (session.batch || session.target) session.back();
  else runBatchAction();
  search.focus();
}

function getEventRow(event) {
  const element = event.target.closest('[data-index]');
  return element ? rows[Number(element.dataset.index)] : undefined;
}

function handleResultClick(event) {
  const row = getEventRow(event);
  if (row) {
    row.run();
    search.focus();
  }
}

function handleResultContextMenu(event) {
  const tab = getEventRow(event)?.tab;
  if (!tab) return;

  event.preventDefault();
  session.openTabActions(tab);
  search.focus();
}

function handleEnter(event) {
  const selectedTab = rows[session.selected]?.tab;

  if (event.shiftKey && session.batch) runBatchAction();
  else if (event.shiftKey && selectedTab) session.openTabActions(selectedTab);
  else if (event.altKey) session.switchPrevious();
  else rows[session.selected]?.run();
}

function handleKeydown(event) {
  const key = event.key.toLowerCase();

  if ((event.metaKey || event.ctrlKey) && event.shiftKey && key === 'p') {
    event.preventDefault();
    close();
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    session.back();
    return;
  }

  if (event.target !== search) return;

  if (
    event.key === 'ArrowDown' ||
    event.key === 'ArrowUp' ||
    (event.ctrlKey && ['n', 'p'].includes(key))
  ) {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' || key === 'n' ? 1 : -1;
    select(session.selected + direction, true);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    handleEnter(event);
  } else if (event.key === 'Backspace' && search.selectionEnd === 0 && session.hasContext) {
    event.preventDefault();
    session.clearContext();
  }
}

function bindInteractions() {
  search.focus();
  selectButton.addEventListener('click', handleSelectClick);
  batchActions.addEventListener('click', runBatchAction);
  search.addEventListener('input', () => session.setQuery(search.value));
  results.addEventListener('mousedown', (event) => event.preventDefault());
  results.addEventListener('click', handleResultClick);
  results.addEventListener('contextmenu', handleResultContextMenu);
  document.addEventListener('keydown', handleKeydown);
}

function initialize() {
  document.documentElement.classList.add('glass-overlay');
  session.reset();
  palette.inert = preview;
  palette.hidden = false;

  const observer = new ResizeObserver(reportSize);
  observer.observe(results);
  observer.observe(viewport);
  reportSize();

  window.addEventListener('message', (event) => {
    if (
      event.origin === location.origin &&
      event.source === window.parent &&
      event.data?.type === 'spot-tab-demo-measure'
    ) {
      reportSize();
    }
  });

  if (!preview) bindInteractions();
}

initialize();
