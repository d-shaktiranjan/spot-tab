import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import { contributorsPage, documentPage, home } from './src/pages.mjs';
import { markdown } from './src/content.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const repo = resolve(root, '..');
const out = resolve(root, 'dist');
const read = (path) => readFile(resolve(repo, path), 'utf8');
const { version } = JSON.parse(await read('manifest.json'));
const changelog = await read('CHANGELOG.md');
const releases = changelog.split(/^## /m).slice(1);
const latest = releases.find((release) => release.split('\n', 1)[0].trim() === version);
if (!latest) throw new Error('Missing changelog entry for ' + version);
const releaseHistory = releases.map((release) => {
  const content = markdown('## ' + release);
  const heading = release === latest
    ? content.replace('<h2>', '<h2 class="flex items-center gap-3">').replace('</h2>', '<span class="rounded-control border border-line bg-panel px-2 py-1 text-xs font-medium text-muted">Latest</span></h2>')
    : content;
  return '<article>' + heading + '</article>';
}).join('');
const about = await read('src/html/about.html');
const guide = about.match(/<nav class="page-nav"[\s\S]+?<\/nav>/)?.[0] + about.match(/<section class="page-section"[\s\S]+?(?=<\/main>)/)?.[0];
if (!guide.includes('Getting started')) throw new Error('Missing extension guide');
const guideContent = guide.replace(/href="settings\.html(?:#.*?)?"/g, 'href="#browser"')
  .replace('class="page-nav"', 'class="flex flex-wrap gap-x-4 gap-y-2"')
  .replace('<a href="#filters">Filters</a>', '<a href="#shortcut-conflicts">Shortcut conflicts</a><a href="#palette-position">Palette position</a><a href="#filters">Filters</a>')
  .replace('<section class="page-section" id="filters">', `<section class="page-section" id="shortcut-conflicts">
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
  <section class="page-section" id="filters">`)
  .concat('<section><h2>Release notes</h2><p>After an update, Spot Tab opens What’s New. You can also search for it in the palette anytime. <a href="../changelog/">Read the full version history.</a></p></section>');

const pages = {
  'index.html': home(version),
  'guide/index.html': documentPage('How to use Spot Tab', version, 'Guide', guideContent),
  'changelog/index.html': documentPage('Version history', version, 'Changelog', '<div class="release-history">' + releaseHistory + '</div>'),
  'contributors/index.html': contributorsPage(version),
  'privacy/index.html': documentPage('Privacy policy', version, 'Privacy', markdown(await read('PRIVACY.md'))),
};

const require = createRequire(import.meta.url);
const css = await readFile(resolve(root, 'src/styles.css'), 'utf8');
const compiler = await compile(css, {
  base: root,
  loadStylesheet: async (id, base) => {
    const path = id.startsWith('.') ? resolve(base, id) : require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
    return { path, base: dirname(path), content: await readFile(path, 'utf8') };
  },
});
const candidates = new Set();
for (const source of [...Object.values(pages), await readFile(resolve(root, 'src/demo-host.mjs'), 'utf8')]) {
  for (const match of source.matchAll(/(?:class|className)\s*=\s*["']([^"']+)["']/g)) {
    for (const candidate of match[1].split(/\s+/)) candidates.add(candidate);
  }
}
await rm(out, { recursive: true, force: true });
await mkdir(resolve(out, 'assets'), { recursive: true });
for (const [path, page] of Object.entries(pages)) {
  await mkdir(dirname(resolve(out, path)), { recursive: true });
  await writeFile(resolve(out, path), page);
}
await writeFile(resolve(out, 'assets/site.css'), compiler.build([...candidates]));
for (const path of ['demo-host.mjs', 'contributors.mjs']) await cp(resolve(root, 'src', path), resolve(out, 'assets', path));
for (const dir of ['html', 'css', 'js', 'icons']) await mkdir(resolve(out, 'demo', dir), { recursive: true });
const palette = await read('src/html/palette.html');
await writeFile(resolve(out, 'demo/html/palette.html'), palette.replace('../js/palette.js', '../js/demo.mjs'));
await cp(resolve(repo, 'src/css/palette.css'), resolve(out, 'demo/css/palette.css'));
for (const path of ['demo.mjs', 'content.mjs']) await cp(resolve(root, 'src', path), resolve(out, 'demo/js', path));
for (const path of ['search.js', 'preferences.js', 'palette-results.js']) await cp(resolve(repo, 'src/js', path), resolve(out, 'demo/js', path));
await cp(resolve(repo, 'src/icons/spot-32.png'), resolve(out, 'demo/icons/spot-32.png'));
for (const size of [32, 48]) await cp(resolve(repo, 'src/icons', 'spot-' + size + '.png'), resolve(out, 'assets', 'spot-' + size + '.png'));
await writeFile(resolve(out, '.nojekyll'), '');
console.log('Built Spot Tab website v' + version);
