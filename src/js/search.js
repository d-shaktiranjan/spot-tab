export const searchFilters = [
  { scope: 'tab', prefix: ':tab', resultType: 'tab', description: 'Search open tabs' },
  { scope: 'act', prefix: ':act', resultType: 'action', description: 'List and search actions' },
  { scope: 'ref', prefix: ':ref', resultType: 'tab', description: 'Run actions on another tab' },
  {
    scope: 'gref',
    prefix: ':gref',
    resultType: 'group',
    description: 'Run actions on a tab group',
  },
];

export function parseSearch(input) {
  const query = input.trim();
  const [firstWord] = query.toLowerCase().split(/\s+/, 1);
  const filter = searchFilters.find(({ prefix }) => firstWord === prefix);
  if (!filter) return { scope: null, query };
  return { scope: filter.scope, query: query.slice(filter.prefix.length).trimStart() };
}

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

export function findTabs(tabs, input, previousTabId) {
  const terms = input.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return tabs;

  const previousTerms = terms.filter((term) => term === 'prev' || term === 'previous');
  const matches = tabs.filter((tab) => {
    const title = (tab.title || '').toLowerCase();
    const host = getTabHost(tab).toLowerCase();
    const url = (tab.url || '').toLowerCase();
    return terms.every(
      (term) =>
        (tab.id === previousTabId && previousTerms.includes(term)) ||
        title.includes(term) ||
        host.includes(term) ||
        url.includes(term),
    );
  });
  if (previousTerms.length && previousTabId !== undefined) {
    const index = matches.findIndex((tab) => tab.id === previousTabId);
    if (index > 0) matches.unshift(...matches.splice(index, 1));
  }
  return matches;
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
  const keyword = keywords.find((item) => item.key === key.toLowerCase());
  const target = words.join(' ');
  if (keyword) {
    const searches = keyword.url.includes('{query}');
    const url = target || /\s$/.test(input) || !searches ? webUrl(keyword.url, target) : null;
    if (url) {
      return {
        title: target && searches ? `Search for “${target}”` : 'Open website',
        description: new URL(url).hostname.replace(/^www\./, ''),
        url: searches && !target ? new URL('/', url).href : url,
        preferred: true,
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
