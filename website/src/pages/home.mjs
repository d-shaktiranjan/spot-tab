import { features, store } from '../content.mjs';
import { arrow, external, layout } from './layout.mjs';

function hero(version) {
  return `<section class="pt-16 pb-12 sm:pt-24 sm:pb-16">
  <div class="flex flex-wrap items-center gap-3 text-sm text-muted">
    <a href="./changelog/" class="rounded-control border border-line px-2 py-1 hover:text-ink">v${version}</a>
    <span>Keyboard-first browser extension</span>
  </div>
  <h1 class="mt-6 max-w-3xl text-[clamp(2.75rem,6vw,4.5rem)] leading-[1.04] font-semibold tracking-[-0.04em] text-balance">Your browser, from the keyboard.</h1>
  <p class="mt-5 max-w-xl text-lg leading-relaxed text-muted">Find open tabs, manage tab groups, run browser actions and launch sites from one command palette. Spend less time looking for tabs and more time working.</p>
  <div class="mt-8 flex flex-wrap gap-3">
    <a class="button button-primary" href="${store}">Install from Chrome Web Store ${external}</a>
    <button id="try-demo" class="button button-secondary" type="button" data-open-demo>Try Spot Tab <kbd class="border-[#55515a]">⌘ ⇧ P</kbd></button>
  </div>
  <p class="mt-4 text-sm text-muted">Also open with <kbd>Ctrl Shift P</kbd> on Windows and Linux.</p>
</section>`;
}

function preview() {
  return `<section class="overflow-hidden rounded-xl border border-line bg-[#201f22]" aria-label="Spot Tab demo preview">
  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-xs text-muted">
    <span>Read-only preview</span>
    <span>Sample tabs only</span>
  </div>
  <div class="px-3 py-8 sm:py-12">
    <div class="demo-preview">
      <iframe id="demo-preview" class="palette-frame" src="./demo/html/palette.html?preview=1" title="Spot Tab palette preview" tabindex="-1" aria-hidden="true" inert></iframe>
    </div>
  </div>
</section>`;
}

function featureList() {
  const rows = features
    .map(
      ([
        name,
        description,
        key,
      ]) => `<div class="grid gap-2 border-t border-line py-5 sm:col-span-3 sm:grid-cols-subgrid sm:items-start sm:gap-x-5">
      <h3 class="text-base font-semibold">${name}</h3>
      <p class="text-sm leading-relaxed text-muted">${description}</p>
      <code class="w-fit text-muted sm:justify-self-end">${key}</code>
    </div>`,
    )
    .join('');

  return `<section class="mt-20" id="features">
  <div class="mb-7 flex flex-wrap items-end justify-between gap-3">
    <h2 class="text-3xl font-semibold tracking-tight">Everything within reach.</h2>
    <a href="./guide/" class="flex items-center gap-2 text-sm font-medium text-accent hover:underline">Full feature guide ${arrow}</a>
  </div>
  <div class="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_auto] sm:gap-x-5">${rows}</div>
</section>`;
}

function demoDialog() {
  return `<dialog id="demo" aria-label="Spot Tab demo — sample data">
  <iframe id="demo-frame" class="palette-frame" data-src="./demo/html/palette.html" title="Interactive Spot Tab demo"></iframe>
</dialog>
<script type="module" src="./assets/demo-host.mjs"></script>`;
}

export function home(version) {
  return layout({
    title: 'Spot Tab — Your browser, from the keyboard',
    version,
    page: 'Home',
    body: [hero(version), preview(), featureList(), demoDialog()].join('\n'),
  });
}
