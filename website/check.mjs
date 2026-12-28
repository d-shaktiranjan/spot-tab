import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteUrl, socialImage, store } from './src/content.mjs';
import { markdown } from './src/markdown.mjs';
import { sampleTabs } from './src/sample-tabs.mjs';
import { parseSearch, findTabs } from '../src/js/search.js';

const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(root, 'dist');
const { version } = JSON.parse(await readFile(resolve(root, '../manifest.json'), 'utf8'));
const paths = [
  'index.html',
  'guide/index.html',
  'support/index.html',
  'changelog/index.html',
  'contributors/index.html',
  'privacy/index.html',
];
const urls = paths.map((path) => new URL(path.replace(/index\.html$/, ''), siteUrl).href);
const descriptions = new Set();
const imageUrl = new URL(socialImage.path, siteUrl).href;

for (const [index, path] of paths.entries()) {
  const file = resolve(out, path);
  const html = await readFile(file, 'utf8');
  assert.ok(html.includes('v' + version), path + ' version');
  const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1];
  assert.ok(description, path + ' description');
  descriptions.add(description);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  assert.ok(title, path + ' title');
  for (const tag of [
    `<link rel="canonical" href="${urls[index]}">`,
    `<meta property="og:url" content="${urls[index]}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:image" content="${imageUrl}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${imageUrl}">`,
  ]) {
    assert.ok(html.includes(tag), path + ' ' + tag);
  }
  assert.match(html, /href="https:\/\/shaktiranjan\.dev\/">Shakti Ranjan Debata<\/a>/);
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|#|mailto:)/.test(link)) continue;
    let destination = resolve(dirname(file), link.split(/[?#]/)[0]);
    if ((await stat(destination)).isDirectory()) destination = resolve(destination, 'index.html');
    assert.ok((await stat(destination)).isFile(), path + ': ' + link);
  }
}
assert.equal(descriptions.size, paths.length);
const sitemap = await readFile(resolve(out, 'sitemap.xml'), 'utf8');
assert.deepEqual(
  [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url),
  urls,
);
assert.ok((await stat(resolve(out, socialImage.path))).size > 0);
const home = await readFile(resolve(out, 'index.html'), 'utf8');
const software = JSON.parse(home.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
assert.equal(software['@type'], 'SoftwareApplication');
assert.equal(software.url, siteUrl);
assert.equal(software.installUrl, store);
assert.equal(software.softwareVersion, version);
assert.match(home, /<dialog id="demo"/);
assert.match(home, /id="try-demo"[^>]*data-open-demo/);
assert.equal([...home.matchAll(/data-open-demo/g)].length, 1);
assert.match(home, /Read-only preview/);
assert.match(home, /id="demo-preview"[^>]*\binert\b/);
assert.doesNotMatch(home, /preview-trigger|Interactive preview/);
assert.doesNotMatch(home, /What’s new in v|Keep your tabs within reach\./);
assert.match(home, /chromewebstore\.google\.com/);
assert.doesNotMatch(
  home,
  /Shortcut not working|Why does the palette position change|#shortcut-conflicts|#palette-position/,
);
const guide = await readFile(resolve(out, 'guide/index.html'), 'utf8');
const support = await readFile(resolve(out, 'support/index.html'), 'utf8');
const changelog = await readFile(resolve(out, 'changelog/index.html'), 'utf8');
const releaseNotes = await readFile(resolve(root, '../CHANGELOG.md'), 'utf8');
const releaseVersions = [...releaseNotes.matchAll(/^## (.+)$/gm)].map(([, number]) =>
  number.trim(),
);
const releaseHeadings = [
  ...changelog.matchAll(/<h2 id="([^"]+)"[^>]*><a href="#([^"]+)">([^<]+)<\/a>(.*?)<\/h2>/g),
];
assert.deepEqual(
  releaseHeadings.map(([, id, fragment, label]) => [id, fragment, label]),
  releaseVersions.map((number) => [number, encodeURIComponent(number), number]),
);
assert.deepEqual(
  releaseHeadings.filter(([, , , , badge]) => badge.includes('>Latest<')).map(([, id]) => id),
  [version],
);
for (const text of [
  'id="shortcut-conflicts"',
  'Quick Commands',
  'Settings → System → Shortcuts',
  'id="palette-position"',
  'Palette appearance',
  'Always open in the top-right',
  'Blur page background',
  'Keyboard &amp; Mouse → Shortcuts → Extensions',
  '/issues/new?template=bug_report.yml',
  '/issues/new?template=feature_request.yml',
]) {
  assert.ok(support.includes(text), text);
}
assert.doesNotMatch(guide, /Quick Commands|Always open in the top-right|may ask for site access/);
assert.match(guide, /<strong>Blur page background<\/strong>/);
for (const fragment of ['shortcut-conflicts', 'palette-position', 'split-view']) {
  assert.ok(guide.includes(`href="../support/#${fragment}"`));
  assert.ok(support.includes(`id="${fragment}"`));
}
for (const filter of [':tab', ':act', ':ref', ':gref', ':prev']) assert.ok(guide.includes(filter));
const contributors = await readFile(resolve(out, 'contributors/index.html'), 'utf8');
for (const text of [
  'id="github-contributors"',
  'https://avatars.githubusercontent.com/u/51184377?v=4',
  'https://avatars.githubusercontent.com/u/52797278?v=4',
  'View contributors on GitHub',
  '/graphs/contributors',
  'contributors.mjs',
  'Ways to contribute',
  'Join testing',
  'mailto:debatashaktiranjan@gmail.com?subject=',
  'Availability for testing:',
  'Spot Tab – Feedback',
  'Feedback or suggestion:',
  'Send feedback',
  '/blob/main/CONTRIBUTING.md',
])
  assert.ok(contributors.includes(text), text);
assert.doesNotMatch(
  contributors,
  /Added keyboard navigation|Fixed the overlay|design suggestions and UI\/UX guidance/,
);
const contributorContent = contributors.match(/<main\b[\s\S]*?<\/main>/)[0];
assert.equal([...contributorContent.matchAll(/<details\b([^>]*)>/g)].length, 2);
assert.doesNotMatch(contributorContent, /<details\b[^>]*\bopen\b/);
assert.match(contributors, /href="\.\.\/contributors\/" aria-current="page"/);
const privacy = await readFile(resolve(out, 'privacy/index.html'), 'utf8');
assert.match(privacy, /<table>/);
assert.match(privacy, /No backend|no backend/);
assert.equal(markdown('## Test\n\n- **Bold** and `key`.').includes('<strong>Bold</strong>'), true);
assert.equal(markdown('<script>alert(1)</script>').includes('<script>'), false);
const { scope, query } = parseSearch(':tab node');
assert.equal(scope, 'tab');
assert.deepEqual(
  findTabs(sampleTabs, query).map(({ title }) => title),
  ['Node.js documentation'],
);
const css = await readFile(resolve(out, 'assets/site.css'), 'utf8');
for (const selector of ['.max-w-5xl', '.button-primary', '.palette-frame'])
  assert.ok(css.includes(selector));
const demoHtml = await readFile(resolve(out, 'demo/html/palette.html'), 'utf8');
const extensionHtml = await readFile(resolve(root, '../src/html/palette.html'), 'utf8');
assert.equal(demoHtml, extensionHtml.replace('../js/palette.js', '../js/demo.mjs'));
const extensionCss = await readFile(resolve(root, '../src/css/palette.css'), 'utf8');
assert.equal(await readFile(resolve(out, 'demo/css/palette.css'), 'utf8'), extensionCss);
assert.equal(
  await readFile(resolve(out, 'demo/js/palette-results.js'), 'utf8'),
  await readFile(resolve(root, '../src/js/palette-results.js'), 'utf8'),
);
assert.match(home, /id="demo-preview"[^>]*src="\.\/demo\/html\/palette\.html\?preview=1"/);
assert.match(home, /id="demo-frame"[^>]*data-src="\.\/demo\/html\/palette\.html"/);
console.log('Website checks passed: all pages, links, version, content, CSS and sample search.');
