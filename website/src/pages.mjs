import { escapeHtml, features, github, markdown, sampleTabs, store } from './content.mjs';

const arrow =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const external =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
const searchIcon =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>';

export function layout({ title, version, page, body, base = './' }) {
  const nav = [
    ['Home', ''],
    ['Guide', 'guide/'],
    ['Changelog', 'changelog/'],
    ['Privacy', 'privacy/'],
  ];
  const links = nav
    .map(
      ([label, href]) =>
        '<a class="nav-link" href="' +
        base +
        href +
        '"' +
        (page === label ? ' aria-current="page"' : '') +
        '>' +
        label +
        '</a>',
    )
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Spot Tab is a keyboard-first browser extension for finding, managing and launching tabs.">
<meta name="theme-color" content="#1c1b1d">
<title>${title}</title><link rel="icon" href="${base}assets/spot-32.png"><link rel="stylesheet" href="${base}assets/site.css">
</head>
<body class="min-h-screen antialiased">
<a class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2" href="#main">Skip to content</a>
<header class="border-b border-line"><div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-5 gap-y-4 px-5 py-5 sm:px-8">
<a class="flex items-center gap-3 font-semibold tracking-tight" href="${base}"><img src="${base}assets/spot-48.png" alt="" width="32" height="32">Spot Tab</a>
<nav class="flex flex-wrap items-center gap-x-5 gap-y-3" aria-label="Main navigation">${links}<a class="nav-link flex items-center gap-1" href="${github}">GitHub ${external}</a></nav>
</div></header>
<main id="main" class="mx-auto max-w-5xl px-5 sm:px-8">${body}</main>
<footer class="mt-20 border-t border-line"><div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-7 text-sm text-muted sm:px-8"><span>Spot Tab · v${version} · MIT</span><div class="flex flex-wrap gap-5"><a class="hover:text-ink" href="${base}privacy/">Privacy</a><a class="hover:text-ink" href="${github}/issues">Feedback</a><a class="hover:text-ink" href="${store}">Chrome Web Store</a></div></div></footer>
</body></html>`;
}

export function home(version, release) {
  const previewRows = sampleTabs
    .slice(0, 4)
    .map(
      (tab, index) =>
        `<span class="demo-row" data-preview-selected="${index === 0}"><span class="row-icon">${tab.icon}</span><span class="row-copy"><span class="row-title">${tab.title}</span><span class="row-detail">${new URL(tab.url).hostname}</span></span>${index === 0 ? '<span class="row-tag">Current</span>' : ''}</span>`,
    )
    .join('');
  const featureRows = features
    .map(
      ([name, description, key]) =>
        `<div class="grid gap-2 border-t border-line py-5 sm:grid-cols-[1fr_1.45fr_auto] sm:items-start sm:gap-5"><h3 class="text-base font-semibold">${name}</h3><p class="text-sm leading-relaxed text-muted">${description}</p><code class="w-fit text-muted">${key}</code></div>`,
    )
    .join('');
  return layout({
    title: 'Spot Tab — Your browser, from the keyboard',
    version,
    page: 'Home',
    body: `
<section class="pt-16 pb-12 sm:pt-24 sm:pb-16">
  <div class="flex flex-wrap items-center gap-3 text-sm text-muted"><a href="./changelog/" class="rounded-control border border-line px-2 py-1 hover:text-ink">v${version}</a><span>Keyboard-first browser extension</span></div>
  <h1 class="mt-6 max-w-3xl text-[clamp(2.75rem,6vw,4.5rem)] leading-[1.04] font-semibold tracking-[-0.04em] text-balance">Your browser, from the keyboard.</h1>
  <p class="mt-5 max-w-xl text-lg leading-relaxed text-muted">Find open tabs, manage tab groups, run browser actions and launch sites from one command palette. Spend less time looking for tabs and more time working.</p>
  <div class="mt-8 flex flex-wrap gap-3"><a class="button button-primary" href="${store}">Install from Chrome Web Store ${external}</a><button id="try-demo" class="button button-secondary" type="button" data-open-demo>Try Spot Tab <kbd class="border-[#55515a]">⌘ ⇧ P</kbd></button></div>
  <p class="mt-4 text-sm text-muted">Also open with <kbd>Ctrl Shift P</kbd> on Windows and Linux.</p>
</section>
<section class="overflow-hidden rounded-xl border border-line bg-[#201f22]" aria-label="Spot Tab demo preview">
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-xs text-muted"><div class="flex items-center gap-2"><span class="h-2 w-2 rounded-full bg-[#81c995]"></span>Interactive preview</div><span>Sample tabs only</span></div>
  <div class="px-4 py-8 sm:px-12 sm:py-12">
    <button type="button" data-open-demo class="mx-auto block w-full max-w-xl overflow-hidden rounded-xl border border-[#48454c] bg-panel text-left hover:border-muted" aria-label="Open interactive Spot Tab demo">
      <span class="flex items-center gap-3 border-b border-line px-4 py-4 text-sm text-muted">${searchIcon}<span class="flex-1">Find tabs or commands…</span><span class="row-tag">${sampleTabs.length} tabs</span><span class="rounded-control border border-line px-2 py-1 text-ink">Select</span></span>
      <span class="block p-2">${previewRows}</span>
    </button>
    <div class="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-muted"><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Close</span></div>
  </div>
</section>
<section class="mt-20" id="features"><div class="mb-7 flex flex-wrap items-end justify-between gap-3"><h2 class="text-3xl font-semibold tracking-tight">Everything within reach.</h2><a href="./guide/" class="flex items-center gap-2 text-sm font-medium text-accent hover:underline">Full feature guide ${arrow}</a></div>${featureRows}</section>
<section class="mt-16 border-t border-line pt-10"><div class="flex flex-wrap items-center justify-between gap-4"><h2 class="text-2xl font-semibold tracking-tight">What’s new in v${version}</h2><a href="./changelog/" class="flex items-center gap-2 text-sm text-accent hover:underline">Version history ${arrow}</a></div><div class="doc mt-4 max-w-3xl">${markdown(release)}</div></section>
<section class="mt-12 flex flex-wrap items-center justify-between gap-5 border-t border-line pt-8"><div><h2 class="text-xl font-semibold">Keep your tabs within reach.</h2><p class="mt-1 text-sm text-muted">No account, backend or analytics in the extension.</p></div><a class="button button-primary" href="${store}">Install Spot Tab ${external}</a></section>
<dialog id="demo" aria-labelledby="demo-title">
  <div class="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-xs text-muted"><h2 id="demo-title">Spot Tab demo · sample data</h2><div class="flex items-center gap-3"><button id="reset-demo" type="button" class="hover:text-ink">Reset</button><button id="close-demo" type="button" class="rounded-control border border-line px-2 py-1 hover:text-ink">Close <span class="sr-only">demo</span></button></div></div>
  <div class="flex items-center gap-2 border-b border-line px-3 py-3 sm:gap-3 sm:px-4">
    <span class="shrink-0 text-muted">${searchIcon}</span><button id="demo-prefix" type="button" class="hidden shrink-0 rounded-control border border-line px-2 py-1 text-xs" aria-label="Clear active search filter"></button>
    <input id="demo-search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="demo-results" aria-label="Find tabs or commands" placeholder="Find tabs or commands…" autocomplete="off" spellcheck="false" class="min-w-0 flex-1 bg-transparent text-sm outline-none">
    <span id="demo-count" class="shrink-0 text-xs text-muted"></span><button id="demo-select" type="button" class="shrink-0 rounded-control border border-line px-2 py-1 text-xs">Select</button>
  </div>
  <div id="demo-results" role="listbox" aria-label="Sample results" class="max-h-[46dvh] min-h-24 overflow-y-auto p-2"></div>
  <div id="demo-status" role="status" class="border-t border-line px-4 py-3 text-xs text-muted">Type : for filters, or search by title or URL.</div>
  <div class="flex flex-wrap justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted"><span>Only sample tabs are affected.</span><span>↑ ↓ Navigate · Enter Select · Esc Back</span></div>
</dialog><script type="module" src="./assets/demo.mjs"></script>`,
  });
}

export function documentPage(title, version, page, content) {
  return layout({
    title: title + ' · Spot Tab',
    version,
    page,
    base: '../',
    body: `<div class="max-w-3xl pt-14 sm:pt-20"><h1 class="text-4xl font-semibold tracking-tight sm:text-5xl">${escapeHtml(title)}</h1><div class="doc mt-7">${content}</div></div>`,
  });
}
