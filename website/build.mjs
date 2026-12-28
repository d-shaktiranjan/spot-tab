import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'tailwindcss';
import { siteUrl, socialImage } from './src/content.mjs';
import { contributorsPage } from './src/pages/contributors.mjs';
import { renderGuide, renderReleaseHistory } from './src/pages/documents.mjs';
import { home } from './src/pages/home.mjs';
import { documentPage } from './src/pages/layout.mjs';
import { renderSupport } from './src/pages/support.mjs';
import { escapeHtml, markdown } from './src/markdown.mjs';

const websiteRoot = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(websiteRoot, '..');
const outputRoot = resolve(websiteRoot, 'dist');
const require = createRequire(import.meta.url);

function readRepository(path) {
  return readFile(resolve(repositoryRoot, path), 'utf8');
}

function readSource(path) {
  return readFile(resolve(websiteRoot, 'src', path), 'utf8');
}

async function writeOutput(path, content) {
  const destination = resolve(outputRoot, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, content);
}

async function copyOutput(sourceRoot, sourcePath, outputPath) {
  const destination = resolve(outputRoot, outputPath);
  await mkdir(dirname(destination), { recursive: true });
  await cp(resolve(sourceRoot, sourcePath), destination);
}

async function renderPages(version) {
  const [about, changelog, privacy] = await Promise.all([
    readRepository('src/html/about.html'),
    readRepository('CHANGELOG.md'),
    readRepository('PRIVACY.md'),
  ]);

  const guide = renderGuide(about);
  const releases = renderReleaseHistory(changelog, version);

  return {
    'index.html': home(version),
    'guide/index.html': documentPage('How to use Spot Tab', version, 'Guide', guide),
    'support/index.html': documentPage('Support', version, 'Support', renderSupport()),
    'changelog/index.html': documentPage(
      'Version history',
      version,
      'Changelog',
      '<div class="release-history">' + releases + '</div>',
    ),
    'contributors/index.html': contributorsPage(version),
    'privacy/index.html': documentPage('Privacy policy', version, 'Privacy', markdown(privacy)),
  };
}

function collectClasses(sources) {
  const classes = new Set();

  for (const source of sources) {
    for (const [, classNames] of source.matchAll(/(?:class|className)\s*=\s*["']([^"']+)["']/g)) {
      for (const className of classNames.split(/\s+/)) classes.add(className);
    }
  }

  return [...classes];
}

async function buildStyles(pages) {
  const compiler = await compile(await readSource('styles.css'), {
    base: websiteRoot,
    loadStylesheet: async (id, base) => {
      const path = id.startsWith('.')
        ? resolve(base, id)
        : require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
      return { path, base: dirname(path), content: await readFile(path, 'utf8') };
    },
  });

  const classes = collectClasses([...Object.values(pages), await readSource('demo-host.mjs')]);
  return compiler.build(classes);
}

async function copySiteAssets() {
  for (const name of ['demo-host.mjs', 'contributors.mjs', 'mobile-menu.mjs']) {
    await copyOutput(websiteRoot, 'src/' + name, 'assets/' + name);
  }

  for (const size of [32, 48]) {
    const name = `spot-${size}.png`;
    await copyOutput(repositoryRoot, 'src/icons/' + name, 'assets/' + name);
  }
  await copyOutput(resolve(websiteRoot, 'src'), socialImage.path, socialImage.path);
}

function renderSitemap(pages) {
  const entries = Object.keys(pages).map((path) => {
    const url = new URL(path.replace(/index\.html$/, ''), siteUrl).href;
    return `  <url><loc>${escapeHtml(url)}</loc></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>
`;
}

async function copyDemoAssets() {
  const palette = await readRepository('src/html/palette.html');
  await writeOutput(
    'demo/html/palette.html',
    palette.replace('../js/palette.js', '../js/demo.mjs'),
  );

  for (const name of ['demo.mjs', 'demo-model.mjs', 'demo-icons.mjs', 'sample-tabs.mjs']) {
    await copyOutput(websiteRoot, 'src/' + name, 'demo/js/' + name);
  }

  for (const name of ['search.js', 'preferences.js', 'palette-results.js']) {
    await copyOutput(repositoryRoot, 'src/js/' + name, 'demo/js/' + name);
  }

  await copyOutput(repositoryRoot, 'src/css/palette.css', 'demo/css/palette.css');
  await copyOutput(repositoryRoot, 'src/icons/spot-32.png', 'demo/icons/spot-32.png');
}

async function build() {
  const { version } = JSON.parse(await readRepository('manifest.json'));
  const pages = await renderPages(version);
  const styles = await buildStyles(pages);

  await rm(outputRoot, { recursive: true, force: true });
  await cp(resolve(websiteRoot, 'public'), outputRoot, { recursive: true });

  for (const [path, content] of Object.entries(pages)) {
    await writeOutput(path, content);
  }

  await writeOutput('assets/site.css', styles);
  await writeOutput('sitemap.xml', renderSitemap(pages));
  await copySiteAssets();
  await copyDemoAssets();
  console.log('Built Spot Tab website v' + version);
}

await build();
