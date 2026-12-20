export const store =
  'https://chromewebstore.google.com/detail/spot-tab/ehpjoainpaecnihgoaeheioblgaapjda';
export const github = 'https://github.com/d-shaktiranjan/spot-tab';

const contactEmail = 'debatashaktiranjan@gmail.com';

export const contributors = [
  {
    name: 'Rahul Choudhury',
    contributions: [
      { description: 'Added keyboard navigation with Ctrl N and Ctrl P and improved search-field focus.', pullRequest: 1 },
      { description: 'Fixed the overlay so it appears only after its height is measured, preventing an oversized empty panel from flashing.', pullRequest: 5 },
      { description: 'Provided design suggestions and UI/UX guidance to improve the overall Spot Tab experience.' },
    ],
  },
];

export const testingEmail = {
  address: contactEmail,
  subject: 'Spot Tab – Testing contribution',
  body: [
    'Hi Shakti,',
    '',
    'I would like to contribute to Spot Tab as a tester.',
    '',
    'Name:',
    'Browser(s) and version(s):',
    'Operating system:',
    'Availability for testing:',
    '',
    'Thanks!',
  ].join('\n'),
};

export const feedbackEmail = {
  address: contactEmail,
  subject: 'Spot Tab – Feedback',
  body: [
    'Hi Shakti,',
    '',
    'I would like to share some feedback on Spot Tab.',
    '',
    'Feedback or suggestion:',
    'Browser and version (if relevant):',
    'Operating system (if relevant):',
    'Steps to reproduce (for bugs):',
    '',
    'Thanks!',
  ].join('\n'),
};

export const sampleTabs = [
  { id: 1, title: 'Spot Tab', url: 'https://example.com/spot-tab', icon: 'ST', pinned: true },
  {
    id: 2,
    title: 'Pull requests · spot-tab',
    url: 'https://github.com/d-shaktiranjan/spot-tab/pulls',
    icon: 'GH',
    group: 'Development',
  },
  {
    id: 3,
    title: 'Node.js documentation',
    url: 'https://nodejs.org/docs',
    icon: 'JS',
    group: 'Development',
  },
  {
    id: 4,
    title: 'TypeScript Handbook',
    url: 'https://typescriptlang.org/docs/handbook',
    icon: 'TS',
    group: 'Development',
  },
  {
    id: 5,
    title: 'Sprint notes',
    url: 'https://example.com/sprint-notes',
    icon: 'N',
    group: 'Work',
  },
  {
    id: 6,
    title: 'Design references',
    url: 'https://example.com/design',
    icon: 'D',
    group: 'Work',
  },
  { id: 7, title: 'Ambient music', url: 'https://youtube.com', icon: 'YT' },
];

export const features = [
  [
    'Find any tab',
    'Search titles and URLs across windows, switch instantly, or jump back to the previous tab.',
    ':tab',
  ],
  [
    'Run browser actions',
    'Close, duplicate, reload, pin, mute, move, scroll, zoom, print or copy clean URLs.',
    ':act',
  ],
  [
    'Act without switching',
    'Choose another tab and run commands without navigating away from your current page.',
    ':ref',
  ],
  [
    'Manage tab groups',
    'Create, rename, recolor, collapse, ungroup and close groups, or open tabs inside them.',
    ':gref',
  ],
  [
    'Work with multiple tabs',
    'Keep selections as you search, then apply actions to all selected tabs together.',
    'Shift Enter',
  ],
  [
    'Launch sites and searches',
    'Open URLs, use customizable search keywords, or search using your default provider.',
    'gh spot-tab',
  ],
  [
    'Bookmarks and closed tabs',
    'Find, add and remove bookmarks, restore closed tabs and remove duplicate tabs.',
    ':prev',
  ],
  [
    'Native split view and settings',
    'Manage split panes on supported browsers and customize the launcher and shortcuts.',
    'settings',
  ],
];

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function inline(value) {
  return escapeHtml(value)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export function markdown(text) {
  const blocks = text.trim().split(/\n\s*\n/);
  return blocks
    .map((block) => {
      if (/^# /.test(block)) return '';
      if (/^#{2,3} /.test(block)) {
        const [, hashes, heading] = /^(#{2,3}) (.+)$/.exec(block);
        return '<h' + hashes.length + '>' + inline(heading) + '</h' + hashes.length + '>';
      }
      if (block.startsWith('- ')) {
        return (
          '<ul>' +
          block
            .split(/\n- /)
            .map((line) => '<li>' + inline(line.replace(/^- /, '')) + '</li>')
            .join('') +
          '</ul>'
        );
      }
      if (block.startsWith('|')) {
        const rows = block.split('\n').filter((line) => !/^\|[\s:|-]+\|$/.test(line));
        const cells = (line, tag) =>
          '<tr>' +
          line
            .split('|')
            .slice(1, -1)
            .map((cell) => '<' + tag + '>' + inline(cell.trim()) + '</' + tag + '>')
            .join('') +
          '</tr>';
        return (
          '<div class="table-wrap"><table><thead>' +
          cells(rows[0], 'th') +
          '</thead><tbody>' +
          rows
            .slice(1)
            .map((row) => cells(row, 'td'))
            .join('') +
          '</tbody></table></div>'
        );
      }
      return '<p>' + inline(block) + '</p>';
    })
    .join('\n');
}
