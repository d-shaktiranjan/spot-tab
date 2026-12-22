export const store =
  'https://chromewebstore.google.com/detail/spot-tab/ehpjoainpaecnihgoaeheioblgaapjda';
export const github = 'https://github.com/d-shaktiranjan/spot-tab';
export const siteUrl = 'https://d-shaktiranjan.github.io/spot-tab/';

export const socialImage = {
  path: 'assets/spot-tab-social.jpg',
  width: 1200,
  height: 630,
  alt: 'Spot Tab — Your browser, from the keyboard. A command palette shows matching browser tabs.',
};

const contactEmail = 'debatashaktiranjan@gmail.com';

export const contributors = [
  { login: 'd-shaktiranjan', avatarUrl: 'https://avatars.githubusercontent.com/u/51184377?v=4' },
  { login: 'rahul-choudhury', avatarUrl: 'https://avatars.githubusercontent.com/u/52797278?v=4' },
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
