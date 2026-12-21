import { github, store } from '../content.mjs';
import { escapeHtml } from '../markdown.mjs';

export const arrow =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
export const external =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';

const navigation = [
  ['Home', ''],
  ['Guide', 'guide/'],
  ['Changelog', 'changelog/'],
  ['Contributors', 'contributors/'],
  ['Privacy', 'privacy/'],
];

function header(page, base) {
  const links = navigation
    .map(([label, href]) => {
      const current = page === label ? ' aria-current="page"' : '';
      return `<a class="nav-link" href="${base}${href}"${current}>${label}</a>`;
    })
    .join('');

  return `<header class="border-b border-line">
  <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-5 gap-y-4 px-5 py-5 sm:px-8">
    <a class="flex items-center gap-3 font-semibold tracking-tight" href="${base}"><img src="${base}assets/spot-48.png" alt="" width="32" height="32">Spot Tab</a>
    <nav class="flex flex-wrap items-center gap-x-5 gap-y-3" aria-label="Main navigation">
      ${links}<a class="nav-link flex items-center gap-1" href="${github}">GitHub ${external}</a>
    </nav>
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
      <a class="hover:text-ink" href="${github}/issues">Feedback</a>
      <a class="hover:text-ink" href="${store}">Chrome Web Store</a>
    </div>
  </div>
</footer>`;
}

export function layout({ title, version, page, body, base = './' }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Spot Tab is a keyboard-first browser extension for finding, managing and launching tabs.">
  <meta name="theme-color" content="#1c1b1d">
  <title>${title}</title>
  <link rel="icon" href="${base}assets/spot-32.png">
  <link rel="stylesheet" href="${base}assets/site.css">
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
