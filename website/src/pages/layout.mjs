import { github, siteUrl, socialImage, store } from '../content.mjs';
import { escapeHtml } from '../markdown.mjs';

export const arrow =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
export const external =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
export const disclosureChevron =
  '<svg class="shrink-0 group-open:rotate-180" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const navigation = [
  [
    'Home',
    '',
    'Spot Tab is a keyboard-first browser extension. Search open tabs, manage tab groups, and run browser commands from one palette.',
  ],
  [
    'Guide',
    'guide/',
    'Learn how to use Spot Tab shortcuts, search filters, tab groups, and batch actions.',
  ],
  [
    'Support',
    'support/',
    'Troubleshoot Spot Tab shortcuts and browser behavior, report a bug, or suggest an improvement.',
  ],
  [
    'Changelog',
    'changelog/',
    'Browse Spot Tab release notes by version, including new features, changes, and fixes.',
  ],
  [
    'Contributors',
    'contributors/',
    'Meet the people who build Spot Tab and learn how to contribute through testing, feedback, or code.',
  ],
  [
    'Privacy',
    'privacy/',
    'Read how Spot Tab handles browser permissions, tab information, and local data.',
  ],
];

function header(page, base) {
  const links =
    navigation
      .map(([label, href]) => {
        const current = page === label ? ' aria-current="page"' : '';
        return `<a class="nav-link" href="${base}${href}"${current}>${label}</a>`;
      })
      .join('') +
    `<a class="nav-link flex items-center gap-1" href="${github}">GitHub ${external}</a>`;

  return `<header class="border-b border-line">
  <div class="relative mx-auto max-w-5xl px-5 sm:px-8">
    <div class="flex items-center justify-between gap-x-5 py-5">
      <a class="flex items-center gap-3 font-semibold tracking-tight" href="${base}"><img src="${base}assets/spot-48.png" alt="" width="32" height="32">Spot Tab</a>
      <nav class="hidden flex-wrap items-center gap-x-5 gap-y-3 md:flex" aria-label="Main navigation">${links}</nav>
    </div>
    <details class="group md:hidden" id="mobile-menu">
      <summary class="absolute top-3.5 right-5 flex h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-sm font-medium text-muted hover:text-ink group-open:text-ink sm:right-8 [&::-webkit-details-marker]:hidden">
        Menu
        ${disclosureChevron}
      </summary>
      <nav class="mobile-nav absolute top-full right-5 z-10 mt-1.5 grid w-52 overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-lg shadow-black/20 sm:right-8" aria-label="Main navigation">${links}</nav>
    </details>
  </div>
</header>`;
}

function footer(version, base) {
  return `<footer class="mt-20 border-t border-line">
  <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-7 text-sm text-muted sm:px-8">
    <div class="flex flex-col gap-2">
      <span>Spot Tab · v${version} · MIT</span>
      <span>Developed by <a class="text-ink hover:underline" href="https://shaktiranjan.dev/">Shakti Ranjan Debata</a></span>
    </div>
    <div class="flex flex-wrap gap-5">
      <a class="hover:text-ink" href="${base}contributors/">Contributors</a>
      <a class="hover:text-ink" href="${base}privacy/">Privacy</a>
      <a class="hover:text-ink" href="${base}support/">Support</a>
      <a class="hover:text-ink" href="${store}">Chrome Web Store</a>
    </div>
  </div>
</footer>`;
}

export function layout({ title, version, page, body, base = './' }) {
  const [, path, description] = navigation.find(([label]) => label === page);
  const url = new URL(path, siteUrl).href;
  const imageUrl = new URL(socialImage.path, siteUrl).href;
  const pageTitle = escapeHtml(title);
  const pageDescription = escapeHtml(description);
  const imageAlt = escapeHtml(socialImage.alt);
  const software = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Spot Tab',
    url,
    description,
    image: imageUrl,
    applicationCategory: 'Browser extension',
    softwareVersion: version,
    installUrl: store,
  };
  const structuredData =
    page === 'Home'
      ? `\n  <script type="application/ld+json">${JSON.stringify(software).replaceAll('<', '\\u003c')}</script>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageTitle}</title>
  <meta name="description" content="${pageDescription}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Spot Tab">
  <meta property="og:title" content="${pageTitle}">
  <meta property="og:description" content="${pageDescription}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${imageUrl}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="${socialImage.width}">
  <meta property="og:image:height" content="${socialImage.height}">
  <meta property="og:image:alt" content="${imageAlt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${pageTitle}">
  <meta name="twitter:description" content="${pageDescription}">
  <meta name="twitter:image" content="${imageUrl}">
  <meta name="twitter:image:alt" content="${imageAlt}">${structuredData}
  <meta name="theme-color" content="#1c1b1d">
  <link rel="icon" href="${base}assets/spot-32.png">
  <link rel="stylesheet" href="${base}assets/site.css">
  <script type="module" src="${base}assets/mobile-menu.mjs"></script>
</head>
<body class="min-h-screen antialiased">
  <a class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2" href="#main">Skip to content</a>
  ${header(page, base)}
  <main id="main" class="mx-auto max-w-5xl px-5 sm:px-8">${body}</main>
  ${footer(version, base)}
</body>
</html>`;
}

export function documentPage(title, version, page, content) {
  return layout({
    title: title + ' · Spot Tab',
    version,
    page,
    base: '../',
    body: `<div class="max-w-3xl pt-14 sm:pt-20">
    <h1 class="text-4xl font-semibold tracking-tight sm:text-5xl">${escapeHtml(title)}</h1>
    <div class="doc mt-7">${content}</div>
  </div>`,
  });
}
