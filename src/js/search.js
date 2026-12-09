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

export function searchTerms(input) {
  return input.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function isSubsequence(term, text) {
  let position = 0;
  for (const character of term) {
    const match = text.indexOf(character, position);
    if (match === -1) return false;
    position = match + character.length;
  }
  return true;
}

export function searchRank(terms, title, ...details) {
  const name = title.toLowerCase();
  const fields = [name, ...details.map((detail) => detail.toLowerCase())];
  const remaining = terms.filter((term) => !fields.some((field) => field.includes(term)));
  if (!remaining.length) return 3;

  const initials = name.match(/(?<![\p{L}\p{N}])[\p{L}\p{N}]/gu)?.join('') ?? '';
  if (remaining.every((term) => initials.includes(term))) return 2;
  return remaining.every((term) => isSubsequence(term, name)) ? 1 : 0;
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

export function findTabs(tabs, input) {
  const terms = searchTerms(input);
  if (!terms.length) return tabs;

  return tabs.filter((tab) => searchRank(terms, tab.title || '', getTabHost(tab), tab.url || ''));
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
  if (keyword && (target || !keyword.url.includes('{query}'))) {
    const url = webUrl(keyword.url, target);
    if (url) {
      return {
        title:
          target && keyword.url.includes('{query}') ? `Search for “${target}”` : 'Open website',
        description: new URL(url).hostname.replace(/^www\./, ''),
        url,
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
