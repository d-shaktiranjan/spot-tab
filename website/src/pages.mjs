import { contributors, escapeHtml, features, feedbackEmail, github, store, testingEmail } from './content.mjs';

const arrow =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const external =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>';
export function layout({ title, version, page, body, base = './' }) {
  const nav = [
    ['Home', ''],
    ['Guide', 'guide/'],
    ['Changelog', 'changelog/'],
    ['Contributors', 'contributors/'],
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
<footer class="mt-20 border-t border-line"><div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-7 text-sm text-muted sm:px-8"><div class="flex flex-col gap-2"><span>Spot Tab · v${version} · MIT</span><span>Developed by <a class="text-ink hover:underline" href="https://shaktiranjan.dev/">Shakti Ranjan Debata</a></span></div><div class="flex flex-wrap gap-5"><a class="hover:text-ink" href="${base}contributors/">Contributors</a><a class="hover:text-ink" href="${base}privacy/">Privacy</a><a class="hover:text-ink" href="${github}/issues">Feedback</a><a class="hover:text-ink" href="${store}">Chrome Web Store</a></div></div></footer>
</body></html>`;
}

export function home(version) {
  const featureRows = features
    .map(
      ([name, description, key]) =>
        `<div class="grid gap-2 border-t border-line py-5 sm:col-span-3 sm:grid-cols-subgrid sm:items-start sm:gap-x-5"><h3 class="text-base font-semibold">${name}</h3><p class="text-sm leading-relaxed text-muted">${description}</p><code class="w-fit text-muted sm:justify-self-end">${key}</code></div>`,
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
  <p class="mt-3 max-w-2xl text-sm leading-relaxed text-muted"><strong class="text-ink">Shortcut not working?</strong> In Brave, <kbd>⌘ Shift P</kbd> may already be assigned to Quick Commands. <a class="text-ink underline" href="./guide/#shortcut-conflicts">Resolve the conflict or change Spot Tab’s shortcut.</a></p>
  <p class="mt-3 max-w-2xl text-sm leading-relaxed text-muted"><strong class="text-ink">Why does the palette position change?</strong> Spot Tab uses a toolbar popup on protected browser pages, such as New Tab and browser Settings. <a class="text-ink underline" href="./guide/#palette-position">Learn why and how to always open it in the top-right.</a></p>
</section>
<section class="overflow-hidden rounded-xl border border-line bg-[#201f22]" aria-label="Spot Tab demo preview">
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-xs text-muted"><span>Interactive preview</span><span>Sample tabs only</span></div>
  <div class="px-3 py-8 sm:py-12">
    <div class="demo-preview">
      <iframe id="demo-preview" class="palette-frame" src="./demo/html/palette.html?preview=1" title="Spot Tab palette preview" tabindex="-1" aria-hidden="true"></iframe>
      <button type="button" data-open-demo class="preview-trigger" aria-label="Open interactive Spot Tab demo"></button>
    </div>
    <div class="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-muted"><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Close</span></div>
  </div>
</section>
<section class="mt-20" id="features"><div class="mb-7 flex flex-wrap items-end justify-between gap-3"><h2 class="text-3xl font-semibold tracking-tight">Everything within reach.</h2><a href="./guide/" class="flex items-center gap-2 text-sm font-medium text-accent hover:underline">Full feature guide ${arrow}</a></div><div class="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_auto] sm:gap-x-5">${featureRows}</div></section>
<dialog id="demo" aria-label="Spot Tab demo — sample data">
  <iframe id="demo-frame" class="palette-frame" data-src="./demo/html/palette.html" title="Interactive Spot Tab demo"></iframe>
</dialog><script type="module" src="./assets/demo-host.mjs"></script>`,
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


function emailHref({ address, subject, body }) {
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&amp;body=${encodeURIComponent(body)}`;
}

function emailTemplate(email, buttonLabel) {
  return `<div class="mt-5 rounded-control border border-line bg-panel p-4">
        <p class="text-sm"><strong>Subject:</strong> ${escapeHtml(email.subject)}</p>
        <pre class="mt-3 whitespace-pre-wrap wrap-break-word font-sans text-sm leading-relaxed text-ink">${escapeHtml(email.body)}</pre>
      </div>
      <a class="button button-primary mt-4 no-underline! text-canvas!" href="${emailHref(email)}">${escapeHtml(buttonLabel)} ${external}</a>`;
}

export function contributorsPage(version) {
  const credits = contributors
    .map(({ name, contributions }) => `<div class="border-t border-line py-5"><h3 class="text-base font-semibold">${escapeHtml(name)}</h3><ul>${contributions.map(({ description, pullRequest }) => `<li>${escapeHtml(description)}${pullRequest ? ` <a href="${github}/pull/${pullRequest}">#${pullRequest}</a>` : ''}</li>`).join('')}</ul></div>`)
    .join('');

  return documentPage(
    'Contributors',
    version,
    'Contributors',
    `<p>Spot Tab is an open-source project. Thank you to everyone who helps make it better through code, testing, feedback and documentation.</p>
    <h2>With thanks</h2>
    ${credits}
    <p>As more people contribute, we’ll recognize their work here. See the <a href="${github}/graphs/contributors">GitHub contributor history</a> for code contributions.</p>
    <section id="testing">
      <h2>Help us test Spot Tab</h2>
      <p>We’re looking for active testers who can use Spot Tab in their everyday browsing, try new features, report bugs and share reproducible feedback across browsers and operating systems. You don’t need to be a developer to help.</p>
      <p>If you’re interested, email <a href="${emailHref(testingEmail)}">${escapeHtml(testingEmail.address)}</a> with a short introduction. You can use the template below.</p>
      ${emailTemplate(testingEmail, 'Email to join testing')}
    </section>
    <section id="feedback">
      <h2>Share your feedback</h2>
      <p>Have a feature request, design suggestion, bug report or feedback about your experience with Spot Tab? We’d love to hear from you, even if you don’t want to become a regular tester.</p>
      <p>Send your feedback to <a href="${emailHref(feedbackEmail)}">${escapeHtml(feedbackEmail.address)}</a>. Include screenshots if helpful, but avoid sharing personal information or private tab URLs.</p>
      ${emailTemplate(feedbackEmail, 'Send feedback')}
    </section>
    <section id="development">
      <h2>Contribute to development</h2>
      <p>Want to work on the code? The GitHub repository is open for contributions. Explore the source, report issues, propose improvements, or fork the project and submit a pull request. Start with the <a href="${github}/blob/main/CONTRIBUTING.md">contribution guide</a>.</p>
      <div class="mt-5 flex flex-wrap gap-3"><a class="button button-secondary no-underline!" href="${github}">Explore GitHub ${external}</a><a class="button button-secondary no-underline!" href="${github}/issues">View issues ${external}</a></div>
    </section>`,
  );
}
