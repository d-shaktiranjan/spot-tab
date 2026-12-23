import { siteUrl } from '../content.mjs';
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
    .replaceAll(`href="${siteUrl}support/`, 'href="../support/')
    .replace('class="page-nav"', 'class="flex flex-wrap gap-x-4 gap-y-2"')
    .concat(
      '<section><h2>Release notes</h2><p>After an update, Spot Tab opens What’s New. You can also search for it in the palette anytime. <a href="../changelog/">Read the full version history.</a></p></section>',
    );
}
