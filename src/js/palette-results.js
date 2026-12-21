function faviconFor(tab, isBrave) {
  const pageUrl = tab?.url;
  if (!pageUrl) return null;

  // Chromium exposes WebUI favicons here even when tabs.Tab.favIconUrl is empty.
  const browserPage = /^(chrome|brave):\/\//i.test(pageUrl);
  if (!tab.favIconUrl && !browserPage) return null;
  if (isBrave && !tab.favIconUrl && /^(chrome|brave):\/\/newtab\/?(?:[?#]|$)/i.test(pageUrl)) {
    return { url: new URL('../icons/brave-new-tab.png', import.meta.url).href, tint: false };
  }
  const url = new URL(chrome.runtime.getURL('/_favicon/'));
  url.searchParams.set('pageUrl', pageUrl);
  url.searchParams.set('size', '32');
  return { url: url.href, tint: browserPage && !tab.favIconUrl };
}

function makeIcon(entry, isBrave, resolveFavicon) {
  const mark = document.createElement('span');
  mark.className = 'mark';
  mark.textContent = entry.icon || (entry.tab ? '▣' : '›');
  mark.setAttribute('aria-hidden', 'true');
  if (entry.swatch) {
    mark.classList.add('has-icon');
    const swatch = document.createElement('span');
    swatch.className = 'group-color-swatch';
    swatch.style.backgroundColor = entry.swatch;
    mark.replaceChildren(swatch);
  }
  const favicon = resolveFavicon(entry.tab, isBrave);
  if (favicon) {
    const image = document.createElement('img');
    image.alt = '';
    image.hidden = true;
    if (favicon.tint) image.className = 'browser-favicon';
    image.addEventListener(
      'load',
      () => {
        mark.replaceChildren(image);
        mark.classList.add('has-icon');
        image.hidden = false;
      },
      { once: true },
    );
    image.addEventListener('error', () => image.remove(), { once: true });
    mark.append(image);
    image.src = favicon.url;
  }
  return mark;
}

export function makeResultRow(
  entry,
  index,
  tabStatus,
  isBrave,
  groupTag,
  checked,
  resolveFavicon = faviconFor,
) {
  const row = document.createElement('div');
  row.className = `result${entry.destructive ? ' destructive' : ''}`;
  if (entry.filterSuggestion) row.classList.add('filter-suggestion');
  row.id = `result-${index}`;
  row.dataset.index = index;
  row.setAttribute('role', 'option');
  if (entry.disabled) row.setAttribute('aria-disabled', 'true');
  const text = document.createElement('span');
  text.className = 'result-details';
  const title = document.createElement(entry.filterSuggestion ? 'code' : 'span');
  title.className = 'result-title';
  title.textContent = entry.title;
  text.append(title);
  if (entry.description) {
    const detail = document.createElement('span');
    detail.className = 'result-subtitle';
    detail.textContent = entry.description;
    text.append(detail);
  }
  const hint = document.createElement('span');
  hint.className = 'result-hint';
  hint.textContent = '↵';
  hint.setAttribute('aria-hidden', 'true');
  if (!entry.filterSuggestion) row.append(makeIcon(entry, isBrave, resolveFavicon));
  row.append(text);
  if (entry.tab?.pinned) {
    const pin = document.createElement('span');
    pin.className = 'result-pin';
    pin.title = 'Pinned';
    pin.setAttribute('role', 'img');
    pin.setAttribute('aria-label', 'Pinned');
    row.append(pin);
  }
  if (groupTag) {
    const tag = document.createElement('span');
    tag.className = 'result-group';
    tag.title = groupTag.title;
    tag.textContent = groupTag.title;
    if (groupTag.color) tag.style.setProperty('--group-color', groupTag.color);
    row.append(tag);
  }
  if (tabStatus) {
    const tag = document.createElement('span');
    tag.className = 'result-tab-status';
    tag.textContent = tabStatus;
    row.append(tag);
  }
  if (checked === undefined) {
    row.append(hint);
  } else {
    const check = document.createElement('span');
    check.className = 'result-check';
    check.setAttribute('aria-hidden', 'true');
    row.setAttribute('aria-selected', String(checked));
    row.append(check);
  }
  return row;
}
