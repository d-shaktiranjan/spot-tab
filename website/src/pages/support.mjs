import { github } from '../content.mjs';
import { disclosureChevron } from './layout.mjs';

const faqs = [
  [
    'How do I turn off the page blur?',
    'Page blur is on by default for the centered palette on regular webpages only. Browser pages such as New Tab, History, and browser settings use the toolbar popup. Turn off <strong>Blur page background</strong> under <strong>Spot Tab settings → Palette appearance</strong>.',
  ],
  [
    'Can I reopen a tab I closed by mistake?',
    'Choose <strong>Reopen closed tab</strong> in the palette to restore the most recently closed individual tab.',
  ],
  [
    'Can I use Spot Tab in Incognito?',
    'In Chrome, open <code>chrome://extensions</code>, select <strong>Details</strong> for Spot Tab, and turn on <strong>Allow in Incognito</strong>. Regular and Incognito tabs stay separate in search results.',
  ],
  [
    'Does Spot Tab send my tab titles or URLs to a server?',
    '<strong>No.</strong> Spot Tab has no backend and sends no data to a server. Your tab titles, URLs, and preferences stay in your browser. When you open a site or run a web search, your browser sends that request to the site or search provider.',
  ],
  [
    'Where do I find my Spot Tab version?',
    'Search for <strong>About Spot Tab</strong> in the palette. If the palette won’t open, look in your browser’s extension manager.',
  ],
  [
    'Why is my installed version different from the version on the website?',
    '<strong>About Spot Tab</strong> shows the version installed in your browser. The website can show a newer release while Google reviews the update. Once it’s approved and published in the Chrome Web Store, Chrome installs it automatically on its next available update cycle.',
  ],
];

export function renderSupport() {
  return `
    <p>New to Spot Tab? Start with the <a href="../guide/#getting-started">quick start in the guide</a>.</p>

    <section aria-labelledby="troubleshooting">
      <h2 id="troubleshooting">Troubleshooting</h2>

      <h3 id="shortcut-conflicts">The keyboard shortcut doesn’t open Spot Tab</h3>
      <p>Try the Spot Tab icon in the browser toolbar. If it opens, check that <strong>Open Spot Tab</strong> has a shortcut and that the keys are available.</p>
      <dl>
        <div>
          <dt>Chrome</dt>
          <dd>Open <code>chrome://extensions/shortcuts</code> and assign an available shortcut to <strong>Open Spot Tab</strong>. You can also get there from <strong>Spot Tab settings → Keyboard shortcut → Edit shortcut</strong>.</dd>
        </div>
        <div>
          <dt>Brave</dt>
          <dd>If <kbd>⌘ Shift P</kbd> opens Brave’s <strong>Quick Commands</strong>, go to <strong>Settings → System → Shortcuts</strong> (<code>brave://settings/system/shortcuts</code>) and change or clear the Quick Commands binding. Then check <strong>Open Spot Tab</strong> at <code>brave://extensions/shortcuts</code> and assign the keys if the field is blank. <a href="https://support.brave.app/hc/en-us/articles/360032272171-What-keyboard-shortcuts-can-I-use-in-Brave">Brave shortcut help</a></dd>
        </div>
        <div>
          <dt>Search for Mac</dt>
          <dd><a href="https://searchbrowser.app/">Search</a> uses the same WebKit engine as Safari and adds support for Chrome extensions. Open <strong>Search → Settings → Keyboard &amp; Mouse → Shortcuts → Extensions</strong>, find <strong>Open Spot Tab</strong>, and assign a shortcut there. Spot Tab’s <strong>Edit shortcut</strong> button opens a Chromium settings address. Search uses <kbd>⌘ Shift P</kbd> for picture-in-picture, so choose a free combination or change that browser shortcut first. <a href="https://searchbrowser.app/changelog">Search shortcut documentation</a></dd>
        </div>
      </dl>

      <h3 id="palette-position">Spot Tab opens in the toolbar instead of over the page</h3>
      <p>Spot Tab opens in the center of regular webpages. On protected pages such as New Tab and browser settings, it falls back to the toolbar popup. If the keyboard shortcut fails there, click the Spot Tab icon.</p>
      <p>To use the toolbar popup on every page, turn on <strong>Always open in the top-right</strong> under <strong>Spot Tab settings → Palette appearance</strong>.</p>

      <h3 id="split-view">Split-view commands are missing</h3>
      <p>Spot Tab shows split-view commands when the browser makes its native split-view controls available to extensions.</p>

      <h3 id="site-access">Print or scroll asks for site access</h3>
      <p>Printing or scrolling on another tab selected with <code>:ref</code> may require access to that site. Print, scroll, and hard reload are unavailable on protected pages such as New Tab. See the <a href="../privacy/">privacy policy</a> for how to revoke a site grant.</p>
    </section>

    <section aria-labelledby="faq">
      <h2 id="faq">Frequently asked questions</h2>
      <div class="divide-y divide-line border-y border-line">
        ${faqs
          .map(
            ([question, answer]) => `<details class="group">
          <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium hover:text-ink group-open:text-ink [&::-webkit-details-marker]:hidden">
            ${question}
            ${disclosureChevron}
          </summary>
          <p class="mt-0! max-w-[68ch] pb-1">${answer}</p>
        </details>`,
          )
          .join('')}
      </div>
    </section>

    <section aria-labelledby="feedback">
      <h2 id="feedback">Report a problem or suggest a feature</h2>
      <p>For bugs, include your Spot Tab version, browser and version, operating system, steps to reproduce, and what you expected to happen. GitHub issues are public, so leave out private URLs and personal information.</p>
      <div class="mt-4 flex flex-wrap gap-3">
        <a class="button button-secondary no-underline" href="${github}/issues/new?template=bug_report.yml">Report a bug</a>
        <a class="button button-secondary no-underline" href="${github}/issues/new?template=feature_request.yml">Suggest a feature</a>
      </div>
      <p><a href="../changelog/">See what changed in recent releases</a>.</p>
    </section>`;
}
