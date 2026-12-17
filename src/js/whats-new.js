const { version } = chrome.runtime.getManifest();
const notes = document.getElementById('release-notes');
document.getElementById('release-version').textContent = `Version ${version}`;

function releaseSections(changelog) {
  const release = changelog
    .split(/^## /m)
    .find((block) => block.split('\n', 1)[0].trim() === version);
  return release?.split(/^### /m).slice(1) ?? [];
}

function renderSection(block) {
  const [title, ...lines] = block.trim().split('\n');
  const section = document.createElement('section');
  section.className = 'page-section';
  const heading = document.createElement('h2');
  heading.textContent = title.trim();
  const list = document.createElement('ul');
  for (const entry of lines.join('\n').split(/^- /m).slice(1)) {
    const item = document.createElement('li');
    const parts = entry.trim().split(/(`[^`]+`|\*\*[^*]+\*\*)/);
    for (const [index, part] of parts.entries()) {
      if (index % 2 === 0) {
        item.append(part);
      } else {
        const isCode = part.startsWith('`');
        const inline = document.createElement(isCode ? 'code' : 'strong');
        inline.textContent = isCode ? part.slice(1, -1) : part.slice(2, -2);
        item.append(inline);
      }
    }
    list.append(item);
  }
  section.append(heading, list);
  return section;
}

try {
  const response = await fetch(chrome.runtime.getURL('CHANGELOG.md'));
  if (!response.ok) throw new Error('Could not load the changelog');
  const sections = releaseSections(await response.text());
  if (sections.length) notes.append(...sections.map(renderSection));
  else notes.textContent = 'Look for this version in the full changelog.';
} catch {
  notes.textContent = 'Could not load release notes. See the full changelog below.';
}
