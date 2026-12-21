export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function inline(value) {
  return escapeHtml(value)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderList(block) {
  const items = block
    .split(/\n- /)
    .map((line) => `<li>${inline(line.replace(/^- /, ''))}</li>`)
    .join('');
  return `<ul>${items}</ul>`;
}

function renderTableRow(line, tag) {
  const cells = line
    .split('|')
    .slice(1, -1)
    .map((cell) => `<${tag}>${inline(cell.trim())}</${tag}>`)
    .join('');
  return `<tr>${cells}</tr>`;
}

function renderTable(block) {
  const [header, ...rows] = block.split('\n').filter((line) => !/^\|[\s:|-]+\|$/.test(line));
  const body = rows.map((row) => renderTableRow(row, 'td')).join('');
  return `<div class="table-wrap"><table><thead>${renderTableRow(header, 'th')}</thead><tbody>${body}</tbody></table></div>`;
}

function renderBlock(block) {
  if (/^# /.test(block)) return '';

  const heading = /^(#{2,3}) (.+)$/.exec(block);
  if (heading) {
    const [, hashes, title] = heading;
    const tag = 'h' + hashes.length;
    return `<${tag}>${inline(title)}</${tag}>`;
  }

  if (block.startsWith('- ')) return renderList(block);
  if (block.startsWith('|')) return renderTable(block);
  return `<p>${inline(block)}</p>`;
}

export function markdown(text) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map(renderBlock)
    .join('\n');
}
