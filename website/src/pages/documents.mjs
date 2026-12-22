import { escapeHtml, markdown } from '../markdown.mjs';

export function renderReleaseHistory(changelog, version) {
  const releases = changelog
    .split(/^## /m)
    .slice(1)
    .map((release) => {
      const [title, ...notes] = release.split('\n');
      return { number: title.trim(), notes: notes.join('\n') };
    });
  if (!releases.some(({ number }) => number === version)) {
    throw new Error('Missing changelog entry for ' + version);
  }

  return releases
    .map(({ number, notes }) => {
      const label = escapeHtml(number);
      const link = `<a href="#${encodeURIComponent(number)}">${label}</a>`;
      const latest = number === version;
      const headingClass = latest ? ' class="flex items-center gap-3"' : '';
      const badge = latest
        ? '<span class="rounded-control border border-line bg-panel px-2 py-1 text-xs font-medium text-muted">Latest</span>'
        : '';
      return `<article><h2 id="${label}"${headingClass}>${link}${badge}</h2>${markdown(notes)}</article>`;
    })
    .join('');
}

export function renderGuide(about) {
  const navigation = about.match(/<nav class="page-nav"[\s\S]+?<\/nav>/)?.[0];
  const sections = about.match(/<section class="page-section"[\s\S]+?(?=<\/main>)/)?.[0];

  if (!navigation || !sections || !sections.includes('Getting started')) {
    throw new Error('Missing extension guide');
  }

  const guide = navigation + sections;
  return guide
    .replace(/href="settings\.html(?:#.*?)?"/g, 'href="#browser"')
    .replace('class="page-nav"', 'class="flex flex-wrap gap-x-4 gap-y-2"')
    .replace(
      '<a href="#filters">Filters</a>',
      '<a href="#shortcut-conflicts">Shortcut conflicts</a><a href="#palette-position">Palette position</a><a href="#filters">Filters</a>',
    )
    .replace(
      '<section class="page-section" id="filters">',
      `<section class="page-section" id="shortcut-conflicts">
      <h2>Shortcut conflicts</h2>
      <p>Some browsers may already use <kbd>⌘ Shift P</kbd> on macOS or <kbd>Ctrl Shift P</kbd> on Windows and Linux for another action. If Spot Tab does not open, try either of these options:</p>
      <ul>
        <li>Where supported, open browser <strong>Settings → System → Shortcuts</strong> and remove or reassign the conflicting shortcut.</li>
        <li>Open Spot Tab from the extension toolbar, go to <strong>Spot Tab settings → Keyboard shortcut → Edit shortcut</strong>, and choose an available key binding.</li>
      </ul>
      <p><strong>Brave:</strong> If <kbd>⌘ Shift P</kbd> opens <strong>Quick Commands</strong>, go to <strong>Settings → System → Shortcuts</strong> (or enter <code>brave://settings/system/shortcuts</code> in the address bar), find Quick Commands, and remove or change its conflicting shortcut. Then try opening Spot Tab again.</p>
    </section>
    <section class="page-section" id="palette-position">
      <h2>Why does Spot Tab open in different positions?</h2>
      <p>On regular webpages, Spot Tab opens as a centered overlay without navigating away from the current tab.</p>
      <p>On protected browser pages, such as New Tab and the browser’s internal Settings page, browser security restrictions prevent extensions from adding an overlay. Some other pages may block it too. Spot Tab falls back to the toolbar popup instead, keeping the current page and address intact.</p>
      <p><strong>Prefer the top-right corner?</strong> Open Spot Tab, search for <strong>Spot Tab settings</strong>, and under <strong>Palette appearance</strong>, enable <strong>Always open in the top-right</strong>. Spot Tab will then use the toolbar popup on all pages. This option is disabled by default.</p>
      <p>If your browser cannot open the toolbar popup using the keyboard shortcut, click the Spot Tab icon in the browser toolbar.</p>
    </section>
    <section class="page-section" id="filters">`,
    )
    .concat(
      '<section><h2>Release notes</h2><p>After an update, Spot Tab opens What’s New. You can also search for it in the palette anytime. <a href="../changelog/">Read the full version history.</a></p></section>',
    );
}
