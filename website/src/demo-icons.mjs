const icons = {
  GH: [
    '#ede8ef',
    '<path d="M7 4v11m10-10v4a6 6 0 0 1-6 6H7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="4" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="4" r="2"/>',
  ],
  JS: [
    '#81c995',
    '<path d="m12 2 9 5v10l-9 5-9-5V7Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="m9 9 3-2 3 2v6l-3 2-3-2Z"/>',
  ],
  TS: [
    '#8ab4f8',
    '<rect x="1" y="1" width="22" height="22" rx="2"/><path d="M5 7h9v2h-3v9H9V9H5Zm11 3h4v2h-4v1h3l1 1v3l-1 1h-4v-2h3v-1h-3l-1-1v-3Z" fill="#1c1b1d"/>',
  ],
  N: [
    '#fdd663',
    '<path d="M5 2h10l4 4v16H5Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 11h6m-6 4h6" stroke="currentColor" stroke-width="2"/>',
  ],
  D: [
    '#c58af9',
    '<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="3"/><path d="m5 18 7-6 6 6Z"/>',
  ],
  YT: [
    '#f28b82',
    '<rect x="1" y="5" width="22" height="14" rx="4"/><path d="m10 9 6 3-6 3Z" fill="#1c1b1d"/>',
  ],
};

export function sampleFavicon(tab) {
  if (!tab) return null;
  if (tab.icon === 'ST')
    return { url: new URL('../icons/spot-32.png', import.meta.url).href, tint: false };
  const [color, shape] = icons[tab.icon] || icons.N;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="' +
    color +
    '" fill="' +
    color +
    '">' +
    shape +
    '</svg>';
  return { url: 'data:image/svg+xml,' + encodeURIComponent(svg), tint: false };
}
