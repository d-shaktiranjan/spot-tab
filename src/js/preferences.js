export const defaultPreferences = {
  alwaysTopRight: false,
  blurBackground: true,
  showTabCount: true,
  showGroupTag: false,
  enableBatchActions: true,
  keywords: [
    { key: 'g', url: 'https://www.google.com/search?q={query}' },
    { key: 'yt', url: 'https://www.youtube.com/results?search_query={query}' },
    { key: 'gh', url: 'https://github.com/search?q={query}' },
    { key: 'wiki', url: 'https://en.wikipedia.org/w/index.php?search={query}' },
  ],
};
