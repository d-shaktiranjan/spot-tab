export const defaultKeywords = [
  { key: 'g', url: 'https://www.google.com/search?q={query}' },
  { key: 'yt', url: 'https://www.youtube.com/results?search_query={query}' },
  { key: 'gh', url: 'https://github.com/search?q={query}' },
  { key: 'wiki', url: 'https://en.wikipedia.org/w/index.php?search={query}' }
];

export function getTabHost(tab) {
  try {
    const url = new URL(tab.url);
    if (url.protocol === 'file:') return 'Local file';
    if (url.protocol === 'chrome-extension:') return 'Extension';
    return url.hostname.replace(/^www\./, '') || url.protocol.slice(0, -1);
  } catch {
    return '';
  }
}

export function findTabs(tabs, input, currentTabId) {
  const terms = input.trim().toLowerCase().split(/\s+/).filter(Boolean);

  return tabs.map(tab => {
    const title = (tab.title || '').toLowerCase();
    const host = getTabHost(tab).toLowerCase();
    const url = (tab.url || '').toLowerCase();
    let score = 0;

    for (const term of terms) {
      if (title.startsWith(term)) score += 8;
      else if (host.startsWith(term)) score += 6;
      else if (title.includes(term)) score += 4;
      else if (host.includes(term)) score += 3;
      else if (url.includes(term)) score += 1;
      else return null;
    }
    return { tab, score };
  }).filter(Boolean).sort((a, b) =>
    b.score - a.score ||
    Number(a.tab.id === currentTabId) - Number(b.tab.id === currentTabId) ||
    (b.tab.lastAccessed ?? 0) - (a.tab.lastAccessed ?? 0)
  ).map(({ tab }) => tab);
}

export function webUrl(template, query = '') {
  try {
    const url = new URL(template.replaceAll('{query}', encodeURIComponent(query)));
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function newTabAction(input, keywords) {
  const query = input.trim();
  if (!query || query.toLowerCase() === 'new') {
    return { title: 'Open a new tab', description: 'Blank tab' };
  }

  const [key, ...words] = query.split(/\s+/);
  const keyword = keywords.find(item => item.key === key.toLowerCase());
  const target = words.join(' ');
  if (keyword && (target || !keyword.url.includes('{query}'))) {
    const url = webUrl(keyword.url, target);
    if (url) {
      return {
        title: target && keyword.url.includes('{query}') ? `Search for “${target}”` : 'Open website',
        description: new URL(url).hostname.replace(/^www\./, ''),
        url,
        preferred: true
      };
    }
  }

  const isWebUrl = /^https?:\/\//i.test(query);
  const isDomain = /^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i.test(query);
  const url = isWebUrl ? webUrl(query) : isDomain ? webUrl(`https://${query}`) : null;
  if (url) {
    return { title: 'Open website', description: query, url };
  }
  return { title: `Search the web for “${query}”`, description: 'Default search engine', query };
}
